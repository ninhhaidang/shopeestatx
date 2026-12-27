import { Tabs, TabsList, TabsPanel, TabsTab } from '@ui-sdk/react/tabs';
import { useEffect, useMemo, useRef, useState } from 'react';
import { getHomeUrl } from '../config.js';
import { monthOf, orderYears } from '../dashboard/month.js';
import { shopIdentity } from '../dashboard/shop.js';
import { isExcludedOrder } from '../dashboard/order-status.js';
import { shareDataOf } from '../dashboard/share-image.js';
import { tierBetween } from '../dashboard/tier.js';
import { filterByRange, resolveRange, type RangeSelection } from '../dashboard/range.js';
import { formatDate } from '../i18n/format.js';
import { t } from '../i18n/index.js';
import { Button } from '../ui/components/Button';
import { Logo } from '../ui/components/Logo';
import { StateMessage } from '../ui/components/StateMessage';
import { ThemeToggle } from '../ui/components/ThemeToggle';
import { AccountDecisionDialog } from './AccountDecisionDialog';
import { HistoryReview } from './components/HistoryReview';
import { AccountChip } from './AccountChip';
import { DashboardContext, type OrdersFilter } from './context';
import type { DashboardHost } from './host';
import { ScanStatus } from './ScanStatus';
import { OverviewSkeleton } from './OverviewSkeleton';
import { RangePicker } from './RangePicker';
import { loadShareStyle, saveShareStyle, type ShareStyle } from './share-style';
import { ShareDialog, type ShareOption } from './tabs/overview/ShareDialog';
import { TABS, type TabId } from './tabs';
import { formatUpdated } from './updated';
import { useOrderData } from './useOrderData';

const ALL_TIME: RangeSelection = { preset: 'all' };

const currentTime = () => new Date();

/**
 * Dashboard root: top bar (logo, tabs, global date range, refresh, share image, theme) and the active screen.
 * One layout for every width: below the container's 48rem the tabs take their own row under the logo
 * and the toolbar wraps under them (container queries, ADR-0002).
 */
