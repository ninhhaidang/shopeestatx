import { getStorageKey, MESSAGE_SOURCE, SCAN_REQUEST, SHARE_REQUEST, STORAGE_KEYS } from '../config.js';
import { t } from '../i18n/index.js';
import { mergeOrderData } from '../dashboard/merge.js';
import type { OrderData } from '../types/index.js';
import { CancelledScan, type DashboardHost } from './host';

const dashboardId = crypto.randomUUID();
const SCAN_STATE = getStorageKey('scan-state');
const CACHE_LOCK = getStorageKey('cache-write');
interface ScanState {
  revision?: string;
  switchedBy?: string;
  sequence: number;
  epoch: number;
  committed: number;
  accountSequence: number;
  versions: [string, number][];
}
const initialState = (): ScanState => ({ sequence: 0, epoch: 0, committed: 0, accountSequence: 0, versions: [] });

/** Injecting a file has no args: hold a per-tab lock while handing its scan token to MAIN. */
async function scanShopee(tabId: number, scanId: string, signal?: AbortSignal): Promise<OrderData> {
  return navigator.locks.request(getStorageKey(`scan-tab-${tabId}`), async () => {
    signal?.throwIfAborted();
    await chrome.scripting.executeScript({
      target: { tabId }, files: ['bridge.js'], world: 'ISOLATED',
    });
    await chrome.scripting.executeScript({
      target: { tabId }, world: 'MAIN',
      func: (id: string) => {
        Object.defineProperty(window, '__shopeestatxScanId', { value: id, configurable: true });
        Object.defineProperty(window, '__shopeestatxController', { value: new AbortController(), configurable: true });
      },
      args: [scanId],
    });
    signal?.throwIfAborted();
    const stop = () => {
      // An abort can race with the next scan in this tab. Only stop our own collector.
      void chrome.scripting.executeScript({
        target: { tabId }, world: 'MAIN',
        func: (id: string) => {
          const page = window as Window & { __shopeestatxScanId?: string; __shopeestatxController?: AbortController };
          if (page.__shopeestatxScanId === id) page.__shopeestatxController?.abort();
        },
        args: [scanId],
      }).catch(() => {}); // Tab already closed or navigated.
    };
    signal?.addEventListener('abort', stop, { once: true });
    try {
      const results = await chrome.scripting.executeScript({
        target: { tabId }, files: ['content.js'], world: 'MAIN',
      });
      const result = results[0]?.result as { success: boolean; data?: OrderData; error?: string } | undefined;
      if (!result) throw new Error(t('dash.error.noResponse'));
      if (!result.success || !result.data) throw new Error(result.error || t('dash.error.generic'));
      return result.data;
    } finally {
      signal?.removeEventListener('abort', stop);
    }
  });
}

function compareAccounts(saved: OrderData['user'], fresh: OrderData['user']) {
  if (!saved || !fresh) return 'unknown';
  for (const key of ['userId', 'uid'] as const) {
    const a = String(saved[key] ?? '');
    const b = String(fresh[key] ?? '');
    if (a && b) return a === b ? 'same' : 'different';
  }
  if (saved.userId != null || saved.uid != null || fresh.userId != null || fresh.uid != null) return 'unknown';
  if (!saved.username || !fresh.username) return 'unknown';
  return saved.username === fresh.username ? 'same' : 'different';
}

async function readHistory() {
  const stored = await chrome.storage.local.get([STORAGE_KEYS.STATS, SCAN_STATE]);
  const state = { ...initialState(), ...(stored[SCAN_STATE] as ScanState | undefined) };
  const cached = (stored[STORAGE_KEYS.STATS] as OrderData | undefined) ?? null;
  return { state, cached };
}

const params = new URLSearchParams(window.location.search);
/** One action per popup click: a reload, or the side panel reopened on the same path, finds the token spent. */
function claim(param: string, key: string): boolean {
  const requested = params.get(param);
  const claimed = requested !== null && requested === localStorage.getItem(key);
  if (claimed) localStorage.removeItem(key);
  return claimed;
}
const scanOnOpen = claim('fetch', SCAN_REQUEST);
const shareOnOpen = claim('share', SHARE_REQUEST);
if (window.location.search) history.replaceState(null, '', window.location.pathname);

