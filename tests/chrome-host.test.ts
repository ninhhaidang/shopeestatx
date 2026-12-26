import { afterEach, describe, expect, it, vi } from 'vitest';
import { LAUNCH_REQUEST_PREFIX, STORAGE_KEYS } from '../src/config';
import type { OrderData, UserProfile } from '../src/types';
import { makeData, makeOrder } from './support/orders';

const profile = (username: string, ids: Partial<Pick<UserProfile, 'userId' | 'uid'>> = {}): UserProfile => ({ username, avatar: '', ...ids });

afterEach(() => {
  vi.unstubAllGlobals();
  history.replaceState(null, '', '/');
  localStorage.clear();
  vi.resetModules();
});

async function loadHost(search = '') {
  vi.resetModules();
  history.replaceState(null, '', `/dashboard-app/dashboard.html${search}`);
  return (await import('../src/dashboard-app/chrome-host')).chromeHost;
}

describe('Chrome scan account isolation', () => {
  it('preserves all 1,000 eligible orders when a rescan returns only 950 of them', async () => {
    const user = profile('buyer', { userId: 42 });
    const orders = Array.from({ length: 1000 }, (_, i) => makeOrder(null, { orderId: String(i), items: undefined }));
    let stored = makeData(orders, { user });
    const fresh = makeData(orders.slice(0, 950).map(o => ({ ...o, items: [], exactOrderId: true as const })), { user });
    installChrome(() => stored, value => { stored = value; }, fresh);
    const host = await loadHost('?source=123');
    const result = await host.refresh(() => {});
    expect(result.added).toBe(0);
    expect((await host.loadCached())?.orders).toHaveLength(1000);
    expect(stored.totalAmount).toBe(100_000_000);
  });

  it('retains missing orders on a same-account scan with textual ID', async () => {
    let stored = makeData([makeOrder(null, { orderId: 'old' })], { user: profile('before', { userId: 42 }) });
    const fresh = makeData([makeOrder(null, { orderId: 'new' })], { user: profile('after', { userId: '42' }) });
    installChrome(() => stored, value => { stored = value; }, fresh);
    const chromeHost = await loadHost('?source=123');
    const ask = vi.fn();
    await chromeHost.refresh(() => {}, ask);
    expect(ask).not.toHaveBeenCalled();
    expect((await chromeHost.loadCached())?.orders.map(o => o.orderId)).toEqual(['new', 'old']);
  });

  it.each([
    { label: 'same numeric ID with changed display name', cached: profile('Old name', { userId: 1 }), fresh: profile('New name', { userId: 1 }), keep: true },
    { label: 'different numeric IDs with identical names', cached: profile('Name', { userId: 1 }), fresh: profile('Name', { userId: 2 }), keep: false },
    { label: 'same uid with changed name', cached: profile('Old', { uid: 'uid-a' }), fresh: profile('New', { uid: 'uid-a' }), keep: true },
    { label: 'different uids with identical names', cached: profile('Name', { uid: 'uid-a' }), fresh: profile('Name', { uid: 'uid-b' }), keep: false },
    { label: 'mini-session to account-basic-info fallback', cached: profile('Display name', { userId: 1 }), fresh: profile('login_name'), keep: true },
    { label: 'non-comparable ID types', cached: profile('Display', { userId: 1 }), fresh: profile('Login', { uid: 'uid-a' }), keep: true },
    { label: 'matching username without IDs', cached: profile('login'), fresh: profile('login'), keep: true },
    { label: 'different usernames without IDs', cached: profile('login_a'), fresh: profile('login_b'), keep: false },
    { label: 'missing fresh profile', cached: profile('login'), fresh: null, keep: true },
  ])('refresh handles $label', async ({ cached, fresh, keep }) => {
    let stored = makeData([makeOrder('2026-10-01T10:00:00', { orderId: 'CACHED', subTotal: 450000 })], { user: cached });
    const result = makeData([], { user: fresh });
    installChrome(() => stored, value => { stored = value; }, result);
    const chromeHost = await loadHost('?source=123');

    const decide = vi.fn(async () => keep ? 'merge' as const : 'replace' as const);
    const scan = await chromeHost.refresh(() => {}, decide);
    if (!keep) expect(decide).toHaveBeenCalledWith(expect.objectContaining({ reason: 'different' }));
    else if (!fresh || (cached.userId && !fresh.userId)) expect(decide).toHaveBeenCalledWith(expect.objectContaining({ reason: 'unknown' }));
    else expect(decide).not.toHaveBeenCalled();

    expect(scan.data.orders.map(o => o.orderId)).toEqual(keep ? ['CACHED'] : []);
    expect(scan.data.totalAmount).toBe(keep ? 450000 : 0);
    expect(stored.orders).toEqual(scan.data.orders);
    expect(stored.user).toEqual(fresh ?? cached);
  });

  it('preserves history when a decision is cancelled or storage fails', async () => {
    const previous = makeData([makeOrder(null, { orderId: 'OLD' })], { user: profile('saved') });
    const fresh = makeData([makeOrder(null, { orderId: 'NEW' })], { user: null });
    const persist = vi.fn(() => { throw new Error('Storage full'); });
    installChrome(() => previous, persist, fresh);
    const chromeHost = await loadHost('?source=123');
    await expect(chromeHost.refresh(() => {}, async () => 'cancel')).rejects.toThrow(/huỷ/);
    expect(persist).not.toHaveBeenCalled();
    await expect(chromeHost.refresh(() => {}, async () => 'replace')).rejects.toThrow('Storage full');
    expect((await chromeHost.loadCached())?.orders.map(o => o.orderId)).toEqual(['OLD']);
  });

  it('never merges known different accounts, even if the caller requests it', async () => {
    const previous = makeData([makeOrder(null)], { user: profile('A') });
    const persist = vi.fn();
    installChrome(() => previous, persist, makeData([], { user: profile('B') }));
    const chromeHost = await loadHost('?source=123');
    await expect(chromeHost.refresh(() => {}, async () => 'merge')).rejects.toThrow(/huỷ/);
    expect(persist).not.toHaveBeenCalled();
  });

  it('does not carry the previous profile or orders into a new analysis with no profile', async () => {
    let stored = makeData([makeOrder('2026-10-01T10:00:00')], { user: profile('previous') });
    installChrome(() => stored, value => { stored = value; }, makeData([], { user: null }));
    const chromeHost = await loadHost('?source=123');

    await chromeHost.refresh(() => {}, async () => 'replace');

    expect(stored.orders).toEqual([]);
    expect(stored.user).toBeUndefined();
  });
});

