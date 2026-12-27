# ShopeeStatX User Guide

The dashboard has three screens in the top navigation: **Overview** (Tổng quan), **Analysis** (Phân tích) and **Orders** (Đơn hàng). On narrow widths the navigation sits just below the logo and the orders table becomes a card list. Pick **Light** (default) or **Dark** at the top.

## Getting started

1. Log in to [shopee.vn](https://shopee.vn); other Shopee domains are not currently configured for order retrieval.
2. Click the ShopeeStatX icon in the Chrome toolbar, then **Start analysis**.
3. The dashboard opens in the side panel or in a fallback tab and shows how many orders have been loaded. Data is cached locally in your browser.

Keep the Shopee tab and the dashboard open during the scan. You can see the number of orders loaded and the elapsed time. After 30 seconds without an update, you can keep waiting or choose **Dừng quét** (Stop) and **Quét lại từ đầu** (Restart). Stopping preserves saved history. You can open the dashboard in a full tab when the scan finishes.

When viewing saved history, click **Cách cập nhật** for instructions on reconnecting to Shopee.

## Date range

The **Time range** picker at the top applies to all three screens: quick choices (All, last 7 days, this month, last month, last 3 months, this year), a chosen year or month, or a custom **From / To** date. If a range has no orders, use **View all**.

## Overview

- **Net spend**: total of valid orders, with the change against last month and last year.
- Four tiles: orders, average per order, original value of cancelled/returned orders, estimated savings.
- **Spend per month** chart with an average-month line; click a bar to view that month, or switch to the data table.
- **Top shops**: click a shop to open its orders.
- The share button creates a PNG with aggregate figures (no shop names, order IDs or product names); your account is hidden every time the dialog opens. You can add your name or avatar for that session. Quick saves from the year card always hide your account. The toolbar uses your filtered date range when eligible orders are available. The year card and popup prefer the latest eligible year.
- The year card and image period picker only offer periods with at least one eligible spend order. When the selected range includes an undated order, it can still make an all-time image but does not create a year label.
- Share images include only complete, non-zero optional figures from their own period. A missing figure is skipped and the next available one fills its place; missing fields outside the image's period do not affect it.
- The estimated Shopee Rewards tier counts eligible delivered orders separately for January–June and July–December. Each tier requires both thresholds: Bạc (3 orders and 1,000,000 ₫), Vàng (20 and 5,000,000 ₫), or Kim Cương (75 and 15,000,000 ₫). The tier earned in one period sets the starting tier in the next; a tier only held from an earlier period does not carry forward again. Images show the highest tier held in their date range, so this estimate may differ from Shopee's actual tier.
- Copy feedback applies to the image selected when you pressed **Copy image**. Changing the period, artwork, size, account display or source data clears pending feedback; copy again to put the current image on the clipboard. Hiding your account does not remove an earlier image from the clipboard.

Cancelled, returned and unpaid orders are not counted as spending. The cancelled/returned figure is the original order value Shopee supplied, not a verified refund transaction. Estimated savings adds each eligible order's positive difference between item total and amount paid; Shopee does not expose vouchers or free shipping separately (see [docs/shopee-order-api.md](../shopee-order-api.md)).

When a field is missing from older orders, the dashboard shows how many related orders have usable data beside that figure. It shows "—" when related orders exist but none has usable values; a known zero stays numeric. Other figures and product rankings still use the data available to them. The re-scan prompt can remain while some older fields are unavailable.

## Orders

- Search by order ID, product or shop (results update as you type).
- Filter by status (chips with counts) and shop; sort by delivery date, status or total. Orders are grouped by month with a total at the foot; paginate; open an order for its products and estimated savings.
- The **Export** menu offers Excel (.xlsx), CSV or Print / PDF. Exports follow the active range and filters.

## Analysis

- Daily order **heatmap** (up to the latest 12 months of the selected range).
- **Buying habits**: busiest weekday and hour, longest monthly streak, most-bought and priciest products, and a **repeat shops** table; click a shop or product to open its orders.
- Automatic **insights**.
- **Prediction and budget**: this month against an average month; set a monthly limit and warning threshold; the end-of-month projection warns if you may exceed it.

## Refreshing data

**Refresh** uses the original Shopee tab, even after expanding the side panel. If that tab is gone or you opened saved history, open Shopee and choose **Start analysis**. Reloading only reads saved history.

Each browser profile keeps one account’s history. Scanning the same account retains older orders. A different account requires confirmation before replacement. If identity is uncertain, merge only when both histories belong to you and the same account. Cancel to leave history intact. Other dashboards hide the previous account after a switch.

Rescan if warned about older rounded identifiers. In Overview, inspect possible duplicates under **Đơn chờ đối chiếu**. These saved rows are held separately from spending totals.

## FAQ

- **Not working?** Make sure you are logged in and opened the popup on a `https://shopee.vn` tab (not a subdomain such as the seller centre). If progress stalls, reload the Shopee page and retry.
- **Total does not match?** Cancelled, returned and unpaid orders are excluded; amounts include discounts and vouchers.
- **Where is my data?** Order history is stored in your Chrome profile. Copies you export, print or share remain under your control.

## Support

Open an issue on [GitHub](https://github.com/ninhhaidang/shopeestatx/issues).
