// This script runs in MAIN world (page context)
// Returns the fetched data directly

// Everything lives inside the IIFE: executeScript injects this file into the tab's shared
// global, and a top-level const/let redeclared on a second injection fails silently.
(async function () {
const scanId = typeof window.__shopeestatxScanId === 'string' ? window.__shopeestatxScanId : '';
const signal = window.__shopeestatxController?.signal;
// Copied to dist unchanged, so these repeat src/config.ts.
const SHOPEE_DOMAIN = 'shopee.vn';
const MESSAGE_SOURCE = 'shopee-stats';

function parseApiJson(raw) {
  return JSON.parse(raw, (key, value, context) => {
    if (typeof value !== 'number') return value;
    const largeAccountId = (key === 'id' || key === 'uid') && !Number.isSafeInteger(value);
    if (key !== 'order_id' && key !== 'shop_id' && !largeAccountId) return value;
    if (context?.source) return context.source;
    if (!Number.isSafeInteger(value)) throw new Error('Cannot read an exact Shopee ID');
    return String(value);
  });
}

// Get user profile from localStorage
function getUserProfile() {
  try {
    // Try mini-session first (contains full user object with avatar)
    const miniSession = localStorage.getItem('mini-session');
    if (miniSession) {
      const parsed = parseApiJson(miniSession);
      if (parsed?.user) {
        return {
          userId: parsed.user.id,
          uid: parsed.user.uid,
          username: parsed.user.username || '',
          name: parsed.user.name,
          avatar: parsed.user.avatar || '',
          shopId: parsed.user.shop_id
        };
      }
    }
  } catch (e) {
    console.error('Failed to get mini-session profile:', e);
  }

  try {

    // Fallback: try @shopee/account-basic-info
    const accountInfo = localStorage.getItem('@shopee/account-basic-info');
    if (accountInfo) {
      const parsed = JSON.parse(accountInfo);
      return {
        username: parsed?.username || '',
        avatar: parsed?.portrait ? `https://cf.shopee.vn/file/${parsed.portrait}` : ''
      };
    }
  } catch (e) {
    console.error('Failed to get user profile:', e);
  }
  return null;
}

const startingUser = getUserProfile();

// A missing profile at launch must not mask a switch observed on later pages.
// Keep the starting profile for display, and compare only shared identifiers.
const observed = new Map();
function checkProfile(profile) {
  if (!profile) return;
  const fields = profile.userId != null || profile.uid != null ? ['userId', 'uid'] : ['username'];
  let compared = false;
  for (const key of fields) {
    const value = String(profile[key] ?? '');
    if (!value) continue;
    if (!compared && observed.has(key)) {
      if (observed.get(key) !== value) {
        throw new Error('Shopee account changed during collection. Please start a new scan.');
      }
      compared = true;
    }
    observed.set(key, value);
  }
}
checkProfile(startingUser);

function assertSameAccount() {
  signal?.throwIfAborted();
  checkProfile(getUserProfile());
}

  function sendProgress(count) {
    window.postMessage({
      source: MESSAGE_SOURCE,
      type: 'progress',
      count: count,
      scanId: scanId
    }, '*');
  }

  function _VietNamCurrency(number) {
    return new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(number);
  }

  async function getOrders(offset, limit) {
    assertSameAccount();
    const url = "https://" + SHOPEE_DOMAIN + "/api/v4/order/get_all_order_and_checkout_list?limit=" + limit + "&offset=" + offset;
    const response = await fetch(url, { signal });
    assertSameAccount();
    if (!response.ok) {
      throw new Error(`Failed to fetch orders (HTTP ${response.status})`);
    }
    const json = parseApiJson(await response.text());
    assertSameAccount();
    if (json?.error) {
      throw new Error(json.error_msg || `Shopee API error: ${json.error}`);
    }

    const envelope = json?.new_data;
    const hasCursor = envelope != null && Object.prototype.hasOwnProperty.call(envelope, 'next_offset');
    const nextOffset = hasCursor ? envelope.next_offset : offset + limit;
    if (hasCursor && (!Number.isSafeInteger(nextOffset) || (nextOffset !== -1 && nextOffset <= offset))) {
      throw new Error('Invalid or nonadvancing pagination cursor from Shopee');
    }
    const orders = envelope?.order_or_checkout_data ?? json?.data?.order_data?.details_list;
    if (orders === undefined && nextOffset === -1) {
      return { orders: [], nextOffset, hasCursor };
    }
    if (!Array.isArray(orders)) {
      throw new Error('Invalid order response from Shopee');
    }
    return { orders, nextOffset, hasCursor };
  }

  // Map status label string to status code and Vietnamese text
  // Actual labels from Shopee API: label_cancelled, label_to_ship, label_to_receive, 
  // label_return_refund_requested, label_completed
  function parseStatusLabel(statusLabel) {
    const label = (statusLabel || '').toLowerCase();

    // label_completed → Hoàn thành (must check before 'to_receive' since 'completed' contains no 'receive')
    if (label.includes('completed')) {
      return { code: 3, text: 'Hoàn thành' };
    }
    // label_cancelled → Đã hủy
    if (label.includes('cancelled') || label.includes('cancel')) {
      return { code: 4, text: 'Đã hủy' };
    }
    // label_to_ship → Chờ vận chuyển (seller preparing)
    if (label.includes('to_ship') || label.includes('preparing') || label.includes('process')) {
      return { code: 7, text: 'Chờ vận chuyển' };
    }
    // label_to_receive → Đang giao (in transit, waiting for customer to receive)
    if (label.includes('to_receive') || label.includes('shipping') || label.includes('transit') || label.includes('delivery')) {
      return { code: 8, text: 'Đang giao' };
    }
    // Chờ thanh toán
    if (label.includes('pay') || label.includes('unpaid')) {
      return { code: 9, text: 'Chờ thanh toán' };
    }
    // label_return_refund_requested → Trả hàng/Hoàn tiền
    if (label.includes('return') || label.includes('refund')) {
      return { code: 12, text: 'Trả hàng' };
    }

    return { code: 0, text: 'Không rõ' };
  }

  const limit = 20;
  let offset = 0;
  const ordersById = new Map();

  try {
    while (true) {
      const { orders: data, nextOffset, hasCursor } = await getOrders(offset, limit);

      if (data.length === 0 && !hasCursor) {
        // Legacy responses carry no cursor, so this empty page ends the scan: report its count.
        sendProgress(ordersById.size);
        break;
      }

      for (const item of data) {
        // NEW API: order data is wrapped in order_list_detail
        // OLD API: order data is directly on item
        const orderDetail = item.order_list_detail || item;
        const infoCard = orderDetail.info_card || item.info_card;

        if (!infoCard) continue; // Skip if no info_card

        // Parse status
        let statusCode;
        let statusText;

        // NEW API: status is a label string
        if (orderDetail.status?.list_view_status_label?.text) {
          const parsed = parseStatusLabel(orderDetail.status.list_view_status_label.text);
          statusCode = parsed.code;
          statusText = parsed.text;
        }
        // OLD API: status is a number (list_type)
        else if (item.list_type !== undefined) {
          statusCode = item.list_type;
          switch (statusCode) {
            case 3: statusText = "Hoàn thành"; break;
            case 4: statusText = "Đã hủy"; break;
            case 7: statusText = "Chờ vận chuyển"; break;
            case 8: statusText = "Đang giao"; break;
            case 9: statusText = "Chờ thanh toán"; break;
            case 12: statusText = "Trả hàng"; break;
            default: statusText = "Không rõ";
          }
        } else {
          statusCode = 0;
          statusText = "Không rõ";
        }

        const orderCard = infoCard.order_list_cards?.[0];
        if (!orderCard) continue; // Skip if no order card

        const productCount = infoCard.product_count || 0;

        const rawTotal = infoCard.subtotal ?? infoCard.final_total;
        const originalAmount = rawTotal == null ? undefined : rawTotal / 100000;
        const cancelledOrReturned = statusCode === 4 || statusCode === 12;
        const refundAmount = cancelledOrReturned ? originalAmount : 0;
        const subTotal = cancelledOrReturned ? 0 : (originalAmount ?? 0);
        const shopInfo = orderCard.shop_info || {};
        const shopName = (shopInfo.username || '') + " - " + (shopInfo.shop_name || 'Unknown');

        // Include every parcel in split shipments, or the legacy product list.
        const parcels = orderCard.parcel_cards?.length ? orderCard.parcel_cards : [orderCard];
        const products = parcels.flatMap(parcel => parcel.product_info?.item_groups ?? []);
        const items = products.flatMap(group => group.items ?? []);
        const completePrices = parcels.every(parcel => parcel.product_info?.item_groups?.length)
          && products.every(group => group.items?.length)
          && items.every(item => item.amount != null && item.item_price != null);

        const shipping = orderDetail.shipping || item.shipping;

        // Get order date from shipping.tracking_info.ctime (delivery/received time)
        let orderTime = 0;

        // Skip timestamp for cancelled orders (no delivery/received time)
        if (statusCode !== 4) {
          // Use shipping.tracking_info.ctime if available and non-zero
          if (shipping?.tracking_info?.ctime && shipping.tracking_info.ctime > 0) {
            orderTime = shipping.tracking_info.ctime;
          }
        }

        const deliveryDate = orderTime ? new Date(orderTime * 1000) : null;

        const productSummary = products.map(group => (group.items ?? []).map(item => {
          const price = item.item_price == null ? '—' : _VietNamCurrency(item.item_price / 100000);
          return `${item.name || 'N/A'} (SL: ${item.amount ?? '—'}, Giá: ${price})`;
        }).join(', ')).join('; ');

        // Partial parcels are useful in the summary, but cannot establish a full order total.
        const itemsTotal = completePrices && originalAmount !== undefined
          ? items.reduce((sum, item) => sum + (item.item_price / 100000) * item.amount, 0)
          : undefined;
        const lineItems = completePrices && items.every(item => item.name)
          ? items.map(item => ({ name: item.name, quantity: item.amount, unitPrice: item.item_price / 100000 }))
          : undefined;

        const name = products[0]?.items?.[0]?.name || 'Không có tên';

        const orderId = String(infoCard.order_id);
        ordersById.set(orderId, {
          orderId: orderId,
          exactOrderId: true,
          name: name,
          productCount: productCount,
          subTotal: subTotal,
          ...(refundAmount !== undefined ? { refundAmount } : {}),
          ...(itemsTotal !== undefined ? { itemsTotal } : {}),
          ...(lineItems ? { items: lineItems } : {}),
          status: statusText,
          statusCode: statusCode,
          shopName: shopName,
          ...(shopInfo.shop_id != null ? { shopId: String(shopInfo.shop_id) } : {}),
          productSummary: productSummary,
          deliveryDate: deliveryDate ? deliveryDate.toISOString() : null,
          orderMonth: deliveryDate ? deliveryDate.getMonth() + 1 : null,
          orderYear: deliveryDate ? deliveryDate.getFullYear() : null
        });
      }
      sendProgress(ordersById.size);

      if (nextOffset === -1) break;
      offset = nextOffset;
    }
    const allOrders = [...ordersById.values()];
    const count = allOrders.reduce((total, order) => total + order.productCount, 0);
    const sum = allOrders.reduce((total, order) => total + order.subTotal, 0);

    assertSameAccount();
    return {
      success: true,
      data: {
        user: startingUser,
        orders: allOrders,
        totalCount: count,
        totalAmount: sum,
        fetchedAt: new Date().toISOString()
      }
    };

  } catch (error) {
    console.error('ShopeeStatX Error:', error);
    return {
      success: false,
      error: error.message
    };
  }
})();