describe('reconciling an older history after an exact scan', () => {
  const user = profile('buyer', { userId: 42 });
  const date = '2026-10-01T10:00:00';
  const old = makeOrder(date, { orderId: '123456789012345680', shopId: '8' });
  const recent = { ...old, orderId: '123456789012345678', exactOrderId: true as const };

  it.each([
    ['known exact long ID', { ...old, exactOrderId: true }, recent],
    ['different seller', { ...old, shopId: '7' }, recent],
    ['different amount', { ...old, subTotal: 50000 }, recent],
    ['different delivery', { ...old, deliveryDate: '2026-10-01T10:00:01' }, recent],
    ['no delivery evidence', { ...old, deliveryDate: null }, { ...recent, deliveryDate: null }],
    ['text with leading zero', old, { ...recent, orderId: '0' + recent.orderId }],
    ['same price alone', { ...old, shopId: undefined, shopName: 'other - Other' }, recent],
  ] as const)('keeps both purchases with %s', async (_, previous, incoming) => {
    let stored = makeData([previous], { user });
    installChrome(() => stored, next => { stored = next; }, makeData([incoming], { user }));
    const chromeHost = await loadHost('?source=123');
    await chromeHost.refresh(() => {});
    expect((await chromeHost.loadCached())?.orders.map(o => o.orderId)).toEqual([incoming.orderId, previous.orderId]);
    expect(stored.pendingReview ?? []).toEqual([]);
  });

  it('keeps a suspect old row for review without counting it twice after a reload or retry', async () => {
    let stored = makeData([old], { user });
    const fresh = makeData([recent], { user });
    installChrome(() => stored, next => { stored = next; }, fresh);
    const chromeHost = await loadHost('?source=123');
    for (let attempt = 0; attempt < 2; attempt++) {
      await chromeHost.refresh(() => {});
      const history = await chromeHost.loadCached();
      expect(history?.orders).toEqual([recent]);
      expect(history?.pendingReview).toEqual([old]);
      expect(history?.totalCount).toBe(1);
      expect(history?.totalAmount).toBe(100000);
    }
    fresh.orders.push({ ...old, exactOrderId: true });
    await chromeHost.refresh(() => {});
    expect(stored.orders).toHaveLength(2);
    expect(stored.totalAmount).toBe(200000);
    expect(stored.pendingReview ?? []).toEqual([]);
  });
});

