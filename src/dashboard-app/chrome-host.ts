import { isShopeeTab, type LaunchRequest, getStorageKey, LAUNCH_REQUEST_PREFIX, MESSAGE_SOURCE, STORAGE_KEYS } from '../config.js';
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
  committed: number;
  accountSequence: number;
  versions: [string, number][];
}
const initialState = (): ScanState => ({ sequence: 0, committed: 0, accountSequence: 0, versions: [] });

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
const requested = params.get('request');
const sourceValue = params.get('source');
const initialSource = sourceValue !== null && /^\d+$/.test(sourceValue) ? Number(sourceValue) : undefined;
let sourceTabId = Number.isInteger(initialSource) && initialSource! >= 0 ? initialSource : undefined;

function validLaunchRequest(value: unknown): value is LaunchRequest {
  if (!value || typeof value !== 'object') return false;
  const request = value as { kind?: string; sourceTabId?: number };
  return (request.kind === 'share' || request.kind === 'scan')
    && (request.kind !== 'scan' || (Number.isInteger(request.sourceTabId) && request.sourceTabId! >= 0));
}

async function claimLaunchRequest(token: string): Promise<LaunchRequest | null> {
  const key = `${LAUNCH_REQUEST_PREFIX}${token}`;
  const claim = async () => {
    let failed = false;
    for (const area of [chrome.storage.session, chrome.storage.local]) {
      if (!area) continue;
      try {
        const stored = await area.get(key);
        const value = stored[key];
        if (!validLaunchRequest(value)) continue;
        await area.remove(key);
        return value;
      } catch {
        failed = true;
        // A launch is valid only if the one-time request was successfully consumed.
        try { await area.remove(key); } catch { /* Storage is still unavailable. */ }
      }
    }
    if (failed) throw new Error(t('dash.error.launch'));
    return null;
  };
  return typeof navigator.locks?.request === 'function'
    ? navigator.locks.request(key, claim)
    : claim();
}

function clearRequest() {
  const query = sourceTabId === undefined ? '' : `?source=${sourceTabId}`;
  history.replaceState(null, '', `${window.location.pathname}${query}${window.location.hash}`);
}

// Strip the one-time action immediately. The stored scan request owns the source on reload.
if (requested) clearRequest();
const launch = requested
  ? claimLaunchRequest(requested).then(request => {
    if (request) {
      sourceTabId = request.kind === 'scan' ? request.sourceTabId : undefined;
      clearRequest();
    }
    return request?.kind ?? null;
  }).catch(() => 'failed' as const)
  : Promise.resolve(null);

async function assertSourceTab(tabId: number | undefined): Promise<number> {
  if (tabId === undefined) throw new Error(t('dash.error.noTab'));
  try {
    const tab = await chrome.tabs.get(tabId);
    if (!isShopeeTab(tab.url)) throw new Error(t('dash.error.noTab'));
  } catch {
    throw new Error(t('dash.error.noTab'));
  }
  return tabId;
}

export const chromeHost: DashboardHost = {
  scanOnOpen: false,
  get hasSource() { return sourceTabId !== undefined; },
  shareOnOpen: false,
  launch,

  // A side panel is an extension page outside any tab.
  inSidePanel: async () => (await chrome.tabs.getCurrent()) === undefined,

  async openInTab() {
    const { id: windowId } = await chrome.windows.getCurrent();
    const dashboardUrl = new URL(chrome.runtime.getURL('dashboard-app/dashboard.html'));
    if (sourceTabId !== undefined) dashboardUrl.searchParams.set('source', String(sourceTabId));
    await chrome.tabs.create({ url: dashboardUrl.toString() });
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

  async refresh(onProgress, decide, signal, onSaving) {
    const tabId = await assertSourceTab(sourceTabId);
    const scan = await navigator.locks.request(CACHE_LOCK, async () => {
      signal?.throwIfAborted();
      const stored = await chrome.storage.local.get(SCAN_STATE);
      const state = { ...initialState(), ...(stored[SCAN_STATE] as ScanState | undefined) };
      const next = { ...state, sequence: state.sequence + 1 };
      await chrome.storage.local.set({ [SCAN_STATE]: next });
      return { tabId, sequence: next.sequence, accountSequence: next.accountSequence, id: crypto.randomUUID() };
    });
    signal?.throwIfAborted();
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
      if (!signal?.aborted && active && state && scan.accountSequence === state.accountSequence) onProgress(message.count!);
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
        if (scan.accountSequence !== before.state.accountSequence ||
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
        if (scan.sequence < state.accountSequence ||
            (relation !== 'same' && before.state.revision !== state.revision) ||
            (relation === 'same' && cached && compareAccounts(cached.user, fresh.user) !== 'same') ||
            (replacing && state.committed > scan.sequence)) {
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
        signal?.throwIfAborted();
        onSaving?.();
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
