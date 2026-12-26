// Merge a fresh Shopee scan into the cached orders (pure)
import type { Order, OrderData } from '../types/index.js';
import { deliveryDateOf, deliveryTimeOf } from './delivery-date.js';
import { isExcludedOrder } from './order-status.js';
import { shopUsername } from './shop.js';

/** Keep `deliveryDate` either a real timestamp or null; junk stored by an older cache becomes unknown. */
function withUsableDeliveryDate(order: Order): Order {
  if (deliveryDateOf(order)) return order;
  return order.deliveryDate == null && order.orderMonth == null && order.orderYear == null
    ? order
    : { ...order, deliveryDate: null, orderMonth: null, orderYear: null };
}

// Only reconstruct the old rounding for comparison. Never use it to replace a stored ID.
export function mayHaveRoundedId(order: Order): boolean {
  if (order.exactOrderId) return false;
  const id = Number(order.orderId);
  return Number.isFinite(id) && id > Number.MAX_SAFE_INTEGER && String(id) === order.orderId;
}

function samePurchaseDetails(a: Order, b: Order): boolean {
  const time = deliveryTimeOf(a);
  if (time === null || time !== deliveryTimeOf(b)) return false;
  if ((a.refundAmount || a.subTotal) !== (b.refundAmount || b.subTotal)) return false;
  if (a.shopId && b.shopId) return a.shopId === b.shopId;
  const username = shopUsername(a.shopName);
  return !!username && username === shopUsername(b.shopName);
}

function reconcile(cached: OrderData | null, fresh: OrderData, current: Map<string, Order>, previous: Map<string, Order>) {
  const pending = new Map<string, Order>();
  for (const order of [...(cached?.pendingReview ?? []), ...(fresh.pendingReview ?? [])]) {
    if (!current.has(order.orderId)) pending.set(order.orderId, order);
  }
  for (const order of current.values()) {
    if (!order.exactOrderId || !/^[1-9]\d{15,}$/.test(order.orderId)) continue;
    const rounded = String(Number(order.orderId));
    const old = previous.get(rounded);
    if (!old || current.has(rounded) || !mayHaveRoundedId(old)) continue;
    if (samePurchaseDetails(old, order)) pending.set(rounded, old);
  }
  return [...pending.values()];
}

/**
 * Fresh rows win on exact ID matches. Keep unmatched rows in history, separating likely
 * rounding collisions into pendingReview. `added` counts previously unseen IDs.
 */
export function mergeOrderData(
  cached: OrderData | null,
  fresh: OrderData,
  now: Date,
): { data: OrderData; added: number } {
  const byId = (order: Order) => withUsableDeliveryDate({ ...order, orderId: String(order.orderId) });
  const cachedById = new Map(cached?.orders.map(o => [String(o.orderId), byId(o)]));
  const freshById = new Map(fresh.orders.map(o => [String(o.orderId), byId(o)]));
  const pendingReview = reconcile(cached, fresh, freshById, cachedById);
  const withheld = new Set(pendingReview.map(o => o.orderId));
  const retained = [...cachedById.values()].filter(o => !freshById.has(o.orderId) && !withheld.has(o.orderId));
  const all = [...freshById.values(), ...retained];
  // Older caches have no seller ID; borrow it from an order of the same username so one shop stays one group.
  const idByUsername = new Map(all.filter(o => o.shopId && shopUsername(o.shopName)).map(o => [shopUsername(o.shopName), o.shopId]));
  const orders = all.map(o => {
    const shopId = o.shopId ? undefined : idByUsername.get(shopUsername(o.shopName));
    return shopId ? { ...o, shopId } : o;
  });
  const totalAmount = orders.filter(o => !isExcludedOrder(o)).reduce((s, o) => s + o.subTotal, 0);

  return {
    added: [...freshById.keys()].filter(id => !cachedById.has(id)).length,
    data: {
      ...fresh,
      user: fresh.user ?? cached?.user,
      orders,
      pendingReview,
      totalCount: orders.reduce((s, o) => s + o.productCount, 0),
      totalAmount,
      cachedAt: now.toISOString(),
    },
  };
}
