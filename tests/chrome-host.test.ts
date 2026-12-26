import { afterEach, describe, expect, it, vi } from 'vitest';
import { chromeHost } from '../src/dashboard-app/chrome-host';
import { SCAN_REQUEST, SHARE_REQUEST, STORAGE_KEYS } from '../src/config';
import type { OrderData, UserProfile } from '../src/types';
import { makeData, makeOrder } from './support/orders';

const profile = (username: string, ids: Partial<Pick<UserProfile, 'userId' | 'uid'>> = {}): UserProfile => ({ username, avatar: '', ...ids });

afterEach(() => vi.unstubAllGlobals());

describe('Chrome scan account isolation', () => {
  it.each(['replace', 'merge'] as const)('retains missing orders on a same-account %s with textual ID', async mode => {
    let stored = makeData([makeOrder(null, { orderId: 'old' })], { user: profile('before', { userId: 42 }) });
    const fresh = makeData([makeOrder(null, { orderId: 'new' })], { user: profile('after', { userId: '42' }) });
    installChrome(() => stored, value => { stored = value; }, fresh);
    const ask = vi.fn();
    await chromeHost.refresh(() => {}, mode, ask);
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

    const decide = vi.fn(async () => keep ? 'merge' as const : 'replace' as const);
    const scan = await chromeHost.refresh(() => {}, 'merge', decide);
    if (!keep) expect(decide).toHaveBeenCalledWith(expect.objectContaining({ reason: 'different' }));
    else if (!fresh || (cached.userId && !fresh.userId)) expect(decide).toHaveBeenCalledWith(expect.objectContaining({ reason: 'unknown' }));
    else expect(decide).not.toHaveBeenCalled();

    expect(scan.data.orders.map(o => o.orderId)).toEqual(keep ? ['CACHED'] : []);
    expect(scan.data.totalAmount).toBe(keep ? 450000 : 0);
    expect(stored.orders).toEqual(scan.data.orders);
    expect(stored.user).toEqual(fresh ?? cached);
  });

  it.each(['merge', 'replace'] as const)('preserves history when a decision is cancelled or storage fails in %s', async mode => {
    const previous = makeData([makeOrder(null, { orderId: 'OLD' })], { user: profile('saved') });
    const fresh = makeData([makeOrder(null, { orderId: 'NEW' })], { user: null });
    const persist = vi.fn(() => { throw new Error('Storage full'); });
    installChrome(() => previous, persist, fresh);
    await expect(chromeHost.refresh(() => {}, mode, async () => 'cancel')).rejects.toThrow(/huỷ/);
    expect(persist).not.toHaveBeenCalled();
    await expect(chromeHost.refresh(() => {}, mode, async () => 'replace')).rejects.toThrow('Storage full');
    expect((await chromeHost.loadCached())?.orders.map(o => o.orderId)).toEqual(['OLD']);
  });

  it('never merges known different accounts, even if the caller requests it', async () => {
    const previous = makeData([makeOrder(null)], { user: profile('A') });
    const persist = vi.fn();
    installChrome(() => previous, persist, makeData([], { user: profile('B') }));
    await expect(chromeHost.refresh(() => {}, 'merge', async () => 'merge')).rejects.toThrow(/huỷ/);
    expect(persist).not.toHaveBeenCalled();
  });

  it('does not carry the previous profile or orders into a new analysis with no profile', async () => {
    let stored = makeData([makeOrder('2026-10-01T10:00:00')], { user: profile('previous') });
    installChrome(() => stored, value => { stored = value; }, makeData([], { user: null }));

    await chromeHost.refresh(() => {}, 'replace', async () => 'replace');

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
    await chromeHost.refresh(() => {}, 'merge');
    expect((await chromeHost.loadCached())?.orders.map(o => o.orderId)).toEqual([incoming.orderId, previous.orderId]);
    expect(stored.pendingReview ?? []).toEqual([]);
  });

  it('keeps a suspect old row for review without counting it twice after a reload or retry', async () => {
    let stored = makeData([old], { user });
    const fresh = makeData([recent], { user });
    installChrome(() => stored, next => { stored = next; }, fresh);
    for (const mode of ['replace', 'merge'] as const) {
      await chromeHost.refresh(() => {}, mode);
      const history = await chromeHost.loadCached();
      expect(history?.orders).toEqual([recent]);
      expect(history?.pendingReview).toEqual([old]);
      expect(history?.totalCount).toBe(1);
      expect(history?.totalAmount).toBe(100000);
    }
    fresh.orders.push({ ...old, exactOrderId: true });
    await chromeHost.refresh(() => {}, 'merge');
    expect(stored.orders).toHaveLength(2);
    expect(stored.totalAmount).toBe(200000);
    expect(stored.pendingReview ?? []).toEqual([]);
  });
});

describe('Chrome dashboard scan request', () => {
  afterEach(() => {
    history.replaceState(null, '', '/');
    localStorage.clear();
    vi.resetModules();
  });

  const load = async (search: string) => {
    vi.resetModules();
    history.replaceState(null, '', `/dashboard-app/dashboard.html${search}`);
    return (await import('../src/dashboard-app/chrome-host')).chromeHost;
  };

  it('scans once for the token the popup left, then strips it from the URL', async () => {
    localStorage.setItem(SCAN_REQUEST, 'abc');

    expect((await load('?fetch=abc')).scanOnOpen).toBe(true);
    expect(window.location.search).toBe('');
    expect(localStorage.getItem(SCAN_REQUEST)).toBeNull();
  });

  it('reads the cache when the panel reopens on a spent or foreign token', async () => {
    expect((await load('?fetch=abc')).scanOnOpen).toBe(false);
    localStorage.setItem(SCAN_REQUEST, 'new');
    expect((await load('?fetch=old')).scanOnOpen).toBe(false);
    expect(localStorage.getItem(SCAN_REQUEST)).toBe('new');
  });

  it('opens the share dialog once for the token the popup left, without scanning', async () => {
    localStorage.setItem(SHARE_REQUEST, 'abc');

    const host = await load('?share=abc');
    expect([host.shareOnOpen, host.scanOnOpen]).toEqual([true, false]);
    expect(window.location.search).toBe('');
    expect((await load('?share=abc')).shareOnOpen).toBe(false);
  });
});

function installChrome(read: () => OrderData, persist: (data: OrderData) => void, fresh: OrderData) {
  const metadata: Record<string, unknown> = {};
  vi.stubGlobal('chrome', {
    storage: { local: {
      get: async () => ({ ...metadata, [STORAGE_KEYS.STATS]: read(), [STORAGE_KEYS.TAB_ID]: 123 }),
      set: async (value: Record<string, unknown>) => {
        Object.assign(metadata, value);
        if (STORAGE_KEYS.STATS in value) persist(value[STORAGE_KEYS.STATS] as OrderData);
      },
    } },
    runtime: { onMessage: { addListener: vi.fn(), removeListener: vi.fn() } },
    scripting: { executeScript: async ({ files }: { files?: string[] }) => files?.[0] === 'content.js' ? [{ result: { success: true, data: fresh } }] : [] },
  });
}
