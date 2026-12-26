// Shared TypeScript types for ShopeeStatX

export type StatusCode = 0 | 3 | 4 | 7 | 8 | 9 | 12;
export type SortDirection = 'asc' | 'desc';

export interface UserProfile {
  userId?: number | string;
  uid?: string | number;
  username: string;
  name?: string;
  avatar: string;
  shopId?: number;
}

interface OrderItem {
  name: string;
  quantity: number;
  unitPrice: number;
}

export interface Order {
  orderId: string;
  /** The order ID came from the collector's exact raw Shopee response. Absent on legacy cached rows. */
  exactOrderId?: true;
  name: string;
  productCount: number;
  subTotal: number;
  status: string;
  statusCode: StatusCode;
  shopName: string;
  /** Stable seller ID from the order response; absent in older caches. */
  shopId?: string;
  productSummary: string;
  deliveryDate: string | null;
  orderMonth: number | null;
  orderYear: number | null;
  /** Original amount of an excluded order (cancelled/returned); 0 otherwise. Absent if unknown or missing in the cache. */
  refundAmount?: number;
  /** Sum of item price × quantity before order-level discounts. Absent when the source or cache is incomplete. */
  itemsTotal?: number;
  items?: OrderItem[];
}

export interface OrderData {
  user?: UserProfile | null;
  orders: Order[];
  /** Unconfirmed legacy duplicates, retained separately from every aggregate. */
  pendingReview?: Order[];
  totalCount: number;
  totalAmount: number;
  fetchedAt: string;
  cachedAt?: string;
}

export interface DateRange {
  start: Date | null;
  end: Date | null;
}