export const chromeHost: DashboardHost = {
  scanOnOpen,
  shareOnOpen,

  // A side panel is an extension page outside any tab.
  inSidePanel: async () => (await chrome.tabs.getCurrent()) === undefined,

  async openInTab() {
    const { id: windowId } = await chrome.windows.getCurrent();
    await chrome.tabs.create({ url: chrome.runtime.getURL('dashboard-app/dashboard.html') });
    try {
      await chrome.sidePanel.close({ windowId: windowId! }); // Chrome 141+
    } catch {
      window.close();
    }
  },

  onAccountReplaced(listener) {
    const changed = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      const entry = changes[SCAN_STATE];
      if (area !== 'local' || !entry) return;
      const before = entry.oldValue as ScanState | undefined;
      const after = entry.newValue as ScanState | undefined;
      if (after && after.accountSequence > (before?.accountSequence ?? 0) && after.switchedBy !== dashboardId) listener();
    };
    const events = chrome.storage.onChanged;
    events?.addListener(changed);
    return () => events?.removeListener(changed);
  },

  openSaved() {
    window.location.replace(chrome.runtime.getURL('dashboard-app/dashboard.html'));
  },

  async loadCached() {
    const stored = await chrome.storage.local.get(STORAGE_KEYS.STATS);
    const cached = stored[STORAGE_KEYS.STATS] as OrderData | undefined;
    return cached ? mergeOrderData(null, cached, new Date(cached.cachedAt ?? cached.fetchedAt)).data : null;
  },

  async refresh(onProgress, mode, decide, signal) {
    const scan = await navigator.locks.request(CACHE_LOCK, async () => {
      const stored = await chrome.storage.local.get([SCAN_STATE, STORAGE_KEYS.TAB_ID]);
      const tabId = stored[STORAGE_KEYS.TAB_ID] as number | undefined;
      if (tabId == null) throw new Error(t('dash.error.noTab'));
      const state = { ...initialState(), ...(stored[SCAN_STATE] as ScanState | undefined) };
      const next = { ...state, sequence: state.sequence + 1, epoch: state.epoch + (mode === 'replace' ? 1 : 0) };
      await chrome.storage.local.set({ [SCAN_STATE]: next });
      return { tabId, sequence: next.sequence, epoch: next.epoch, accountSequence: next.accountSequence, id: crypto.randomUUID() };
    });
    let active = true;
    const listener = async (
      message: { source?: string; type?: string; count?: number; scanId?: string },
      sender: chrome.runtime.MessageSender,
    ) => {
      if (signal?.aborted || !active || sender.tab?.id !== scan.tabId || message.scanId !== scan.id
        || message.source !== MESSAGE_SOURCE || message.type !== 'progress'
        || !Number.isSafeInteger(message.count) || message.count! < 0) return;
      const stored = await chrome.storage.local.get(SCAN_STATE);
      const state = stored[SCAN_STATE] as ScanState | undefined;
      if (!signal?.aborted && active && state?.epoch === scan.epoch && scan.accountSequence === (state.accountSequence ?? 0)) onProgress(message.count!);
    };
    chrome.runtime.onMessage.addListener(listener);
    try {
      const fresh = await scanShopee(scan.tabId, scan.id, signal);
      signal?.throwIfAborted();
      active = false;
      // A user may leave a question open. Never hold the cross-window write lock while waiting.
      const before = await readHistory();
      const relation = before.cached ? compareAccounts(before.cached.user, fresh.user) : 'same';
      let replacing = false;
      if (relation !== 'same') {
        if (scan.epoch !== before.state.epoch || scan.accountSequence !== before.state.accountSequence ||
            before.state.committed > scan.sequence) throw new Error(t('dash.error.superseded'));
        const choice = await decide?.({
          reason: relation,
          saved: before.cached?.user?.username || before.cached?.user?.name,
          scanned: fresh.user?.username || fresh.user?.name,
        });
        if (choice === 'replace') replacing = true;
        else if (choice !== 'merge' || relation !== 'unknown') throw new CancelledScan(t('account.cancelled'));
      }
      return await navigator.locks.request(CACHE_LOCK, async () => {
        const { state, cached } = await readHistory();
        signal?.throwIfAborted();
        if (state.epoch !== scan.epoch || scan.sequence < state.accountSequence ||
            (relation !== 'same' && before.state.revision !== state.revision) ||
            (relation === 'same' && cached && compareAccounts(cached.user, fresh.user) !== 'same') ||
            ((mode === 'replace' || replacing) && state.committed > scan.sequence)) {
          throw new Error(t('dash.error.superseded'));
        }
        const versions = new Map(replacing ? [] : state.versions);
        const current = new Map(cached?.orders.map(o => [String(o.orderId), o]));
        const orders = fresh.orders.map(o => {
          const id = String(o.orderId);
          return (versions.get(id) ?? 0) > scan.sequence ? current.get(id)! : o;
        });
        const data = { ...fresh, orders, user: !replacing && state.committed > scan.sequence ? cached?.user : fresh.user };
        const merged = mergeOrderData(replacing ? null : cached, data, new Date());
        for (const o of fresh.orders) {
          const id = String(o.orderId);
          versions.set(id, Math.max(versions.get(id) ?? 0, scan.sequence));
        }
        await chrome.storage.local.set({
          [STORAGE_KEYS.STATS]: merged.data,
          [SCAN_STATE]: {
            ...state,
            revision: scan.id,
            ...(replacing && { switchedBy: dashboardId }),
            accountSequence: replacing ? scan.sequence : state.accountSequence,
            committed: Math.max(state.committed, scan.sequence),
            versions: [...versions],
          } satisfies ScanState,
        });
        return merged;
      });
    } finally {
      active = false;
      chrome.runtime.onMessage.removeListener(listener);
    }
  },
};
