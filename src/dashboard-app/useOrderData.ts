import { useCallback, useEffect, useRef, useState } from 'react';
import { t } from '../i18n/index.js';
import type { OrderData } from '../types/index.js';
import { CancelledScan, type AccountChoice, type AccountQuestion, type DashboardHost } from './host';

/** No progress for this long: tell the user Shopee is slow. */
const STALL_MS = 30_000;

type Phase = 'changed' | 'loading' | 'empty' | 'error' | 'ready';

export interface OrderDataState {
  decision?: { question: AccountQuestion; choose: (choice: AccountChoice) => void };
  phase: Phase;
  /** Set once a load or scan has produced orders; kept while a background refresh runs. */
  data: OrderData | null;
  /** Orders fetched so far during a scan; null before the first progress report. */
  progress: number | null;
  stalled: boolean;
  /** A scan (not just a cache read) is behind the `loading` phase. */
  scanning: boolean;
  /** A scan is running while the previous data stays on screen. */
  refreshing: boolean;
  /** Outcome of the last background refresh. */
  notice: { kind: 'info' | 'error'; text: string } | null;
  /** Message of the failure behind the `error` phase. */
  error: string | null;
}

const messageOf = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Loads the orders (cache or scan) and exposes the loading / empty / error / ready states. */
export function useOrderData(host: DashboardHost): OrderDataState & { refresh: () => void } {
  const [state, setState] = useState<OrderDataState>({
    phase: 'loading', data: null, progress: null, stalled: false, scanning: host.scanOnOpen, refreshing: false, notice: null, error: null,
  });
  const [session] = useState(() => new AbortController());
  const busy = useRef(false);
  const dataRef = useRef<OrderData | null>(null);
  const stallTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const armStall = useCallback(() => {
    clearTimeout(stallTimer.current);
    stallTimer.current = setTimeout(() => setState(s => ({ ...s, stalled: true })), STALL_MS);
  }, []);

  const scan = useCallback(async () => {
    if (busy.current || session.signal.aborted) return;
    busy.current = true;
    // With data on screen a scan runs in the background; otherwise it replaces the screen with the skeleton.
    const background = dataRef.current !== null;
    setState(s => background
      ? { ...s, refreshing: true, notice: null, progress: null, stalled: false }
      : { ...s, phase: 'loading', scanning: true, error: null, progress: null, stalled: false });
    armStall();
    try {
      const { data, added } = await host.refresh(count => {
        if (session.signal.aborted) return;
        setState(s => ({ ...s, progress: count, stalled: false }));
        armStall();
      }, question => new Promise(resolve => {
        clearTimeout(stallTimer.current);
        if (session.signal.aborted) return resolve('cancel');
        const cancel = () => resolve('cancel');
        const choose = (choice: AccountChoice) => {
          session.signal.removeEventListener('abort', cancel);
          resolve(choice);
        };
        session.signal.addEventListener('abort', cancel, { once: true });
        setState(s => ({ ...s, stalled: false, decision: { question, choose } }));
      }), session.signal);
      if (session.signal.aborted) return;
      dataRef.current = data;
      setState(s => ({
        ...s,
        phase: data.orders.length > 0 ? 'ready' : 'empty',
        data,
        notice: background ? { kind: 'info', text: added > 0 ? t('dash.added', { n: added }) : t('dash.noneAdded') } : null,
      }));
    } catch (e) {
      if (session.signal.aborted) return;
      const notice = e instanceof CancelledScan
        ? { kind: 'info' as const, text: e.message }
        : { kind: 'error' as const, text: t('dash.refreshError', { message: messageOf(e) }) };
      // A failed first scan still shows what an earlier scan saved, instead of a dead-end error.
      const saved = background ? null : await host.loadCached().catch(() => null);
      if (session.signal.aborted) return;
      if (saved?.orders.length) dataRef.current = saved;
      setState(s => background ? { ...s, notice }
        : dataRef.current ? { ...s, phase: 'ready', data: dataRef.current, notice }
        : { ...s, phase: 'error', error: messageOf(e) });
    } finally {
      clearTimeout(stallTimer.current);
      busy.current = false;
      setState(s => ({ ...s, decision: undefined, refreshing: false, scanning: false, progress: null, stalled: false }));
    }
  }, [host, armStall, session]);

  useEffect(() => {
    const unsubscribe = host.onAccountReplaced?.(() => {
      session.abort();
      clearTimeout(stallTimer.current);
      dataRef.current = null;
      setState({ phase: 'changed', data: null, progress: null, stalled: false, scanning: false, refreshing: false, notice: null, error: null });
    });
    return () => {
      clearTimeout(stallTimer.current);
      unsubscribe?.();
    };
  }, [host, session]);

  useEffect(() => {
    let live = true;
    const open = async () => {
      try {
        const launch = host.launch ? await host.launch : null;
        if (!live || session.signal.aborted) return;
        if (launch === 'scan' || host.scanOnOpen) {
          await scan();
          return;
        }
        const data = await host.loadCached();
        if (!live || session.signal.aborted) return;
        dataRef.current = data?.orders.length ? data : null;
        setState(s => ({
          ...s,
          phase: dataRef.current ? 'ready' : 'empty',
          data: dataRef.current,
          notice: launch === 'failed' ? { kind: 'error', text: t('dash.error.launch') } : null,
        }));
      } catch (e) {
        if (live && !session.signal.aborted) setState(s => ({ ...s, phase: 'error', error: messageOf(e) }));
      }
    };
    void open();
    return () => { live = false; };
  }, [host, scan, session]);

  return { ...state, refresh: () => void scan() };
}
