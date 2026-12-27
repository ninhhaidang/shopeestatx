import { useCallback, useEffect, useRef, useState } from 'react';
import { t } from '../i18n/index.js';
import type { OrderData } from '../types/index.js';
import { CancelledScan, type AccountChoice, type AccountQuestion, type DashboardHost } from './host';

/** No progress for this long: tell the user Shopee is slow. */
const STALL_MS = 30_000;

type Phase = 'changed' | 'stopped' | 'loading' | 'empty' | 'error' | 'ready';

export interface OrderDataState {
  decision?: { question: AccountQuestion; choose: (choice: AccountChoice) => void };
  phase: Phase;
  /** Set once a load or scan has produced orders; kept while a background refresh runs. */
  data: OrderData | null;
  /** Orders fetched so far during a scan; null before the first progress report. */
  progress: number | null;
  stalled: boolean;
  saving: boolean;
  /** A scan (not just a cache read) is behind the `loading` phase. */
  scanning: boolean;
  /** A scan is running while the previous data stays on screen. */
  refreshing: boolean;
  /** Outcome of the last background refresh. */
  notice: { kind: 'info' | 'error'; text: string } | null;
  /** Message of the failure behind the `error` phase. */
  error: string | null;
}

const idle = { decision: undefined, refreshing: false, scanning: false, saving: false, progress: null, stalled: false };

function messageOf(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  if (/^Failed to fetch orders \(HTTP (401|403)\)/.test(message)) return t('dash.error.login');
  if (/^Failed to fetch orders \(HTTP 429\)/.test(message)) return t('dash.error.rateLimit');
  if (/^Failed to fetch orders|^Shopee API error|^Invalid .*Shopee/.test(message)) return t('dash.error.unavailable');
  if (/^Failed to fetch|^NetworkError/.test(message)) return t('dash.error.network');
  if (message.startsWith('Shopee account changed')) return t('dash.error.switched');
  return message;
}

export function useOrderData(host: DashboardHost) {
  const [state, setState] = useState<OrderDataState>({
    ...idle, phase: 'loading', data: null, scanning: host.scanOnOpen && !host.launch, notice: null, error: null,
  });
  const replaced = useRef(false);
  const active = useRef<AbortController | null>(null);
  const saving = useRef(false);
  const dataRef = useRef<OrderData | null>(null);
  const stallTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const armStall = useCallback(() => {
    clearTimeout(stallTimer.current);
    stallTimer.current = setTimeout(() => setState(s => ({ ...s, stalled: true })), STALL_MS);
  }, []);

  const abort = useCallback(() => {
    clearTimeout(stallTimer.current);
    active.current?.abort();
    active.current = null;
    saving.current = false;
  }, []);

  const stop = () => {
    if (!active.current || saving.current) return;
    abort();
    setState(s => s.refreshing
      ? { ...s, ...idle, notice: { kind: 'info', text: t('dash.stop.kept') } }
      : { ...s, ...idle, phase: 'stopped' });
  };

  const scan = useCallback(async () => {
    if (active.current || replaced.current) return;
    const controller = new AbortController();
    const { signal } = controller;
    active.current = controller;
    const background = dataRef.current !== null;
    setState(s => background
      ? { ...s, ...idle, refreshing: true, notice: null }
      : { ...s, ...idle, phase: 'loading', scanning: true, error: null, notice: null });
    armStall();
    try {
      const { data, added } = await host.refresh(count => {
        if (signal.aborted) return;
        setState(s => ({ ...s, progress: count, stalled: false }));
        armStall();
      }, question => new Promise(resolve => {
        if (signal.aborted) return resolve('cancel');
        clearTimeout(stallTimer.current);
        const cancel = () => resolve('cancel');
        const choose = (choice: AccountChoice) => {
          signal.removeEventListener('abort', cancel);
          resolve(choice);
        };
        signal.addEventListener('abort', cancel, { once: true });
        setState(s => ({ ...s, stalled: false, decision: { question, choose } }));
      }), signal, () => {
        if (signal.aborted) return;
        // Once Chrome accepts the storage write it can no longer be cancelled.
        saving.current = true;
        clearTimeout(stallTimer.current);
        setState(s => ({ ...s, saving: true, stalled: false, decision: undefined }));
      });
      if (signal.aborted) return;
      dataRef.current = data.orders.length ? data : null;
      setState(s => ({
        ...s,
        phase: data.orders.length > 0 ? 'ready' : 'empty',
        data,
        notice: background ? { kind: 'info', text: added > 0 ? t('dash.added', { n: added }) : t('dash.noneAdded') } : null,
      }));
    } catch (e) {
      if (signal.aborted) return;
      const notice = e instanceof CancelledScan
        ? { kind: 'info' as const, text: e.message }
        : { kind: 'error' as const, text: t('dash.refreshError', { message: messageOf(e) }) };
      const saved = background ? null : await host.loadCached().catch(() => null);
      if (signal.aborted) return;
      if (saved?.orders.length) dataRef.current = saved;
      setState(s => background ? { ...s, notice }
        : dataRef.current ? { ...s, phase: 'ready', data: dataRef.current, notice }
        : { ...s, phase: 'error', error: messageOf(e) });
    } finally {
      // A stopped request may settle after its replacement has started.
      if (active.current === controller) {
        clearTimeout(stallTimer.current);
        active.current = null;
        saving.current = false;
        setState(s => ({ ...s, ...idle }));
      }
    }
  }, [host, armStall]);

  useEffect(() => {
    const unsubscribe = host.onAccountReplaced?.(() => {
      replaced.current = true;
      abort();
      dataRef.current = null;
      setState({ ...idle, phase: 'changed', data: null, notice: null, error: null });
    });
    return () => {
      abort();
      unsubscribe?.();
    };
  }, [host, abort]);

  useEffect(() => {
    let live = true;
    armStall();
    const open = async () => {
      try {
        const launch = host.launch ? await host.launch : null;
        if (!live || replaced.current) return;
        if (launch === 'scan' || host.scanOnOpen) {
          await scan();
          return;
        }
        const data = await host.loadCached();
        if (!live || replaced.current) return;
        clearTimeout(stallTimer.current);
        dataRef.current = data?.orders.length ? data : null;
        setState(s => ({
          ...s,
          ...idle,
          phase: dataRef.current ? 'ready' : 'empty',
          data: dataRef.current,
          notice: launch === 'failed' ? { kind: 'error', text: t('dash.error.launch') } : null,
        }));
      } catch (e) {
        if (!live || replaced.current) return;
        clearTimeout(stallTimer.current);
        setState(s => ({ ...s, ...idle, phase: 'error', error: messageOf(e) }));
      }
    };
    void open();
    return () => { live = false; };
  }, [host, scan, armStall]);

  return { ...state, refresh: () => void scan(), stop };
}
