import { Button } from '@ui-sdk/react/button';
import { Progress, ProgressIndicator, ProgressTrack } from '@ui-sdk/react/progress';
import { useEffect, useState } from 'react';
import { t } from '../i18n/index.js';
import type { OrderDataState } from './useOrderData';

function Elapsed() {
  const [start] = useState(Date.now);
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setSeconds(Math.floor((Date.now() - start) / 1000)), 1000);
    return () => window.clearInterval(id);
  }, [start]);
  const value = [Math.floor(seconds / 60), seconds % 60].map(n => String(n).padStart(2, '0')).join(':');
  return <span className="num text-sm text-muted"><span className="sr-only">{t('dash.elapsed')} </span>{value}</span>;
}

type Props = Pick<OrderDataState, 'progress' | 'stalled' | 'saving' | 'refreshing'> & { onStop: () => void; inPanel: boolean };

export function ScanStatus({ progress, stalled, saving, refreshing, onStop, inPanel }: Props) {
  const message = saving ? t('dash.saving')
    : progress === null ? t('dash.connecting')
    : t('dash.progress', { count: progress.toLocaleString('vi-VN') });
  const title = refreshing ? t('dash.refreshing') : t('dash.scanning');
  const stop = !saving && (
    <Button onClick={onStop} className="shrink-0 cursor-pointer rounded-lg border border-control-line bg-card px-3 py-2 text-sm font-medium text-fg hover:bg-bg">
      {t('dash.stop')}
    </Button>
  );

  return (
    <section className={refreshing
      ? 'order-last w-full min-w-0 rounded-xl border border-line bg-card px-3 py-2'
      : 'mx-auto w-full max-w-md rounded-2xl border border-line bg-card p-5 text-center sm:p-7'}>
      {!refreshing && (
        <>
          <svg viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="mx-auto mb-4 size-16 text-accent-text">
            <circle cx="32" cy="32" r="32" fill="currentColor" fillOpacity=".09" stroke="none" />
            <path d="M19 49V15h26v34l-6.5-4-6.5 4-6.5-4zM26 23h12m-12 7h7" />
            <path d="M13 37h38" strokeWidth="3.5" />
          </svg>
          <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
          <p className="mt-1.5 text-sm text-muted">{t('dash.keepOpen')}</p>
        </>
      )}
      <div className={refreshing ? 'flex flex-wrap items-center gap-x-3 gap-y-1' : 'mt-6'}>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline justify-between gap-x-2 text-left">
            <span role="status" className="num text-sm font-semibold text-accent-text">{message}</span>
            <Elapsed />
          </div>
          <Progress value={null} aria-label={title} className="mt-2">
            <ProgressTrack className="block h-1.5 overflow-hidden rounded-full bg-line">
              <ProgressIndicator className="block h-full w-1/3 rounded-full bg-accent-solid motion-safe:animate-[scan-sweep_1.6s_ease-in-out_infinite_alternate] motion-reduce:w-full" />
            </ProgressTrack>
          </Progress>
        </div>
        {refreshing && stop}
      </div>
      {stalled && <p role="status" className="mt-3 rounded-lg bg-warn-bg px-3 py-2 text-left text-sm text-warn-fg">{t('dash.stalled')}</p>}
      {!refreshing && stop && <div className="mt-6">{stop}</div>}
      {inPanel && <p id="scan-tab-hint" className="mt-2 text-xs text-muted">{t('dash.waitForTab')}</p>}
    </section>
  );
}
