// What the dashboard needs from its host (Chrome extension page, or the mock page outside Chrome).
// Keeps the component testable without a chrome.* mock.
import type { OrderData } from '../types/index.js';

export type AccountChoice = 'cancel' | 'merge' | 'replace';
export interface AccountQuestion {
  reason: 'unknown' | 'different';
  saved?: string;
  scanned?: string;
}
export type DecideAccount = (question: AccountQuestion) => Promise<AccountChoice>;
export class CancelledScan extends Error {}

export interface DashboardHost {
  /** Legacy synchronous launch flag for injected hosts and component tests. */
  readonly scanOnOpen: boolean;
  readonly hasSource?: boolean;
  /** Legacy synchronous share flag for injected hosts and component tests. */
  readonly shareOnOpen?: boolean;
  /** Asynchronous one-time popup request, claimed from an extension-only channel. */
  readonly launch?: Promise<'scan' | 'share' | 'failed' | null>;
  /** Orders cached by the last scan, or null when there are none. */
  loadCached(): Promise<OrderData | null>;
  /**
   * Scan Shopee (the existing order-list read, no new request) and persist.
   * All scans preserve orders for the same account. Uncertain identity requires a decision.
   * `onProgress` reports how many orders have been fetched so far.
   */
  refresh(onProgress: (count: number) => void, decide?: DecideAccount, signal?: AbortSignal, onSaving?: () => void): Promise<{ data: OrderData; added: number }>;
  /** An accepted replacement in a different extension page invalidates this dashboard. */
  onAccountReplaced?(listener: () => void): () => void;
  openSaved?(): void;
  /** True when the page sits in Chrome's side panel rather than a tab. */
  inSidePanel?(): Promise<boolean>;
  /** Open the dashboard in a full tab and close the side panel. */
  openInTab?(): Promise<void> | void;
}