describe('Chrome dashboard scan request', () => {
  it('claims a stored scan once without page localStorage and keeps its source after cleaning the request', async () => {
    const chrome = installChrome(() => makeData([]), () => {}, makeData([]));
    const key = `${LAUNCH_REQUEST_PREFIX}abc`;
    await chrome.storage.session.set({ [key]: { kind: 'scan', sourceTabId: 11 } });
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new DOMException('blocked'); });
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => { throw new DOMException('blocked'); });

    const host = await loadHost('?request=abc&source=11');

    expect(await host.launch).toBe('scan');
    expect(window.location.search).toBe('?source=11');
    expect(chrome.storage.session.remove).toHaveBeenCalledWith(key);
  });

  it('reports a failed claim without replaying the launch after storage recovers', async () => {
    const chrome = installChrome(() => makeData([]), () => {}, makeData([]));
    await chrome.storage.session.set({ [`${LAUNCH_REQUEST_PREFIX}retry`]: { kind: 'share' } });
    chrome.storage.session.remove.mockRejectedValueOnce(new Error('unavailable'));
    const failed = await loadHost('?request=retry');
    expect(await failed.launch).toBe('failed');
    expect(window.location.search).toBe('');
    expect(await (await loadHost('?request=retry')).launch).toBeNull();
    expect(chrome.scripting.executeScript).not.toHaveBeenCalled();
  });

  it('does not replay a claimed scan token on reload or panel reopen', async () => {
    const chrome = installChrome(() => makeData([]), () => {}, makeData([]));
    const key = `${LAUNCH_REQUEST_PREFIX}abc`;
    await chrome.storage.session.set({ [key]: { kind: 'scan', sourceTabId: 11 } });

    expect(await (await loadHost('?request=abc&source=11')).launch).toBe('scan');
    expect(await (await loadHost('?request=abc&source=11')).launch).toBeNull();
    expect(chrome.storage.session.remove).toHaveBeenCalledOnce();
  });

  it('claims the one-time share request without starting a scan', async () => {
    const chrome = installChrome(() => makeData([]), () => {}, makeData([]));
    await chrome.storage.session.set({ [`${LAUNCH_REQUEST_PREFIX}abc`]: { kind: 'share' } });

    const host = await loadHost('?request=abc');
    expect(await host.launch).toBe('share');
    expect(window.location.search).toBe('');
    expect(chrome.storage.session.remove).toHaveBeenCalledOnce();
  });

  it('keeps a cached dashboard source-less even when an older global tab id exists', async () => {
    const chrome = installChrome(() => makeData([]), () => {}, makeData([]));
    const host = await loadHost();

    await expect(host.refresh(() => {})).rejects.toThrow('Bắt đầu phân tích để kết nối lại');
    expect(chrome.tabs.get).not.toHaveBeenCalled();
    expect(chrome.scripting.executeScript).not.toHaveBeenCalled();
  });

  it('keeps cached orders readable and refuses to scan a source tab that left Shopee', async () => {
    const chrome = installChrome(() => makeData([]), () => {}, makeData([]));
    chrome.tabs.get.mockResolvedValue({ id: 11, url: 'https://example.com/' });
    const host = await loadHost('?source=11');

    expect(await host.loadCached()).toMatchObject(makeData([]));
    await expect(host.refresh(() => {})).rejects.toThrow('Bắt đầu phân tích để kết nối lại');
    expect(chrome.scripting.executeScript).not.toHaveBeenCalled();
  });

  it('refreshes each dashboard from the tab that started it', async () => {
    const targets: number[] = [];
    const chrome = installChrome(() => makeData([], { user: profile('buyer') }), () => {}, makeData([]));
    chrome.scripting.executeScript.mockImplementation(async ({ target, files }: { target: { tabId: number }; files?: string[] }) => {
      if (files?.[0] === 'content.js') targets.push(target.tabId);
      return files?.[0] === 'content.js' ? [{ result: { success: true, data: makeData([], { user: profile('buyer') }) } }] : [];
    });

    const first = await loadHost('?source=11');
    await first.refresh(() => {});
    const second = await loadHost('?source=22');
    await second.refresh(() => {});

    expect(targets).toEqual([11, 22]);
  });

  it('uses the source attached to the claimed request even if the URL was shortened', async () => {
    const targets: number[] = [];
    const chrome = installChrome(() => makeData([], { user: profile('buyer') }), () => {}, makeData([]));
    await chrome.storage.session.set({ [`${LAUNCH_REQUEST_PREFIX}scan`]: { kind: 'scan', sourceTabId: 11 } });
    chrome.scripting.executeScript.mockImplementation(async ({ target, files }: { target: { tabId: number }; files?: string[] }) => {
      if (files?.[0] === 'content.js') targets.push(target.tabId);
      return files?.[0] === 'content.js' ? [{ result: { success: true, data: makeData([], { user: profile('buyer') }) } }] : [];
    });
    const host = await loadHost('?request=scan');

    expect(await host.launch).toBe('scan');
    expect(window.location.search).toBe('?source=11');
    await host.refresh(() => {});

    expect(targets).toEqual([11]);
  });

  it('keeps the source tab when opening the side panel dashboard in a full tab', async () => {
    const chrome = installChrome(() => makeData([]), () => {}, makeData([]));
    chrome.runtime.getURL = (path: string) => `chrome-extension://x/${path}`;
    chrome.windows = { getCurrent: vi.fn().mockResolvedValue({ id: 3 }) };
    chrome.tabs.create = vi.fn().mockResolvedValue({});
    chrome.sidePanel = { close: vi.fn().mockResolvedValue(undefined) };
    const host = await loadHost('?source=11');

    await host.openInTab?.();

    expect(chrome.tabs.create).toHaveBeenCalledWith({ url: 'chrome-extension://x/dashboard-app/dashboard.html?source=11' });
  });
});

