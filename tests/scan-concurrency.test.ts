import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { STORAGE_KEYS } from '../src/config';
import { makeData, makeOrder } from './support/orders';
import type { DecideAccount } from '../src/dashboard-app/host';
import type { OrderData } from '../src/types';

const profile = (id: number) => ({ userId: id, username: `user-${id}`, avatar: '' });
const order = (id: string, amount = 100) => makeOrder('2026-10-01T12:00:00', { orderId: id, subTotal: amount });
interface Deferred<T> { promise: Promise<T>; resolve: (value: T) => void }
const deferred = <T,>(): Deferred<T> => Promise.withResolvers<T>();
type Sender = { tab?: { id?: number } };

function install(initial: OrderData) {
  const stored: Record<string, unknown> = { [STORAGE_KEYS.STATS]: initial, [STORAGE_KEYS.TAB_ID]: 999 };
  const hosts = new Map<number, Awaited<ReturnType<typeof loadHost>>>();
  const scans = new Map<number, Deferred<unknown>>();
  const started = new Map<number, Deferred<void>>();
  const listeners = new Set<(message: unknown, sender: Sender) => void>();
  type Observer = (changes: Record<string, chrome.storage.StorageChange>, area: string) => void;
  const observers = new Set<Observer>();
  const tokens = new Map<number, string>();
  const locks = new Map<string, Promise<unknown>>();
  vi.stubGlobal('navigator', { locks: { request: (name: string, run: () => Promise<unknown>) => {
    const pending = (locks.get(name) ?? Promise.resolve()).then(run);
    locks.set(name, pending.catch(() => {}));
    return pending;
  } } });
  vi.stubGlobal('chrome', {
    tabs: { get: async (id: number) => ({ id, url: 'https://shopee.vn/user/purchase' }) },
    storage: { onChanged: {
      addListener: (listener: Observer) => observers.add(listener),
      removeListener: (listener: Observer) => observers.delete(listener),
    }, local: {
      get: async () => structuredClone(stored),
      set: async (values: Record<string, unknown>) => {
        const changes = Object.fromEntries(Object.entries(values).map(([key, value]) => [key, { oldValue: stored[key], newValue: value }]));
        Object.assign(stored, structuredClone(values));
        observers.forEach(fn => fn(changes, 'local'));
      },
    } },
    runtime: { onMessage: {
      addListener: (listener: (message: unknown, sender: Sender) => void) => listeners.add(listener),
      removeListener: (listener: (message: unknown, sender: Sender) => void) => listeners.delete(listener),
    } },
    scripting: { executeScript: async ({ target, files, args }: { target: { tabId: number }; files?: string[]; args?: string[] }) => {
      if (args) tokens.set(target.tabId, args[0]);
      if (files?.[0] !== 'content.js') return [];
      const result = deferred<unknown>();
      scans.set(target.tabId, result);
      started.get(target.tabId)!.resolve();
      return result.promise;
    } },
  });
  return {
    async host(tabId: number) {
      const host = hosts.get(tabId) ?? await loadHost(tabId);
      hosts.set(tabId, host);
      return host;
    },
    async begin(tabId: number, mode: 'merge' | 'replace' = 'merge', onProgress = (_: number) => {}, decide: DecideAccount = async () => 'replace', signal?: AbortSignal) {
      const ready = deferred<void>();
      started.set(tabId, ready);
      const host = await this.host(tabId);
      const result = host.refresh(onProgress, mode, decide, signal);
      await ready.promise;
      return { result, finish: (data: OrderData) => scans.get(tabId)!.resolve([{ result: { success: true, data } }]) };
    },
    async progress(tabId: number, count: number, token = tokens.get(tabId)) {
      for (const listener of listeners) await listener({ source: 'shopee-stats', type: 'progress', scanId: token, count }, { tab: { id: tabId } });
    },
    cached: () => stored[STORAGE_KEYS.STATS] as OrderData,
    loadCached: async () => (await (hosts.get(123) ?? loadHost(123))).loadCached(),
    listeners,
  };
}

async function loadHost(sourceTabId: number) {
  vi.resetModules();
  history.replaceState(null, '', `/dashboard-app/dashboard.html?source=${sourceTabId}`);
  return (await import('../src/dashboard-app/chrome-host')).chromeHost;
}

