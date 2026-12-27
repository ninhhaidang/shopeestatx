import { act, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Dashboard } from '../src/dashboard-app/Dashboard';
import type { DashboardHost } from '../src/dashboard-app/host';
import { mockColorScheme } from './support/match-media';
import { makeData, makeOrder } from './support/orders';
import { renderSurface } from './support/render';

// The spreadsheet library is the boundary; what was written to the sheet is asserted.
const sheet = vi.hoisted(() => ({ cells: new Map<string, unknown>() }));
vi.mock('exceljs', () => ({
  default: {
    Workbook: class {
      addWorksheet() {
        return { getCell: (row: number, col: number) => ({ set value(v: unknown) { sheet.cells.set(`${row},${col}`, v); } }) };
      }
      xlsx = { writeBuffer: () => Promise.resolve(new ArrayBuffer(0)) };
    },
  },
}));

const NOW = new Date(2026, 9, 24, 12, 0);

const ORDERS = [
  makeOrder('2026-10-02T10:00:00', {
    orderId: '1001', name: 'Tai nghe Bluetooth', subTotal: 450_000, shopName: 'a - Alpha',
    productCount: 2, productSummary: 'Tai nghe (SL: 1)', itemsTotal: 500_000,
    items: [{ name: 'Tai nghe Bluetooth', quantity: 1, unitPrice: 400_000 }, { name: 'Dây sạc', quantity: 1, unitPrice: 100_000 }],
  }),
  makeOrder('2026-09-20T10:00:00', { orderId: '1002', name: 'Ốp lưng', subTotal: 100_000, shopName: 'b - Beta' }),
  makeOrder('2026-09-05T10:00:00', { orderId: '1003', name: 'Chuột không dây', subTotal: 200_000, shopName: 'a - Alpha' }),
  makeOrder('2026-10-03T10:00:00', {
    orderId: '1004', name: 'Bàn phím cơ', subTotal: 900_000, status: 'Đã hủy', statusCode: 4,
    refundAmount: 900_000, shopName: 'c - Gamma',
  }),
  makeOrder('2025-08-10T10:00:00', { orderId: '1005', name: 'Cáp HDMI', subTotal: 550_000, shopName: 'b - Beta' }),
];
const DATA = makeData(ORDERS, { cachedAt: NOW.toISOString() });

function makeHost(data = DATA): DashboardHost {
  return { scanOnOpen: false, loadCached: vi.fn().mockResolvedValue(data), refresh: vi.fn().mockResolvedValue({ data, added: 0 }) };
}

async function openOrders(data = DATA) {
  const view = renderSurface(<Dashboard host={makeHost(data)} now={() => NOW} />);
  await screen.findByText('Chi tiêu ròng');
  await view.user.click(screen.getByRole('tab', { name: 'Đơn hàng' }));
  return view;
}

/** Order ids shown in the list, in order. */
const ids = () => screen.getAllByRole('link', { name: /^10\d\d$/ }).map(a => a.textContent);

beforeEach(() => {
  localStorage.clear();
  delete document.documentElement.dataset.theme;
  mockColorScheme('light');
});

