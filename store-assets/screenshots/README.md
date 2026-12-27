# Product screenshots

Five 1280 × 800 RGB PNGs captured on 26–27 December 2026 from the local ShopeeStatX 3.6.2 build in Chrome for Testing 161. All names, identifiers, orders and amounts are fictional. The Vietnamese and English READMEs use these images. The public landing page uses the first three.

| File | Captured state |
| --- | --- |
| 01-summary-cards.png | Tổng quan with 97 eligible orders, 26.400.000 ₫ net spend, the year card, chart and top shops |
| 02-charts.png | Phân tích with budget, forecast, insights, daily heatmap and shopping habits |
| 03-order-details.png | Đơn hàng with a completed order expanded to show items and estimated savings |
| 04-share-image.png | Tạo ảnh khoe with the 16 templates, Siêu sale square preview, estimated Vàng tier and account set to Ẩn |
| 05-popup.png | 380 px popup centred on a neutral background with a demo caption |

## Recapture

1. Build the extension and load it in an isolated Chrome profile. Block external requests and use only synthetic orders. Never capture a logged-in account.
2. Use Light mode and a 1280 × 800 output at device scale factor 1. Fix the clock at 20:30 on 26 December 2026 in Vietnam. Set the cache time five minutes earlier. Use normal zoom except in the share dialog, where 90% browser zoom keeps the store QR code readable.
3. This set uses 108 synthetic orders from January 2025 through December 2026, including six cancelled and five returned orders. Use demo_user and a monthly budget of 2.600.000 ₫ with an 80% threshold. Keep item totals consistent with quantities, unit prices and estimated savings.
4. Wait for the fonts, data and chart layout. Open a real order and the share dialog via the toolbar. Only the popup uses a simulated active-tab lookup. Show the actual popup in a 380 px frame with the caption “Dữ liệu minh họa · Không phải tài khoản Shopee thật”.
5. Check dimensions, readability and references. Keep the fixture, capture tooling and framing out of the upload package.
