// Pure spending statistics derived from cached orders (no DOM, no network)
import type { Order } from '../types/index.js';
import { deliveryDateOf } from './delivery-date.js';
import { isCancelledOrReturned, isExcludedOrder } from './order-status.js';

export interface Stats {
  netSpend: number;
  refundTotal: number;
  excludedCount: number;
  estimatedSavings: number;
  busiestWeekday: number | null;   // 0 = Sunday … 6 = Saturday
  busiestHour: number | null;      // 0–23, from delivery time
  longestMonthStreak: number;
  dailySpendRate: number;
  topByQuantity: { name: string; quantity: number }[];
  priciest: { name: string; unitPrice: number }[];
  coverage: {
    refund: MetricCoverage;
    savings: MetricCoverage;
    products: MetricCoverage;
    dates: MetricCoverage;
  };
}

export interface MetricCoverage {
  available: number;
  total: number;
}

const LIST_LIMIT = 10;
const MS_PER_DAY = 86_400_000;

// Index of the most frequent bucket; ties go to the earlier position in `order`.
function peak(counts: number[], order: number[]): number | null {
  let best: number | null = null;
  for (const i of order) {
    if (counts[i] > 0 && (best === null || counts[i] > counts[best])) best = i;
  }
  return best;
}

function longestStreak(monthIndexes: Set<number>): number {
  let best = 0;
  for (const m of monthIndexes) {
    if (monthIndexes.has(m - 1)) continue;
    let len = 1;
    while (monthIndexes.has(m + len)) len++;
    best = Math.max(best, len);
  }
  return best;
}

export function computeStats(orders: Order[]): Stats {
  const included = orders.filter(o => !isExcludedOrder(o));
  const excluded = orders.filter(isExcludedOrder);
  const refundOrders = orders.filter(isCancelledOrReturned);

  const netSpend = included.reduce((s, o) => s + o.subTotal, 0);
  const refundTotal = refundOrders.reduce((s, o) => s + (o.refundAmount ?? 0), 0);
  const savingsOrders = included.filter((o): o is Order & { itemsTotal: number } => o.itemsTotal !== undefined);
  const estimatedSavings = savingsOrders.reduce((s, o) => s + Math.max(0, o.itemsTotal - o.subTotal), 0);

  const weekdays = new Array<number>(7).fill(0);
  const hours = new Array<number>(24).fill(0);
  const months = new Set<number>();
  let first = Infinity;
  let last = -Infinity;
  let datedSpend = 0;
  let datedOrders = 0;
  for (const o of included) {
    const d = deliveryDateOf(o);
    if (!d) continue;
    datedOrders++;
    datedSpend += o.subTotal;
    weekdays[d.getDay()]++;
    hours[d.getHours()]++;
    months.add(d.getFullYear() * 12 + d.getMonth());
    const day = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    first = Math.min(first, day);
    last = Math.max(last, day);
  }
  const spanDays = Number.isFinite(first) ? Math.round((last - first) / MS_PER_DAY) + 1 : 0;

  const quantities = new Map<string, number>();
  const maxPrice = new Map<string, number>();
  for (const o of included) {
    for (const item of o.items ?? []) {
      quantities.set(item.name, (quantities.get(item.name) ?? 0) + item.quantity);
      maxPrice.set(item.name, Math.max(maxPrice.get(item.name) ?? 0, item.unitPrice));
    }
  }

  return {
    netSpend,
    refundTotal,
    excludedCount: excluded.length,
    estimatedSavings,
    busiestWeekday: peak(weekdays, [1, 2, 3, 4, 5, 6, 0]),
    busiestHour: peak(hours, hours.map((_, i) => i)),
    longestMonthStreak: longestStreak(months),
    dailySpendRate: spanDays ? Math.round(datedSpend / spanDays) : 0,
    topByQuantity: [...quantities]
      .map(([name, quantity]) => ({ name, quantity }))
      .sort((a, b) => b.quantity - a.quantity || a.name.localeCompare(b.name))
      .slice(0, LIST_LIMIT),
    priciest: [...maxPrice]
      .map(([name, unitPrice]) => ({ name, unitPrice }))
      .sort((a, b) => b.unitPrice - a.unitPrice || a.name.localeCompare(b.name))
      .slice(0, LIST_LIMIT),
    coverage: {
      refund: { available: refundOrders.filter(o => o.refundAmount !== undefined).length, total: refundOrders.length },
      savings: { available: savingsOrders.length, total: included.length },
      products: { available: included.filter(o => o.items !== undefined).length, total: included.length },
      dates: { available: datedOrders, total: included.length },
    },
  };
}

/** Only suggest a rescan for fields used by this order’s metrics. */
export function needsRescan(orders: Order[]): boolean {
  return orders.some(o => isCancelledOrReturned(o)
    ? o.refundAmount === undefined
    : !isExcludedOrder(o) && (o.itemsTotal === undefined || o.items === undefined));
}