export function Dashboard({ host, now = currentTime }: { host: DashboardHost; now?: () => Date }) {
  const orderData = useOrderData(host);
  const { phase, data, refreshing, notice, progress, stalled, scanning } = orderData;
  const [tab, setTab] = useState<TabId>('overview');
  // Set only by "open these orders" links; any other way into a tab starts unfiltered.
  const [ordersFilter, setOrdersFilter] = useState<OrdersFilter>({});
  const openTab = (id: TabId) => {
    setOrdersFilter({});
    setTab(id);
  };
  const [selection, setSelection] = useState<RangeSelection>(ALL_TIME);
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [inSidePanel, setInSidePanel] = useState(false);
  const mainRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (mainRef.current) mainRef.current.scrollTop = 0;
  }, [tab, phase]);
  const [showRefreshHelp, setShowRefreshHelp] = useState(false);
  const needsSource = host.hasSource === false;
  const [openTabError, setOpenTabError] = useState(false);
  useEffect(() => {
    host.inSidePanel?.().then(setInSidePanel, () => {});
  }, [host]);
  const openInTab = () => {
    setOpenTabError(false);
    try {
      void Promise.resolve(host.openInTab?.()).catch(() => setOpenTabError(true));
    } catch {
      setOpenTabError(true);
    }
  };

  const [clock, setClock] = useState(now);
  useEffect(() => {
    const sync = () => setClock(now());
    sync();
    const timer = window.setInterval(sync, 60_000);
    window.addEventListener('focus', sync);
    document.addEventListener('visibilitychange', sync);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', sync);
      document.removeEventListener('visibilitychange', sync);
    };
  }, [now, data]);
  // Clock ticks update the timestamp, but do not change a selected period during the day.
  const day = new Date(clock.getFullYear(), clock.getMonth(), clock.getDate()).getTime();
  const range = useMemo(() => resolveRange(selection, new Date(day)), [selection, day]);
  const years = useMemo(() => (data ? orderYears(data.orders) : []), [data]);
  const shareYears = useMemo(() => (data ? orderYears(data.orders.filter(o => !isExcludedOrder(o))) : []), [data]);
  const orders = useMemo(() => (data ? filterByRange(data.orders, range) : []), [data, range]);
  // The image leads with the latest year that has an eligible spend order.
  const [shareStyle, setShareStyleState] = useState(loadShareStyle);
  const setShareStyle = (next: ShareStyle) => {
    setShareStyleState(next);
    saveShareStyle(next);
  };
  const accountName = data?.user?.username || data?.user?.name || '';
  const yearShare = useMemo(() => {
    const year = shareYears[0];
    if (!data || year === undefined) return null;
    const tier = tierBetween(data.orders, new Date(year, 0, 1), new Date(year, 11, 31));
    const share = shareDataOf(data.orders.filter(o => monthOf(o)?.year === year), tier, year);
    return share.orders > 0 ? { year, data: share } : null;
  }, [data, shareYears]);
  const rangeShare = useMemo(() => {
    if (!data) return null;
    const share = shareDataOf(orders, tierBetween(data.orders, range.start, range.end));
    const period = range.start && range.end ? `${formatDate(range.start)} – ${formatDate(range.end)}`
      : range.start ? t('share.from', { date: formatDate(range.start) })
      : range.end ? t('share.to', { date: formatDate(range.end) })
      : t('share.all');
    return share.orders > 0 ? { ...share, period } : null;
  }, [data, orders, range]);
  const canShare = phase === 'ready' && (yearShare !== null || rangeShare !== null);
  const [sharing, setSharing] = useState<ShareOption['key'] | null>(null);
  useEffect(() => {
    if (!canShare || orderData.decision) setSharing(null);
  }, [canShare, orderData.decision]);
  const sharedOnOpen = useRef(false);
  const [shareOnOpen, setShareOnOpen] = useState(host.shareOnOpen ?? false);
  useEffect(() => {
    if (!host.launch) return;
    let live = true;
    void host.launch.then(request => live && request === 'share' && setShareOnOpen(true), () => {});
    return () => { live = false; };
  }, [host]);
  useEffect(() => {
    if (!shareOnOpen || sharedOnOpen.current || phase === 'loading') return;
    sharedOnOpen.current = true;
    if (canShare) setSharing('year');
  }, [shareOnOpen, canShare, phase]);
  const shareOptions = useMemo(() => {
    if (!sharing || !canShare) return null;
    const options: ShareOption[] = [];
    if (yearShare) options.push({ key: 'year', label: t('share.period.year', { year: yearShare.year }), data: yearShare.data });
    if (rangeShare) options.push({ key: 'range', label: t('share.period.range'), data: rangeShare });
    if (sharing === 'range') options.reverse();
    return options;
  }, [sharing, canShare, yearShare, rangeShare]);
  const context = useMemo(() => {
    if (!data) return null;
    const showOrders = (filter: OrdersFilter) => {
      if (filter.shop && !orders.some(order => shopIdentity(order) === filter.shop)) setSelection(ALL_TIME);
      setOrdersFilter(filter);
      setTab('orders');
      // The clicked row unmounts with the tab; keep focus on the tab it led to.
      tabRefs.current.orders?.focus();
    };
    return { data, orders, range, selection, setSelection, resetRange: () => setSelection(ALL_TIME), now: clock, refresh: needsSource ? () => setShowRefreshHelp(true) : orderData.refresh, ordersFilter, showOrders, yearShare, shareStyle, openShare: () => setSharing('year') };
  }, [data, orders, range, selection, clock, ordersFilter, yearShare, shareStyle, needsSource]);

  const stamp = data?.cachedAt ?? data?.fetchedAt;
  const busy = phase === 'loading' || refreshing;
  const panelTools = (
    <>
      <ThemeToggle />
      {inSidePanel && host.openInTab && (
        <Button variant="outline" className="p-1.5" aria-label={t('dash.openInTab')} title={scanning || refreshing ? t('dash.waitForTab') : t('dash.openInTab')}
          disabled={busy} aria-describedby={scanning || refreshing ? 'scan-tab-hint' : undefined} onClick={openInTab}>
          <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" className="size-4">
            <path d="M9 2.5h4.5V7M13.5 2.5 7.5 8.5M11.5 9.5v3a1 1 0 0 1-1 1h-7a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1h3" />
          </svg>
        </Button>
      )}
    </>
  );
  const scanStatus = (scanning || refreshing) && (
    <ScanStatus progress={progress} stalled={stalled} refreshing={refreshing} saving={orderData.saving}
      inPanel={inSidePanel && !!host.openInTab} onStop={orderData.stop} />
  );
  const decision = orderData.decision && <AccountDecisionDialog {...orderData.decision} />;

  if (scanning || phase === 'stopped') {
    return (
      <div className="flex min-h-dvh flex-col bg-bg text-fg">
        <header className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
          <Logo />
          <div className="flex items-center gap-3">{panelTools}</div>
        </header>
        <main className="flex flex-1 flex-col justify-center px-4 pt-3 pb-12">
          {scanStatus || (
            <StateMessage title={t('dash.stop.title')} message={t('dash.stop.message')}
              action={{ label: t('dash.stop.retry'), onClick: orderData.refresh }} />
          )}
          {openTabError && <p role="alert" className="mt-3 text-center text-sm text-bad">{t('dash.openInTabError')}</p>}
        </main>
        {decision}
      </div>
    );
  }

  if (phase === 'changed') {
    return (
      <main className="min-h-dvh bg-bg px-4 py-8 text-fg">
        <StateMessage title={t('account.changed')} action={host.openSaved && { label: t('account.view'), onClick: host.openSaved }} />
      </main>
    );
  }

  const refreshHelp = (
    <span>
      {t('dash.reconnect')} <a className="font-medium text-accent-text underline underline-offset-2" target="_blank" rel="noopener noreferrer" href={getHomeUrl()}>{t('dash.shopee')}</a>
    </span>
  );
  let content;
  if (phase === 'loading') {
    content = stalled
      ? <StateMessage title={t('dash.slowOpen')} message={t('dash.error.startup')} />
      : <OverviewSkeleton />;
  } else if (phase === 'error') {
    content = needsSource ? (
      <StateMessage tone="error" title={t('dash.error.title')} message={<>{orderData.error} {refreshHelp}</>} />
    ) : (
      <StateMessage tone="error" title={t('dash.error.title')} message={orderData.error} action={{ label: t('dash.error.retry'), onClick: orderData.refresh }} />
    );
  } else if (phase === 'empty' || !context) {
    content = needsSource ? (
      <StateMessage title={t('dash.empty.title')} message={refreshHelp} />
    ) : (
      <StateMessage title={t('dash.empty.title')} message={t('dash.empty.message')} action={{ label: t('dash.empty.action'), onClick: orderData.refresh }} />
    );
  } else {
    const Active = TABS.find((def) => def.id === tab)!.component;
    content = (
      <DashboardContext.Provider value={context}>
        <Active />
      </DashboardContext.Provider>
    );
  }

  return (
    <div className="@container h-dvh bg-bg text-fg">
      <Tabs
        value={tab}
        onValueChange={next => next && openTab(next)}
        loop
        className="grid h-full min-w-0 grid-cols-[minmax(0,1fr)] grid-rows-[auto_auto_auto_minmax(0,1fr)] @3xl:grid-cols-[auto_minmax(0,1fr)_auto] @3xl:grid-rows-[auto_auto_minmax(0,1fr)] @6xl:grid-cols-[auto_auto_minmax(0,1fr)_auto] @6xl:grid-rows-[auto_minmax(0,1fr)]"
      >
        <div className="col-start-1 row-start-1 flex items-center px-4 pt-3 @3xl:py-3">
          <Logo />
        </div>

        <nav
          className="col-span-full row-start-2 mt-1 border-b border-line @3xl:mt-0 @3xl:border-0 @3xl:[grid-column:2] @3xl:row-start-1 @3xl:self-center"
        >
          <TabsList aria-label={t('dash.tabs.label')} className="flex @3xl:gap-1">
            {TABS.map(def => (
              <TabsTab
                key={def.id}
                value={def.id}
                ref={(el: HTMLButtonElement | null) => {
                  tabRefs.current[def.id] = el;
                }}
                className={({ selected }) =>
                  `-mb-px flex-1 cursor-pointer px-3 py-2.5 text-sm @3xl:mb-0 @3xl:flex-none @3xl:rounded-lg @3xl:py-1.5 ${
                    selected
                      ? 'border-b-2 border-accent-text font-semibold text-accent-text @3xl:border-b-0 @3xl:bg-card @3xl:text-fg @3xl:shadow-[0_0_0_1px_var(--line)]'
                      : 'border-b-2 border-transparent text-muted hover:text-fg @3xl:border-b-0'
                  }`
                }
              >
                {t(def.label)}
              </TabsTab>
            ))}
          </TabsList>
        </nav>

        <div className="col-span-full row-start-3 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 px-4 pt-3 pb-3 @3xl:row-start-2 @3xl:pt-0 @6xl:[grid-column:3] @6xl:justify-end @6xl:row-start-1 @6xl:p-3">
          <RangePicker value={selection} onChange={setSelection} years={years} now={clock} />
          {needsSource ? (phase === 'ready' && (
            <Button variant="outline" aria-expanded={showRefreshHelp} onClick={() => setShowRefreshHelp(!showRefreshHelp)}>
              {t('dash.howToRefresh')}
            </Button>
          )) : (
            <Button variant="outline" className="inline-flex items-center gap-1.5 @max-md:p-1.5" title={t('dash.refresh')} disabled={busy} onClick={orderData.refresh}>
              <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" className={`size-4 ${refreshing ? 'motion-safe:animate-spin' : ''}`}>
                <path d="M13.5 8a5.5 5.5 0 1 1-1.6-3.9M13.5 2.5v3h-3" />
              </svg>
              <span className="@max-md:sr-only">{t('dash.refresh')}</span>
            </Button>
          )}
          {canShare && (
            <Button variant="solid" className="inline-flex items-center gap-1.5" onClick={() => setSharing(selection.preset === 'all' ? 'year' : 'range')}>
              <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" className="size-4">
                <path d="M2.5 5.5a1 1 0 0 1 1-1h2l1-1.5h3l1 1.5h2a1 1 0 0 1 1 1v6.5a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1z" />
                <circle cx="8" cy="8.5" r="2.25" />
              </svg>
              {t('share.open')}
            </Button>
          )}
          <div className="order-2 flex min-w-0 flex-col text-xs wrap-anywhere text-muted @3xl:order-none">
            {accountName && notice?.kind !== 'error' && <span className="max-w-52 truncate font-medium text-fg @2xl:hidden" title={accountName}>{accountName}</span>}
            {stamp && <span>{formatUpdated(stamp, clock)}</span>}
            {!refreshing && <span role="status" className={notice?.kind === 'error' ? 'text-bad' : undefined}>
              {notice?.text}
              {notice?.kind === 'error' && data && <span className="block font-medium">{t('dash.saved')}{accountName && ` · ${accountName}`}</span>}
            </span>}
          </div>
          {needsSource && showRefreshHelp && phase === 'ready' && (
            <div className="order-last basis-full rounded-lg bg-card p-3 text-sm text-muted">{refreshHelp}</div>
          )}
          {scanStatus}
          {openTabError && <p role="alert" className="basis-full text-sm text-bad">{t('dash.openInTabError')}</p>}
        </div>

        <div className="col-start-1 row-start-1 flex min-w-0 items-center gap-3 justify-self-end px-4 py-3 @3xl:col-start-3 @6xl:col-start-4">
          {data?.user && <AccountChip user={data.user} />}
          {panelTools}
        </div>

        <main
          ref={mainRef}
          // relative: absolute children (sr-only labels) must be clipped here, or they stretch the page and add a 2nd scrollbar.
          className="relative col-span-full row-start-4 min-h-0 min-w-0 overflow-y-auto px-4 pb-8 pt-2 outline-none @3xl:row-start-3 @3xl:px-6 @6xl:row-start-2"
        >
          {tab === 'overview' && data && <HistoryReview data={data} />}
          {TABS.map(def => (
            <TabsPanel key={def.id} value={def.id} className="mx-auto max-w-[104rem] outline-none">
              {content}
            </TabsPanel>
          ))}
        </main>
      </Tabs>
      {decision}
      {shareOptions && !orderData.decision && <ShareDialog key={accountName} options={shareOptions} accountName={accountName} avatarUrl={data?.user?.avatar} style={shareStyle} onStyle={setShareStyle} onClose={() => setSharing(null)} />}
    </div>
  );
}
