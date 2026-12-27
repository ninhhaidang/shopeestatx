# Popup launcher

## Overview

[Popup.tsx](./Popup.tsx) renders the extension launcher: saved account label and order summary, analysis action (or Open Shopee with a warning), open-the-saved-dashboard action, external links, help/privacy actions, and shared theme toggle. Chrome behavior stays behind a host interface.

## Interface

- `Popup({ host })` consumes `PopupHost` from [host.ts](./host.ts).
- `PopupHost` exposes `getCache()`, `isOnShopee()`, `startAnalysis()`, `openDashboard()`, `openLogin()`, `openHelp()`, and `openPrivacy()`; `PopupUser` contains name and optional avatar; `PopupCache` holds the optional saved profile, the dashboard's order count (excluded statuses left out) and the cache time.
- [chrome-host.ts](./chrome-host.ts) exports `chromeHost`, backed by Chrome tabs, runtime URLs, and extension storage.
- [main.tsx](./main.tsx) initializes Vietnamese locale and mounts the popup under React `StrictMode` and shared `ThemeProvider`. [popup.html](./popup.html) is the HTML entry.
- Shared rendering dependencies live in `src/ui`; domain and storage-key configuration lives in `src/config.ts`.

## Invariants

- Analysis remains disabled until the cache read succeeds and `isOnShopee()` resolves `true`. Only an explicit `false` shows the warning and swaps the start button for Open Shopee, avoiding an initial warning flash.
- Active-tab detection accepts only HTTPS on exactly the configured hostname; malformed/missing URLs return false. Starting analysis rechecks the active tab and binds the one-time request to its ID.
- Async user/tab results are ignored after component cleanup.
- A single cache read supplies both the saved account and the order count. Storage errors offer a retry. A successful read with no saved history shows the first-run notice.
- The component delegates browser actions to its host rather than accessing `chrome.*` directly. The host assumes Chrome returns an active tab when starting analysis.

## Side Effects

Chrome host reads cached stats and queries active tabs. Starting analysis writes a one-time request containing the active Shopee tab ID to `chrome.storage.session` (with `chrome.storage.local` fallback), opens the dashboard in Chrome's side panel (a new tab if Chrome refuses the panel), then closes the popup. Opening the saved dashboard does not create a scan request; the share action creates a separate one-time request. Failed launches remove their request and the popup reports how to retry. Login opens configured Shopee login and closes the popup; help/privacy open extension pages. External anchors open new tabs with `noopener noreferrer`; avatar rendering may load its image URL. Shared locale/theme initialization affects DOM and theme behavior.

## Verification

Run from repository root: `npm test`. Full gate: `npm ci && npm run verify`. These commands were not run during documentation generation.