describe('Đơn hàng: danh sách và chi tiết', () => {
  it('lists the orders of the global date range, newest delivery first, with a link to each order on Shopee', async () => {
    const { user } = await openOrders();
    expect(ids()).toEqual(['1004', '1001', '1002', '1003', '1005']);
    expect(screen.getByRole('link', { name: '1001' })).toHaveAttribute('href', expect.stringMatching(/\/user\/purchase\/order\/1001$/));

    await user.selectOptions(screen.getByRole('combobox', { name: 'Khoảng thời gian' }), 'Năm nay');
    expect(ids()).toEqual(['1004', '1001', '1002', '1003']);
  });

  it('groups the orders under month headings that count the whole month', async () => {
    const { user } = await openOrders();
    const headings = () => screen.queryAllByRole('columnheader', { name: /^Tháng/ }).map(h => h.closest('tr')!.textContent!.replace(/\s+/g, ' '));
    // October holds a cancelled 900k order: counted, but not spend.
    expect(headings()).toEqual(['Tháng 10/20262 đơn · 450.000 ₫', 'Tháng 9/20262 đơn · 300.000 ₫', 'Tháng 8/20251 đơn · 550.000 ₫']);

    await user.click(within(screen.getByRole('columnheader', { name: /Tổng tiền/ })).getByRole('button'));
    expect(headings()).toEqual([]);
  });

  it('notes the item count beside the shop only when there is more than one', async () => {
    await openOrders();
    expect(within(screen.getByRole('link', { name: '1001' }).closest('tr')!).getByText('2 sản phẩm')).toBeInTheDocument();
    expect(within(screen.getByRole('link', { name: '1002' }).closest('tr')!).queryByText(/sản phẩm/)).not.toBeInTheDocument();
  });

  it('opens an order to show what was bought, and closes it again', async () => {
    const { user } = await openOrders();
    const open = screen.getByRole('button', { name: /Xem chi tiết đơn 1001/ });
    expect(open).toHaveAttribute('aria-expanded', 'false');

    await user.click(open);
    expect(open).toHaveAttribute('aria-expanded', 'true');
    const detail = within(screen.getByRole('region', { name: 'Chi tiết đơn 1001' }));
    expect(detail.getByText('Dây sạc')).toBeInTheDocument();
    expect(detail.getByText('Tai nghe Bluetooth')).toBeInTheDocument();
    expect(detail.getByText('100.000 ₫', { selector: '.w-28' })).toBeInTheDocument(); // line total
    // Items cost 500k, the order cost 450k.
    expect(detail.getByText('Tiết kiệm ước tính').nextElementSibling).toHaveTextContent('50.000 ₫ (10%)');

    await user.click(open);
    expect(screen.queryByRole('region', { name: 'Chi tiết đơn 1001' })).not.toBeInTheDocument();
  });

  it('shows the product summary for an older cache without line items', async () => {
    const { user } = await openOrders();
    await user.click(screen.getByRole('button', { name: /Xem chi tiết đơn 1002/ }));
    expect(within(screen.getByRole('region', { name: 'Chi tiết đơn 1002' })).getByText(/Ốp lưng/)).toBeInTheDocument();
  });

  it('marks an excluded order as such and keeps it out of the spend', async () => {
    const { user } = await openOrders();
    const row = screen.getByRole('link', { name: '1004' }).closest('tr')!;
    expect(within(row).getByText('Đơn bị loại')).toBeInTheDocument();

    await user.click(within(row).getByRole('button', { name: /Xem chi tiết đơn 1004/ }));
    const detail = within(screen.getByRole('region', { name: 'Chi tiết đơn 1004' }));
    expect(detail.getByText(/Không tính vào chi tiêu \(giá trị gốc 900\.000/)).toBeInTheDocument();
  });

  it('shows an unusable delivery date as undated instead of "Invalid Date"', async () => {
    const data = makeData([makeOrder(null, { orderId: '1009', deliveryDate: 'not-a-date' })], { cachedAt: NOW.toISOString() });
    await openOrders(data);
    const row = screen.getByRole('link', { name: '1009' }).closest('tr')!;
    expect(within(row).getByText('Chưa có')).toBeInTheDocument();
    expect(screen.queryByText('Invalid Date')).not.toBeInTheDocument();
  });

  it('offers a long shop name in full in the filter', async () => {
    const shopName = 'long_seller - Cửa hàng thời trang và phụ kiện công nghệ Đông Nam Á';
    const data = makeData(
      [makeOrder('2026-10-02T10:00:00', { orderId: '1009', shopId: '9', shopName })],
      { cachedAt: NOW.toISOString() },
    );
    await openOrders(data);
    const filter = screen.getByRole('combobox', { name: 'Lọc theo shop' }) as HTMLSelectElement;
    expect([...filter.options].map(option => option.textContent)).toContain(shopName);
  });

  it('explains an empty date range and offers to see everything again', async () => {
    const { user } = await openOrders();
    await user.selectOptions(screen.getByRole('combobox', { name: 'Khoảng thời gian' }), 'Tùy chỉnh');
    await user.type(screen.getByLabelText('Từ ngày'), '2030-01-01');

    expect(screen.getByText('Không có đơn hàng trong khoảng này')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Xem tất cả' }));
    expect(ids()).toHaveLength(5);
  });
});

describe('Đơn hàng: tìm kiếm và lọc', () => {
  it('searches by order id, product and shop', async () => {
    const { user } = await openOrders();
    const search = screen.getByRole('searchbox', { name: 'Tìm kiếm đơn hàng' });

    await user.type(search, 'chuột');
    expect(ids()).toEqual(['1003']);

    await user.clear(search);
    await user.type(search, 'beta');
    expect(ids()).toEqual(['1002', '1005']);

    await user.clear(search);
    await user.type(search, '1004');
    expect(ids()).toEqual(['1004']);
  });

  it('filters by status and by shop, and the two combine', async () => {
    const { user } = await openOrders();
    const chips = within(screen.getByRole('group', { name: 'Lọc theo trạng thái' }));

    await user.click(chips.getByRole('button', { name: 'Đã hủy 1' }));
    expect(ids()).toEqual(['1004']);
    expect(chips.getByRole('button', { name: 'Đã hủy 1' })).toHaveAttribute('aria-pressed', 'true');

    await user.click(chips.getByRole('button', { name: 'Tất cả 5' }));
    await user.selectOptions(screen.getByRole('combobox', { name: 'Lọc theo shop' }), 'a - Alpha');
    expect(ids()).toEqual(['1001', '1003']);

    expect(screen.getByText('Số đơn theo trạng thái trong 2 kết quả đang lọc')).toBeVisible();
    // The chips count what the other filters leave: no cancelled order from this shop.
    await user.click(chips.getByRole('button', { name: 'Đã hủy 0' }));
    expect(screen.getByText('Không tìm thấy đơn hàng nào')).toBeInTheDocument();
  });

  it('offers a chip only for the statuses in the date range, and sums what is listed', async () => {
    const { user } = await openOrders();
    const chips = within(screen.getByRole('group', { name: 'Lọc theo trạng thái' }));
    expect(chips.getAllByRole('button').map(b => b.textContent)).toEqual(['Tất cả 5', 'Hoàn thành 4', 'Đã hủy 1']);
    const total = () => screen.getByRole('rowheader', { name: /^Tổng/ }).closest('tr')!;
    // The cancelled 900k is not spend, and the total says so.
    expect(total()).toHaveTextContent('Tổng 5 đơn(không tính đơn bị loại)1.300.000 ₫');

    await user.click(chips.getByRole('button', { name: 'Hoàn thành 4' }));
    expect(total()).toHaveTextContent(/^Tổng 4 đơn1\.300\.000 ₫$/);
  });

  it('offers only the shops inside the date range and resets the filters from the empty state', async () => {
    const { user } = await openOrders();
    await user.selectOptions(screen.getByRole('combobox', { name: 'Khoảng thời gian' }), 'Năm nay');
    const shops = within(screen.getByRole('combobox', { name: 'Lọc theo shop' })).getAllByRole('option').map(o => o.textContent);
    expect(shops).toEqual(['Tất cả shop', 'a - Alpha', 'b - Beta', 'c - Gamma']);

    await user.type(screen.getByRole('searchbox', { name: 'Tìm kiếm đơn hàng' }), 'khong-co-gi');
    await user.click(screen.getByRole('button', { name: 'Đặt lại bộ lọc' }));
    expect(ids()).toHaveLength(4);
  });

  it('states how many orders match', async () => {
    const { user } = await openOrders();
    expect(screen.getByText('Hiển thị 1–5 trong tổng số 5 đơn')).toBeInTheDocument();
    await user.type(screen.getByRole('searchbox', { name: 'Tìm kiếm đơn hàng' }), 'alpha');
    expect(screen.getByText('Hiển thị 1–2 trong tổng số 2 đơn')).toBeInTheDocument();
  });
});

describe('Đơn hàng: sắp xếp', () => {
  it('sorts by a column ascending, then descending, and says so', async () => {
    const { user } = await openOrders();
    const header = screen.getByRole('columnheader', { name: /Tổng tiền/ });
    expect(header).toHaveAttribute('aria-sort', 'none');

    await user.click(within(header).getByRole('button'));
    expect(ids()).toEqual(['1002', '1003', '1001', '1005', '1004']);
    expect(header).toHaveAttribute('aria-sort', 'ascending');

    await user.click(within(header).getByRole('button'));
    expect(ids()).toEqual(['1004', '1005', '1001', '1003', '1002']);
    expect(header).toHaveAttribute('aria-sort', 'descending');
  });

  it('sorts by delivery date', async () => {
    const { user } = await openOrders();
    await user.click(within(screen.getByRole('columnheader', { name: /Ngày giao/ })).getByRole('button'));
    expect(ids()).toEqual(['1005', '1003', '1002', '1001', '1004']);
  });

  it('sorts from a list on narrow containers, where the header row is hidden', async () => {
    const { user } = await openOrders();
    await user.selectOptions(screen.getByRole('combobox', { name: 'Sắp xếp theo' }), 'Tổng tiền ▼');
    expect(ids()).toEqual(['1004', '1005', '1001', '1003', '1002']);
  });

  it('keeps the sort when a filter changes', async () => {
    const { user } = await openOrders();
    await user.click(within(screen.getByRole('columnheader', { name: /Tổng tiền/ })).getByRole('button'));
    await user.selectOptions(screen.getByRole('combobox', { name: 'Lọc theo shop' }), 'b - Beta');
    expect(ids()).toEqual(['1002', '1005']);
  });
});

describe('Đơn hàng: phân trang', () => {
  const many = makeData(
    Array.from({ length: 45 }, (_, i) => makeOrder('2026-10-02T10:00:00', { orderId: String(1100 + i), name: `Hàng ${i}`, subTotal: 1000 * (i + 1) })),
    { cachedAt: NOW.toISOString() },
  );

  it('shows 20 orders a page and moves between pages', async () => {
    const { user } = await openOrders(many);
    expect(screen.getAllByRole('link', { name: /^11\d\d$/ })).toHaveLength(20);
    expect(screen.getByText('Hiển thị 1–20 trong tổng số 45 đơn')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Trang trước' })).toHaveAttribute('aria-disabled', 'true');

    await user.click(screen.getByRole('button', { name: 'Trang sau' }));
    expect(screen.getByText('Hiển thị 21–40 trong tổng số 45 đơn')).toBeInTheDocument();
    expect(screen.getByRole('table')).toHaveFocus();
    expect(screen.getByRole('link', { name: '1120' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Trang 3' }));
    expect(screen.getAllByRole('link', { name: /^11\d\d$/ })).toHaveLength(5);
    expect(screen.getByRole('button', { name: 'Trang 3' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('button', { name: 'Trang sau' })).toHaveAttribute('aria-disabled', 'true');
  });

  it('lets the reader pick how many orders a page shows, or all of them', async () => {
    const { user } = await openOrders(many);
    const size = screen.getByRole('combobox', { name: 'Số đơn mỗi trang' });
    expect(within(size).getAllByRole('option').map(o => o.textContent)).toEqual(['20/trang', '50/trang', '100/trang', 'Tất cả']);

    await user.click(screen.getByRole('button', { name: 'Trang 3' }));
    await user.selectOptions(size, '50/trang');
    expect(screen.getAllByRole('link', { name: /^11\d\d$/ })).toHaveLength(45);
    expect(screen.getByText('Hiển thị 1–45 trong tổng số 45 đơn')).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Phân trang' })).not.toBeInTheDocument();

    await user.selectOptions(size, '20/trang');
    expect(screen.getAllByRole('link', { name: /^11\d\d$/ })).toHaveLength(20);
    await user.selectOptions(size, 'Tất cả');
    expect(screen.getAllByRole('link', { name: /^11\d\d$/ })).toHaveLength(45);
  });

  it('goes back to the first page when the results change', async () => {
    const { user } = await openOrders(many);
    await user.click(screen.getByRole('button', { name: 'Trang 2' }));
    await user.type(screen.getByRole('searchbox', { name: 'Tìm kiếm đơn hàng' }), 'Hàng 4');

    expect(screen.getByText('Hiển thị 1–6 trong tổng số 6 đơn')).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Phân trang' })).not.toBeInTheDocument();
  });

  it('returns to page one after changing the date range and keeps the page size and sort', async () => {
    const data = makeData([
      ...Array.from({ length: 40 }, (_, i) => makeOrder('2026-10-02T10:00:00', { orderId: `current-${i + 1}`, subTotal: i + 1 })),
      makeOrder('2025-10-02T10:00:00', { orderId: 'prior-1', subTotal: 0 }),
    ]);
    const { user } = await openOrders(data);
    const total = screen.getByRole('columnheader', { name: /Tổng tiền/ });
    await user.click(within(total).getByRole('button'));
    await user.click(screen.getByRole('button', { name: 'Trang 3' }));
    expect(screen.getByText('Hiển thị 41–41 trong tổng số 41 đơn')).toBeInTheDocument();

    const range = screen.getByRole('combobox', { name: 'Khoảng thời gian' });
    await user.selectOptions(range, 'year');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Năm' }), '2025');
    expect(screen.getByText('Hiển thị 1–1 trong tổng số 1 đơn')).toBeInTheDocument();
    await user.selectOptions(range, 'all');

    expect(screen.getByText('Hiển thị 1–20 trong tổng số 41 đơn')).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Số đơn mỗi trang' })).toHaveValue('20');
    expect(total).toHaveAttribute('aria-sort', 'ascending');

    const size = screen.getByRole('combobox', { name: 'Số đơn mỗi trang' });
    await user.selectOptions(size, '50');
    await user.selectOptions(range, 'year');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Năm' }), '2025');
    await user.selectOptions(range, 'all');
    expect(screen.getByText('Hiển thị 1–41 trong tổng số 41 đơn')).toBeInTheDocument();
    expect(size).toHaveValue('50');
  });

  it('keeps the current page when only the dashboard clock changes', async () => {
    const data = makeData(Array.from({ length: 45 }, (_, i) => makeOrder('2026-10-22T10:00:00', { orderId: `clock-${i + 1}` })));
    const host = makeHost(data);
    let currentTime = NOW;
    const view = renderSurface(<Dashboard host={host} now={() => currentTime} />);
    await screen.findByText('Chi tiêu ròng');
    await view.user.selectOptions(screen.getByRole('combobox', { name: 'Khoảng thời gian' }), 'last7days');
    await view.user.click(screen.getByRole('tab', { name: 'Đơn hàng' }));
    await view.user.click(screen.getByRole('button', { name: 'Trang 3' }));
    expect(screen.getByText('Hiển thị 41–45 trong tổng số 45 đơn')).toBeInTheDocument();

    currentTime = new Date(2026, 9, 25, 12, 0);
    await act(async () => window.dispatchEvent(new Event('focus')));
    expect(screen.getByText('Hiển thị 41–45 trong tổng số 45 đơn')).toBeInTheDocument();
  });

  it('collapses long page lists around the current page', async () => {
    const lots = makeData(
      Array.from({ length: 200 }, (_, i) => makeOrder('2026-10-02T10:00:00', { orderId: String(2000 + i) })),
      { cachedAt: NOW.toISOString() },
    );
    const { user } = await openOrders(lots);
    for (let i = 0; i < 4; i++) await user.click(screen.getByRole('button', { name: 'Trang sau' }));
    const nav = within(screen.getByRole('navigation', { name: 'Phân trang' }));
    expect(nav.getAllByRole('button').map(b => b.textContent)).toEqual(['‹', '1', '4', '5', '6', '10', '›']);
  });
});


describe('Đơn hàng: xuất dữ liệu', () => {
  let downloads: { filename: string; blob?: Blob }[];

  beforeEach(() => {
    downloads = [];
    sheet.cells.clear();
    let last: Blob | undefined;
    vi.stubGlobal('URL', class extends URL {
      static createObjectURL(blob: Blob) {
        last = blob;
        return 'blob:orders';
      }
      static revokeObjectURL = vi.fn();
    });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      if (this.download) downloads.push({ filename: this.download, blob: last });
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  function readBlob(blob: Blob): Promise<string> {
    const { promise, resolve } = Promise.withResolvers<string>();
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.readAsText(blob);
    return promise;
  }

  async function openLoyalAlphaOrders() {
    const alpha = Array.from({ length: 25 }, (_, i) => makeOrder(`2026-09-${String(i + 1).padStart(2, '0')}T10:00:00`, {
      orderId: `alpha-${String(i + 1).padStart(2, '0')}`,
      name: `Needle ${i + 1}`,
      subTotal: (i + 1) * 1_000,
      shopId: 'alpha-id',
      shopName: 'alpha-user - Alpha',
    }));
    const data = makeData([
      ...alpha,
      makeOrder('2026-09-30T10:00:00', { orderId: 'alpha-unknown', name: 'Needle unknown', status: 'Không rõ', statusCode: 0, shopId: 'alpha-id', shopName: 'alpha-user - Alpha' }),
      makeOrder('2026-10-02T10:00:00', { orderId: 'beta-01', name: 'Needle Beta', shopId: 'beta-id', shopName: 'beta-user - Beta' }),
      makeOrder('2026-10-03T10:00:00', { orderId: 'beta-02', name: 'Needle Beta', shopId: 'beta-id', shopName: 'beta-user - Beta' }),
      makeOrder('2026-10-04T10:00:00', { orderId: 'beta-03', name: 'Needle Beta', shopId: 'beta-id', shopName: 'beta-user - Beta' }),
    ]);
    const view = renderSurface(<Dashboard host={makeHost(data)} now={() => NOW} />);
    await screen.findByText('Chi tiêu ròng');
    await view.user.selectOptions(screen.getByRole('combobox', { name: 'Khoảng thời gian' }), 'thisMonth');
    await view.user.click(screen.getByRole('tab', { name: 'Phân tích' }));
    await view.user.click(screen.getByRole('button', { name: 'Alpha, Xem đơn hàng' }));
    await view.user.type(screen.getByRole('searchbox', { name: 'Tìm kiếm đơn hàng' }), 'needle');
    await view.user.click(screen.getByRole('button', { name: 'Hoàn thành 25' }));
    await view.user.click(within(screen.getByRole('columnheader', { name: /Tổng tiền/ })).getByRole('button'));
    await view.user.click(screen.getByRole('button', { name: 'Trang 2' }));
    return view;
  }

  it('filters and exports unknown status code zero independently from all statuses', async () => {
    const data = makeData([
      makeOrder('2026-10-10T10:00:00', { orderId: 'unknown-alpha', name: 'Needle unknown', status: 'Không rõ', statusCode: 0, shopId: 'alpha-id', shopName: 'alpha-user - Alpha' }),
      makeOrder('2026-10-09T10:00:00', { orderId: 'completed-alpha', name: 'Needle completed', shopId: 'alpha-id', shopName: 'alpha-user - Alpha' }),
      makeOrder('2026-10-08T10:00:00', { orderId: 'unknown-beta', name: 'Other item', status: 'Không rõ', statusCode: 0, shopId: 'beta-id', shopName: 'beta-user - Beta' }),
    ]);
    const { user } = await openOrders(data);
    await user.selectOptions(screen.getByRole('combobox', { name: 'Lọc theo shop' }), 'id:alpha-id');
    await user.type(screen.getByRole('searchbox', { name: 'Tìm kiếm đơn hàng' }), 'needle');
    const chips = within(screen.getByRole('group', { name: 'Lọc theo trạng thái' }));
    expect(chips.getAllByRole('button').map(button => button.textContent)).toEqual(['Tất cả 2', 'Hoàn thành 1', 'Không rõ 1']);

    await user.click(chips.getByRole('button', { name: 'Không rõ 1' }));
    expect(screen.getAllByRole('link', { name: 'unknown-alpha' })).toHaveLength(1);
    expect(screen.queryByRole('link', { name: 'completed-alpha' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Xuất dữ liệu' }));
    await user.click(await screen.findByRole('menuitem', { name: 'CSV (.csv)' }));
    const csv = (await readBlob(downloads[0].blob!)).replace('\uFEFF', '');
    expect(csv).toContain('"unknown-alpha"');
    expect(csv).not.toContain('completed-alpha');
    expect(csv).not.toContain('unknown-beta');
  });

  it('exports the full sorted shop selection after combining date, search and status filters', async () => {
    const { user } = await openLoyalAlphaOrders();
    const expectedIds = Array.from({ length: 25 }, (_, i) => `alpha-${String(i + 1).padStart(2, '0')}`);
    expect(screen.getByRole('combobox', { name: 'Khoảng thời gian' })).toHaveValue('all');
    expect(screen.getByRole('combobox', { name: 'Lọc theo shop' })).toHaveValue('id:alpha-id');
    expect(screen.getByText('Hiển thị 21–25 trong tổng số 25 đơn')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Xuất dữ liệu' }));
    await user.click(await screen.findByRole('menuitem', { name: 'CSV (.csv)' }));
    const csvIds = (await readBlob(downloads[0].blob!)).replace('\uFEFF', '').split('\n').slice(1).map(line => line.split(',')[1].replaceAll('"', ''));
    expect(csvIds).toEqual(expectedIds);

    await user.click(screen.getByRole('button', { name: 'Xuất dữ liệu' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Excel (.xlsx)' }));
    await vi.waitFor(() => expect(downloads).toHaveLength(2));
    expect(Array.from({ length: 25 }, (_, i) => sheet.cells.get(`${i + 2},2`))).toEqual(expectedIds);
    expect(sheet.cells.has('27,2')).toBe(false);

    let printed = '';
    vi.spyOn(window, 'print').mockImplementation(() => {
      printed = document.getElementById('orders-print')?.textContent ?? '';
    });
    await user.click(screen.getByRole('button', { name: 'Xuất dữ liệu' }));
    await user.click(await screen.findByRole('menuitem', { name: 'In / PDF' }));
    expect(printed).toContain(expectedIds[0]);
    expect(printed).toContain(expectedIds.at(-1)!);
    expect(printed).not.toContain('alpha-unknown');
    expect(printed).not.toContain('beta-01');
  });

  it('exports exactly the filtered, sorted orders as CSV', async () => {
    const { user } = await openOrders();
    await user.selectOptions(screen.getByRole('combobox', { name: 'Lọc theo shop' }), 'b - Beta');
    await user.click(within(screen.getByRole('columnheader', { name: /Tổng tiền/ })).getByRole('button'));

    await user.click(screen.getByRole('button', { name: 'Xuất dữ liệu' }));
    await user.click(await screen.findByRole('menuitem', { name: 'CSV (.csv)' }));

    expect(downloads).toHaveLength(1);
    expect(downloads[0].filename).toMatch(/^shopee-stats-\d{4}-\d{2}-\d{2}\.csv$/);
    const lines = (await readBlob(downloads[0].blob!)).replace('\uFEFF', '').split('\n');
    expect(lines).toHaveLength(3);
    expect(lines[1]).toContain('"1002"');
    expect(lines[2]).toContain('"1005"');
  });

  it('exports every page of the filtered orders, not just the visible one', async () => {
    const many = makeData(
      Array.from({ length: 45 }, (_, i) => makeOrder('2026-10-02T10:00:00', { orderId: String(1100 + i) })),
      { cachedAt: NOW.toISOString() },
    );
    const { user } = await openOrders(many);
    await user.click(screen.getByRole('button', { name: 'Xuất dữ liệu' }));
    await user.click(await screen.findByRole('menuitem', { name: 'CSV (.csv)' }));
    expect((await readBlob(downloads[0].blob!)).split('\n')).toHaveLength(46);
  });

  it('exports the filtered orders to Excel', async () => {
    const { user } = await openOrders();
    await user.click(screen.getByRole('button', { name: 'Đã hủy 1' }));

    await user.click(screen.getByRole('button', { name: 'Xuất dữ liệu' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Excel (.xlsx)' }));

    await vi.waitFor(() => expect(downloads).toHaveLength(1));
    expect(downloads[0].filename).toMatch(/\.xlsx$/);
    expect(sheet.cells.get('1,2')).toBe('Mã đơn hàng');
    expect(sheet.cells.get('2,2')).toBe('1004');
    expect(sheet.cells.has('3,2')).toBe(false);
  });

  it('prints a sheet holding every filtered order for PDF, then removes it', async () => {
    const { user } = await openOrders();
    await user.type(screen.getByRole('searchbox', { name: 'Tìm kiếm đơn hàng' }), 'alpha');
    let printed: string | undefined;
    const print = vi.spyOn(window, 'print').mockImplementation(() => {
      printed = document.getElementById('orders-print')?.textContent ?? '';
    });

    await user.click(screen.getByRole('button', { name: 'Xuất dữ liệu' }));
    await user.click(await screen.findByRole('menuitem', { name: 'In / PDF' }));

    expect(print).toHaveBeenCalledOnce();
    expect(printed).toContain('1001');
    expect(printed).toContain('1003');
    expect(printed).toContain('Shop · a - Alpha');
    expect(printed).toContain('Chi tiết · Tai nghe (SL: 1)');
    expect(printed).not.toContain('1002');
    expect(document.getElementById('orders-print')).toBeNull();
  });

  it('exports and prints the same complete result after combining search, status, shop and sorting', async () => {
    const completeAlpha = Array.from({ length: 26 }, (_, index) => makeOrder('2026-10-02T10:00:00', {
      orderId: `A${String(index + 1).padStart(2, '0')}`,
      name: `Matched Alpha ${index + 1}`,
      shopName: 'a - Alpha',
      status: 'Hoàn thành',
      statusCode: 3,
      subTotal: (26 - index) * 1000,
    }));
    const cancelledAlpha = Array.from({ length: 4 }, (_, index) => makeOrder('2026-10-02T10:00:00', {
      orderId: `C${String(index + 1).padStart(2, '0')}`,
      name: `Matched Alpha cancelled ${index + 1}`,
      shopName: 'a - Alpha',
      status: 'Đã hủy',
      statusCode: 4,
      subTotal: 500_000,
    }));
    const completeBeta = Array.from({ length: 7 }, (_, index) => makeOrder('2026-10-02T10:00:00', {
      orderId: `B${String(index + 1).padStart(2, '0')}`,
      name: `Matched Beta ${index + 1}`,
      shopName: 'b - Beta',
      status: 'Hoàn thành',
      statusCode: 3,
      subTotal: 700_000,
    }));
    const data = makeData([...completeAlpha, ...cancelledAlpha, ...completeBeta], { cachedAt: NOW.toISOString() });
    const { user } = await openOrders(data);
    const expectedIds = Array.from({ length: 26 }, (_, index) => `A${String(26 - index).padStart(2, '0')}`);

    await user.type(screen.getByRole('searchbox', { name: 'Tìm kiếm đơn hàng' }), 'matched');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Lọc theo shop' }), 'a - Alpha');
    await user.click(screen.getByRole('button', { name: /^Hoàn thành/ }));
    await user.click(within(screen.getByRole('columnheader', { name: /Tổng tiền/ })).getByRole('button'));
    await user.click(screen.getByRole('button', { name: 'Trang 2' }));

    await user.click(screen.getByRole('button', { name: 'Xuất dữ liệu' }));
    await user.click(await screen.findByRole('menuitem', { name: 'CSV (.csv)' }));
    const csvLines = (await readBlob(downloads[0].blob!)).replace('\uFEFF', '').split('\n');
    const csvIds = csvLines.slice(1).map(line => line.split(',')[1].slice(1, -1));
    expect(csvIds).toEqual(expectedIds);

    await user.click(screen.getByRole('button', { name: 'Xuất dữ liệu' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Excel (.xlsx)' }));
    await vi.waitFor(() => expect(downloads).toHaveLength(2));
    const excelIds = expectedIds.map((_, index) => sheet.cells.get(`${index + 2},2`));
    expect(excelIds).toEqual(expectedIds);

    let printedIds: string[] = [];
    const print = vi.spyOn(window, 'print').mockImplementation(() => {
      printedIds = [...document.querySelectorAll('#orders-print tbody tr')].map(row => row.cells[1].textContent ?? '');
    });
    await user.click(screen.getByRole('button', { name: 'Xuất dữ liệu' }));
    await user.click(await screen.findByRole('menuitem', { name: 'In / PDF' }));

    expect(print).toHaveBeenCalledOnce();
    expect(printedIds).toEqual(expectedIds);
    expect(document.getElementById('orders-print')).toBeNull();
  });

  it('disables export when nothing matches', async () => {
    const { user } = await openOrders();
    await user.type(screen.getByRole('searchbox', { name: 'Tìm kiếm đơn hàng' }), 'khong-co-gi');
    await user.click(screen.getByRole('button', { name: 'Xuất dữ liệu' }));
    for (const name of ['CSV (.csv)', 'Excel (.xlsx)', 'In / PDF']) {
      expect(await screen.findByRole('menuitem', { name })).toHaveAttribute('aria-disabled', 'true');
    }
  });
});