function installChrome(read: () => OrderData, persist: (data: OrderData) => void, fresh: OrderData) {
  const metadata: Record<string, unknown> = {};
  const session: Record<string, unknown> = {};
  const chrome = {
    storage: { session: {
      get: async (key: string) => ({ [key]: session[key] }),
      set: async (values: Record<string, unknown>) => { Object.assign(session, values); },
      remove: vi.fn(async (key: string) => { delete session[key]; }),
    }, local: {
      get: async () => ({ ...metadata, [STORAGE_KEYS.STATS]: read(), 'shopeestatx-tabId': 123 }),
      set: async (value: Record<string, unknown>) => {
        Object.assign(metadata, value);
        if (STORAGE_KEYS.STATS in value) persist(value[STORAGE_KEYS.STATS] as OrderData);
      },
      remove: vi.fn(async (key: string) => { delete metadata[key]; }),
    } },
    tabs: { get: vi.fn().mockResolvedValue({ id: 123, url: 'https://shopee.vn/user/purchase' }), create: vi.fn() },
    windows: {},
    runtime: { onMessage: { addListener: vi.fn(), removeListener: vi.fn() } },
    sidePanel: {},
    scripting: { executeScript: vi.fn(async ({ files }: { files?: string[] }) => files?.[0] === 'content.js' ? [{ result: { success: true, data: fresh } }] : []) },
  } as any;
  vi.stubGlobal('navigator', { locks: { request: (_name: string, run: () => Promise<unknown>) => run() } });
  vi.stubGlobal('chrome', chrome);
  return chrome;
}
