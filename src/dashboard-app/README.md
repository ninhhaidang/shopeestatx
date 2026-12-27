# Dashboard application

## Overview

React dashboard entry point, host boundary, order-loading state machine, global date range, and tab composition. Domain calculations and exports live in `src/dashboard`; reusable visual controls/themes live in `src/ui`; localized text comes from `src/i18n`.

## Interface

- [main.tsx](main.tsx) initializes locale and mounts `Dashboard` in React strict mode beneath the theme provider. It checks development-only `?mock=1` before dynamically importing the Chrome host, so mock mode cannot read extension history or claim a real launch request. Chrome host is selected when Chrome storage and scripting APIs exist; otherwise mock host is used. Release builds ignore `?mock=1`.
- [Dashboard.tsx](Dashboard.tsx): `Dashboard({ host: DashboardHost, now?: () => Date })` manages selected tab, range selection, clock, and loading/empty/error/ready presentation.
- [host.ts](host.ts): `DashboardHost` exposes `scanOnOpen`, optional asynchronous `launch`, `loadCached(): Promise<OrderData | null>`, and `refresh(onProgress, decide?, signal?, onSaving?): Promise<{ data: OrderData; added: number }>`, plus optional panel navigation and cross-window account replacement notifications.
- [chrome-host.ts](chrome-host.ts) exports `chromeHost`, backed by extension storage, script injection, runtime progress messages, and Web Locks. A `?request=<token>` is claimed once from extension session storage (local storage is the fallback); scan requests carry their source tab ID. The token is stripped while the source stays in the URL, so a reload reads the cache and keeps the same tab for a user-initiated refresh. A dashboard opened only from history has no source tab. The toolbar explains how to start a new analysis from Shopee. In the side panel (`chrome.tabs.getCurrent()` is undefined) the header shows an «Mở toàn màn hình» button that opens a tab and closes the panel.
- [mock-host.ts](mock-host.ts) exports `mockHost`, lazily loading demo order data without Chrome APIs.
- [useOrderData.ts](useOrderData.ts): `useOrderData(host)` returns `OrderDataState`, `refresh` and `stop`. State includes phase, retained data, scan progress, stall status, background-refresh status, notices, and errors.
- [context.ts](context.ts) exports `DashboardContext`, `DashboardContextValue`, and `useDashboard()`: full `data`, filtered `orders`, resolved `range`, `selection`, `resetRange`, `now`, and `refresh`.
- [tabs.tsx](tabs.tsx) exports `TabId`, `TabDef`, and `TABS`. Tab order is overview, analysis, orders; each has one `component`.
- [RangePicker.tsx](RangePicker.tsx): `RangePicker({ value, onChange, years, now })` emits range selections. [AccountChip.tsx](AccountChip.tsx) presents a `UserProfile`; [OverviewSkeleton.tsx](OverviewSkeleton.tsx) covers cache reads. [ScanStatus.tsx](ScanStatus.tsx) shows the count of orders read, elapsed time and an indeterminate progress bar during collection.
- [format.ts](format.ts) exports `money` and `shortMoney`; [updated.ts](updated.ts) exports `formatUpdated(timestamp, now)` for localized elapsed-time text.

### Child boundaries

| Contract | Responsibility |
| --- | --- |
| [components](components/README.md) | Shared range-empty and rescan notices delegating actions to context. |
| [tabs](tabs/README.md) | Overview, analysis, and order screens and their child views. |

## Invariants

- `useDashboard()` throws outside its provider. Full history and globally filtered orders remain separate; tabs do not independently resolve the global range.
- Host and domain modules own acquisition/persistence and calculations respectively. Dashboard views do not add Shopee request types.
- Loader permits one scan at a time per hook. Initial scans and refreshes both preserve orders for the same account. During refresh the dashboard keeps existing content on screen. Background failures become notices rather than replacing ready content with an error screen. A failed non-background scan falls back to `host.loadCached()` and shows any saved orders with an error notice; otherwise it shows the error screen.
- After 30 seconds without a progress update, the scan shows a warning. The next update restarts the timer. Stopping aborts that scan and leaves saved orders intact. Once the storage write begins the stop control disappears. Opening the panel in a tab is disabled during the scan. Cache-first loading is bypassed only after a one-time scan launch request is successfully claimed.
- Chrome host serializes per-tab script handoff and cache writes with Web Locks. Progress requires matching source, tab, scan token, nonnegative safe-integer count, and current scan state.
- Per-order versions protect newer results. A different account needs confirmation before replacing history. If identity is uncertain, the user chooses whether to merge, replace, or cancel. Prompts are bound to the saved revision and never hold the write lock. On replacement, other dashboards stop collection and hide their previous account until the user reopens the saved data.
- Global range defaults to all time. Clock refreshes each minute and on focus/visibility events. Tab navigation supports arrow keys, Home, and End.

## Side Effects

- Entry point initializes locale, imports global styles, and mounts React into `#root`.
- Chrome host reads/writes extension storage, registers scoped runtime listeners, injects `bridge.js` and `content.js` into the dashboard's pinned Shopee source tab, and passes a scan token into MAIN world. A missing or non-Shopee source leaves saved data readable and makes refresh ask the buyer to reconnect from the popup. Scan implementation uses the existing order-list read.
- Loader creates stall timers; dashboard creates clock interval and focus/visibility listeners with cleanup. The share dialog loads an avatar only on request. Its account selection resets on close. Quick saves omit the account.
- Descendant actions can initiate scans, downloads, print dialogs, and budget-setting persistence; those boundaries are documented in child contracts.

## Verification

From repository root, run `npm test`; full gate: `npm ci && npm run verify`. No commands were executed while generating this contract.
