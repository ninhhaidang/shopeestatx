# Dashboard analytics and exports

## Overview

This directory transforms normalized cached orders into dashboard figures, date ranges, search results, budget progress, and downloadable reports. Most modules are pure calculations; storage, browser downloads, canvas drawing, and demo-data generation are explicit exceptions. It neither fetches Shopee orders nor renders React screens.

Inputs use `Order`, `OrderData`, `DateRange`, and related types from `src/types/index.ts`. Translation and currency formatting come from `src/i18n`; budget storage keys come from `src/config.ts`. Callers choose which orders to pass: these modules do not apply one implicit global filter to every calculation.

## Interface

| File | Public contract |
| --- | --- |
| [order-status.ts](order-status.ts) | `isExcludedOrder(order)` identifies cancelled (`4`), returned (`12`) and unpaid (`9`) orders. `ORDER_STATUSES` maps supported status codes to translation keys. |
| [delivery-date.ts](delivery-date.ts) | `deliveryTimeOf(order)` returns the delivery timestamp or null when absent, unparseable, or non-positive (the source's `0` no-time sentinel serialises to 1970-01-01). `deliveryDateOf(order)` returns that date, and `formatDeliveryDate(order, undatedLabel)` its local label. Every reader of `deliveryDate` shares this rule. |
| [month.ts](month.ts) | `OrderMonth`, `localDateKey(date)`, and `monthOf(order)` establish local delivery-calendar dates. `monthSpend(orders, month, year)` and `yearSpend(orders, year)` total included orders; `orderYears(orders)` lists dated years newest first. Months are 1–12. |
| [range.ts](range.ts) | `RangePreset`, `RangeSelection`, and `RANGE_PRESETS` describe user selections. `resolveRange(selection, now)` returns inclusive bounds with null open ends. `filterByRange(orders, range)` filters delivery dates; `rangeEnd(range, now)` caps the anchor at now. |
| [stats.ts](stats.ts) | `computeStats(orders): Stats` returns spend, original values for cancelled/returned orders, estimated savings, date-based measures, product rankings, and per-measure coverage counts. `needsRescan(orders)` detects missing `refundAmount`, `itemsTotal`, or `items` fields. |
| [overview.ts](overview.ts) | `computeOverview(orders): Overview` combines `Stats` with included order count, average order value, chronological monthly totals, and five top-spend shops. `monthChange(orders, anchor): MonthChange` and `yearChange(orders, anchor): PeriodChange` compare adjacent calendar periods. |
| [shop.ts](shop.ts) | `shopDisplayName(shopName)` strips the historical username prefix for display. `shopIdentity(order)` groups by seller ID, falling back to the historical username; `shopUsername(shopName)` returns that username prefix. |
| [shop-loyalty.ts](shop-loyalty.ts) | `analyzeShopLoyalty(allOrders): ShopLoyalty[]` returns up to ten shops with at least three included orders, sorted by order count, with spend, date span, average value, and a dated-orders-per-month repeat rate (`number | null`). |
| [heatmap.ts](heatmap.ts) | `heatmapWindow(range, now)` chooses a rolling twelve-month calendar window ending at the range anchor. `buildHeatmapGrid(orders, start, end): HeatmapGrid` returns Sunday-first weekly cells, month labels, nonempty days, and total order count. |
| [insights.ts](insights.ts) | `generateInsights(allOrders, now?)` returns up to five Vietnamese insight strings about calendar-month spend, shops, monthly frequency, peak day, and excluded-order value. |
| [predictions.ts](predictions.ts) | `predictMonthEnd(allOrders, now?)` extrapolates current-calendar-month spend using elapsed days and month length; returns zero before day three or when current spend is zero. |
| [budget.ts](budget.ts) | `BudgetConfig`, `loadBudgetConfig()`, and `saveBudgetConfig(config)` persist monthly settings. `currentMonthSpend(orders, now)` delegates calendar-month spend. `budgetProgress(spent, config, prediction?): BudgetProgress` calculates ratio, rounded percent, color band, alert, and predicted excess. |
| [order-query.ts](order-query.ts) | `sortOrders(orders, field, direction)` returns a sorted copy for delivery date, subtotal, or status code. `matchesStatusAndSearch(order, status, searchTerm)` combines an optional status code with a caller-lowercased search term across ID, product, seller, summary, and status. |
| [merge.ts](merge.ts) | `mergeOrderData(cached, fresh, now)` returns `{ data, added }`: merges by string order ID, keeps fresh values, retains unmatched orders and separates suspected legacy duplicates into `pendingReview` before recalculating totals. |
| [export.ts](export.ts) | `exportToExcel(filtered): Promise<void>` downloads XLSX through lazy-loaded ExcelJS. `exportToCSV(filtered)` downloads UTF-8 BOM CSV. |
| [share-image.ts](share-image.ts) | `shareDataOf(orders, tier, year?)` builds the image's period-scoped stats and coverage. `drawShareImage(canvas, data, template?, ratio?)` paints the selected image; download and clipboard encode this full-size preview canvas directly. |
| [mock-data.ts](mock-data.ts) | `mockData: OrderData` supplies forty generated preview/development orders and a demo user outside the extension context. |

## Invariants

- Spend calculations exclude only status codes `4`, `12` and `9`; they do not require completed status `3`. `refundAmount` totals use only cancelled/returned orders and are available source values, not verified refund transactions. Estimated savings sum positive `itemsTotal - subTotal` differences where that source field exists. Coverage counts use each measure's relevant orders, so a missing field cannot hide another measure.
- Calendar grouping uses the local delivery date, not legacy `orderMonth`/`orderYear` fields. `monthOf` rejects absent or unusable dates. Undated included orders still count in overall spend and order totals, but not date-based buckets or the dated-spend daily rate.
- Resolved date bounds are inclusive. A fully open range returns the original order array; bounded ranges drop orders without a usable delivery date. `resolveRange` swaps a custom range whose `from` is after `to`. `filterByRange` does not validate its bounds, so callers must supply valid ones.
- Statistics use included orders' valid delivery dates for peak weekday/hour and consecutive-month streak. Weekday ties prefer Monday through Sunday; hour ties prefer earlier hours. Daily rate uses the inclusive first-to-last dated calendar span. Item rankings use available `items`, group by item name, and break equal values by name.
- Period-change percentages are rounded to one decimal and are null when previous spend is not positive. Overview average order value is zero for no included orders.
- Shop identity is independent of display-name stripping. Loyalty counts all included shop orders, uses valid dates for first/last dates, and divides the dated-order count by an inclusive month span clamped to 1–12; absent dates produce empty date strings and a null repeat rate.
- Heatmap cells count included orders, not products or spend. Intensities are 0–4 using quartiles of nonempty-day counts; out-of-window cells are null. Its window follows the global range end, not its start, so callers should pass whole history rather than prefiltering to that range. Leap-day window starts are clamped before advancing one day.
- Budget defaults are disabled, VND 5,000,000 monthly limit, and 0.8 alert threshold. Loaded JSON is not schema-validated. Progress ratios are not capped at 1; `alert` depends on the threshold even when disabled, while `predictedOver` requires an enabled positive limit. Callers control whether disabled budget UI is shown.
- Merge normalizes IDs to strings and deduplicates each input by ID, and turns an unusable stored delivery date (and its derived month/year) into null. Fresh records replace cached records rather than merging individual fields, except that an order without `shopId` inherits the `shopId` of another merged order with the same shop username; fresh user data falls back to cached user data. `totalCount` sums product quantities, not order count. Merge returns data but does not persist it.
- Export functions consume caller-selected orders without excluding statuses or reapplying date/search filters. CSV escapes quotes and prefixes formula-like merchant text with an apostrophe; order IDs remain text in XLSX. Dates in tabular downloads use `vi-VN` formatting.
- Share cards include aggregate figures only: no order IDs, shop names, or product names. Incomplete and zero optional figures are skipped by metric coverage for the image's own period. The artwork is fixed rather than theme-dependent and requires a working 2D canvas context.

## Side Effects

- `loadBudgetConfig` and `saveBudgetConfig` use `chrome.storage.local` when available, otherwise `localStorage`. Chrome read errors log and reject; fallback read/parse failures return defaults. Chrome write errors log and reject; fallback writes may throw.
- XLSX and CSV exports create Blob/object URLs and trigger anchor downloads, then revoke those URLs. Excel export alerts on empty input and logs/alerts on failures; CSV can download headers for an empty array.
- Share-image drawing resizes and paints the supplied canvas. Downloading creates a canvas, converts it to a PNG data URL, and clicks a download anchor.
- Importing `mock-data.ts` generates data immediately using randomness and the current timestamp; its results are not deterministic.
- Other modules do not access storage, perform network requests, or mutate the DOM. Optional `now` defaults in insights/predictions read the current clock; formatting depends on shared i18n state.

## Verification

Run commands from the repository root, not this directory:

```sh
npm test
npm ci && npm run verify
```

`npm test` runs Vitest. The full gate runs typechecking, Knip, coverage tests, the Vite build, and the injected-script check. These commands are documented targets; they were not run while generating this contract.