beforeEach(() => vi.unstubAllGlobals());
afterEach(() => {
  vi.unstubAllGlobals();
  history.replaceState(null, '', '/');
  vi.resetModules();
});

describe('concurrent dashboard scans', () => {
  it('notifies only other windows when a replacement is committed', async () => {
    const cache = install(makeData([order('A')], { user: profile(1) }));
    const chromeHost = await cache.host(123);
    const other = await cache.host(124);
    const selfChanged = vi.fn();
    const otherChanged = vi.fn();
    const stop = chromeHost.onAccountReplaced!(selfChanged);
    const stopOther = other.onAccountReplaced!(otherChanged);
    const same = await cache.begin(123);
    same.finish(makeData([order('C')], { user: profile(1) }));
    await same.result;
    expect(otherChanged).not.toHaveBeenCalled();
    const switching = await cache.begin(123);
    switching.finish(makeData([order('B')], { user: profile(2) }));
    await switching.result;
    expect(otherChanged).toHaveBeenCalledOnce();
    expect(selfChanged).not.toHaveBeenCalled();
    stop();
    stopOther();
  });

  it('does not lock out another window or honour a decision about a superseded history', async () => {
    const cache = install(makeData([order('A')], { user: profile(1) }));
    const asked = deferred<void>();
    const answer = deferred<'replace'>();
    const first = await cache.begin(123, 'merge', undefined, () => { asked.resolve(); return answer.promise; });
    first.finish(makeData([order('B')], { user: profile(2) }));
    await asked.promise;
    const next = await cache.begin(124);
    next.finish(makeData([order('C')], { user: profile(3) }));
    await next.result;
    answer.resolve('replace');
    await expect(first.result).rejects.toThrow(/thay thế/);
    expect(cache.cached().orders.map(o => o.orderId)).toEqual(['C']);
  });

  it('drops the result and progress of a scan stopped by a switch notification', async () => {
    const cache = install(makeData([order('A')], { user: profile(1) }));
    const controller = new AbortController();
    const progress = vi.fn();
    const first = await cache.begin(123, 'merge', progress, undefined, controller.signal);
    controller.abort();
    await cache.progress(123, 5);
    first.finish(makeData([order('LATE')], { user: profile(1) }));
    await expect(first.result).rejects.toThrow();
    expect(progress).not.toHaveBeenCalled();
    expect(cache.cached().orders.map(o => o.orderId)).toEqual(['A']);
  });

  it('keeps orders another dashboard committed during a slower refresh', async () => {
    const cache = install(makeData([order('C')], { user: profile(1) }));
    const first = await cache.begin(123);
    const slower = await cache.begin(124);
    first.finish(makeData([order('N'), order('C')], { user: profile(1) }));
    await first.result;
    slower.finish(makeData([order('C')], { user: profile(1) }));
    await slower.result;
    expect(cache.cached().orders.map(o => o.orderId).sort()).toEqual(['C', 'N']);
    expect(cache.cached().totalAmount).toBe(200);
  });

  it('does not regress updated orders when an older scan completes last', async () => {
    const cache = install(makeData([order('C')], { user: profile(1) }));
    const older = await cache.begin(123);
    const newer = await cache.begin(124);
    newer.finish(makeData([order('C', 500)], { user: profile(1) }));
    await newer.result;
    older.finish(makeData([order('C', 100), order('OLD', 30)], { user: profile(1) }));
    await older.result;
    expect(cache.cached().orders.map(o => [o.orderId, o.subTotal])).toEqual([['C', 500], ['OLD', 30]]);
  });

  it('keeps unique orders from an initial analysis even when a newer same-account refresh commits first', async () => {
    const cache = install(makeData([order('A', 1)], { user: profile(1) }));
    const first = await cache.begin(123, 'replace');
    const newer = await cache.begin(124);
    newer.finish(makeData([order('A', 200), order('B', 300)], { user: profile(1) }));
    await newer.result;
    first.finish(makeData([order('A', 100), order('C', 50)], { user: profile(1) }));
    await first.result;
    expect(cache.cached().orders.map(o => [o.orderId, o.subTotal])).toEqual([['A', 200], ['C', 50], ['B', 300]]);
  });

  it('cancelling a new analysis does not discard an in-flight refresh of the saved account', async () => {
    const cache = install(makeData([order('A')], { user: profile(1) }));
    const older = await cache.begin(123);
    const cancelled = await cache.begin(124, 'replace', undefined, async () => 'cancel');
    cancelled.finish(makeData([order('B')], { user: profile(2) }));
    await expect(cancelled.result).rejects.toThrow(/huỷ/);
    older.finish(makeData([order('C')], { user: profile(1) }));
    await older.result;
    expect(cache.cached().orders.map(o => o.orderId)).toEqual(['C', 'A']);
  });

  it('rejects a different-account scan that finishes after a newer refresh committed', async () => {
    const cache = install(makeData([order('A', 1)], { user: profile(1) }));
    const replacement = await cache.begin(123, 'replace');
    const newer = await cache.begin(124);
    newer.finish(makeData([order('A', 200), order('B', 300)], { user: profile(1) }));
    await newer.result;
    replacement.finish(makeData([order('C')], { user: profile(2) }));
    await expect(replacement.result).rejects.toThrow(/thay thế/);
    expect(cache.cached().orders.map(o => [o.orderId, o.subTotal])).toEqual([['A', 200], ['B', 300]]);
  });

  it('rejects an older refresh after a replacement analysis changes accounts', async () => {
    const cache = install(makeData([order('A')], { user: profile(1) }));
    const older = await cache.begin(123);
    const replacement = await cache.begin(124, 'replace');
    replacement.finish(makeData([order('B')], { user: profile(2) }));
    await replacement.result;
    const rejected = expect(older.result).rejects.toThrow();
    older.finish(makeData([order('A')], { user: profile(1) }));
    await rejected;
    expect(cache.cached().user?.userId).toBe(2);
    expect(cache.cached().orders.map(o => o.orderId)).toEqual(['B']);
  });

  it('normalizes legacy numeric IDs and deduplicates authoritative fresh rows', async () => {
    const cache = install(makeData([order('123')], { user: profile(1) }));
    const scan = await cache.begin(123);
    const legacy = JSON.parse(JSON.stringify({ ...order('123'), orderId: 123 }));
    scan.finish(makeData([legacy, order('123', 250)], { user: profile(1) }));
    const result = await scan.result;
    expect(result.added).toBe(0);
    expect(result.data.orders.map(o => [o.orderId, o.subTotal])).toEqual([['123', 250]]);
    expect((await cache.loadCached())?.totalAmount).toBe(250);
  });

  it('ignores unrelated and superseded progress without updating the active scan', async () => {
    const cache = install(makeData([order('A')], { user: profile(1) }));
    const progress = vi.fn();
    const older = await cache.begin(123, 'merge', progress);
    await cache.progress(999, 500);
    await cache.progress(123, 600, 'unrelated-scan');
    expect(progress).not.toHaveBeenCalled();
    await cache.progress(123, 2);
    expect(progress.mock.calls).toEqual([[2]]);
    const replacement = await cache.begin(124, 'replace');
    replacement.finish(makeData([order('B')], { user: profile(2) }));
    await replacement.result;
    await cache.progress(123, 900);
    expect(progress.mock.calls).toEqual([[2]]);
    const rejected = expect(older.result).rejects.toThrow();
    older.finish(makeData([order('A')], { user: profile(1) }));
    await rejected;
  });

  it('discards the old account even if the storage notification reaches a later-started scan late', async () => {
    const cache = install(makeData([order('A')], { user: profile(1) }));
    const switchAccount = await cache.begin(123);
    const decide = vi.fn(async () => 'replace' as const);
    const stale = await cache.begin(124, 'merge', undefined, decide);
    switchAccount.finish(makeData([order('B')], { user: profile(2) }));
    await switchAccount.result;
    stale.finish(makeData([order('A')], { user: profile(1) }));
    await expect(stale.result).rejects.toThrow(/thay thế/);
    expect(decide).not.toHaveBeenCalled();
    expect(cache.cached().user?.userId).toBe(2);
  });

  it('accepts a newer refresh of the same account after another scan discovers the account change', async () => {
    const cache = install(makeData([order('A')], { user: profile(1) }));
    const first = await cache.begin(123);
    const newer = await cache.begin(124);
    first.finish(makeData([order('B')], { user: profile(2) }));
    await first.result;
    newer.finish(makeData([order('B', 500), order('N')], { user: profile(2) }));
    await newer.result;
    expect(cache.cached().user?.userId).toBe(2);
    expect(cache.cached().orders.map(o => [o.orderId, o.subTotal])).toEqual([['B', 500], ['N', 100]]);
  });
});
