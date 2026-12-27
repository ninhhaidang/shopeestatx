import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Dashboard } from '../src/dashboard-app/Dashboard';
import type { DashboardHost } from '../src/dashboard-app/host';
import { STORAGE_KEYS } from '../src/config';
import type { OrderData } from '../src/types';
import { mockColorScheme } from './support/match-media';
import { makeData, makeOrder } from './support/orders';
import { renderSurface } from './support/render';
import { ThemeProvider } from '../src/ui/theme/ThemeProvider';

// Track what was painted on each jsdom canvas so that export assertions use the visible preview.
const shareImage = vi.hoisted(() => ({ copyShareImage: vi.fn(), downloadShareImage: vi.fn(), drawShareImage: vi.fn() }));
vi.mock('../src/dashboard/share-image', async original => {
  const artwork = (canvas: HTMLCanvasElement) => {
    const paint = shareImage.drawShareImage.mock.calls.findLast(([target]) => target === canvas);
    if (!paint || !canvas.isConnected || paint[4] !== 1) throw new Error('Expected a rendered full-size preview');
    return paint.slice(1, 4);
  };
  return {
    ...(await original<typeof import('../src/dashboard/share-image')>()),
    drawShareImage: shareImage.drawShareImage,
    downloadShareImage: (canvas: HTMLCanvasElement) => shareImage.downloadShareImage(...artwork(canvas)),
    copyShareImage: (canvas: HTMLCanvasElement) => shareImage.copyShareImage(...artwork(canvas)),
  };
});

const NOW = new Date(2026, 9, 24, 12, 0); // 24 Oct 2026, noon

// Net spend over all time: 200k + 100k + 450k + 550k = 1.3M (the 900k order is cancelled).
const ORDERS = [
  makeOrder('2025-08-10T10:00:00', { subTotal: 550_000, shopName: 'g - Gamma' }),
  makeOrder('2026-09-05T10:00:00', { subTotal: 200_000, shopName: 'a - Alpha' }),
  makeOrder('2026-09-20T10:00:00', { subTotal: 100_000, shopName: 'b - Beta' }),
  makeOrder('2026-10-02T10:00:00', { subTotal: 450_000, itemsTotal: 500_000, shopName: 'a - Alpha' }),
  makeOrder('2026-10-03T10:00:00', { subTotal: 900_000, statusCode: 4, refundAmount: 900_000, shopName: 'c - Gamma2' }),
];
const DATA = makeData(ORDERS, { cachedAt: new Date(2026, 9, 24, 10, 0).toISOString() });

function makeHost(overrides: Partial<DashboardHost> = {}): DashboardHost {
  return {
    scanOnOpen: false,
    loadCached: vi.fn().mockResolvedValue(DATA),
    refresh: vi.fn().mockResolvedValue({ data: DATA, added: 0 }),
    ...overrides,
  };
}

function renderDashboard(host: DashboardHost = makeHost()) {
  return renderSurface(<Dashboard host={host} now={() => NOW} />);
}

async function loadChromeHost(sourceTabId: number) {
  vi.resetModules();
  history.replaceState(null, '', `/dashboard-app/dashboard.html?source=${sourceTabId}`);
  return (await import('../src/dashboard-app/chrome-host')).chromeHost;
}

const tile = (label: string) => screen.getByText(label).closest('div')!;
const hero = () => screen.getByTestId('net-spend');

beforeEach(() => {
  localStorage.clear();
  delete document.documentElement.dataset.theme;
  mockColorScheme('light');
  shareImage.downloadShareImage.mockClear();
  shareImage.copyShareImage.mockReset();
});

describe('Tổng quan', () => {
  it('warns about legacy precision and shows the retained old row only for review after a rescan', async () => {
    const old = makeOrder('2025-01-10T10:00:00', { orderId: '123456789012345680', name: 'Bản lưu cũ' });
    const current = { ...old, orderId: '123456789012345678', exactOrderId: true as const, name: 'Bản mới' };
    const data = makeData([current], { pendingReview: [old] });
    const { user } = renderDashboard(makeHost({
      loadCached: async () => makeData([old]),
      refresh: async () => ({ data, added: 1 }),
    }));
    expect(await screen.findByText(/mã đơn hàng cũ có thể đã bị làm tròn/i)).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Làm mới' }));
    await user.click(await screen.findByText('1 đơn chờ đối chiếu'));
    expect(screen.getByText(old.orderId)).toBeVisible();
    expect(screen.getByText(/Bản lưu cũ/)).toBeVisible();
    expect(screen.queryByText(/có thể đã bị làm tròn/)).toBeNull();
    expect(hero()).toHaveTextContent('100.000');
    await user.click(screen.getByRole('tab', { name: 'Đơn hàng' }));
    expect(screen.getByRole('link', { name: current.orderId })).toBeVisible();
    expect(screen.queryByRole('link', { name: old.orderId })).toBeNull();
  });

  it('leads with Chi tiêu ròng, the change against last month and the four metric tiles', async () => {
    renderDashboard();

    expect(await screen.findByText('Chi tiêu ròng')).toBeInTheDocument();
    expect(hero()).toHaveTextContent(/1\.300\.000/);
    // October and 2026 are still running on 24/10, so both compare the same days of the period before.
    expect(screen.getByTestId('month-change')).toHaveTextContent('Tháng 10/2026, đến ngày 24: 450.000 ₫ · ↑ 50% so với cùng kỳ tháng 9/2026');
    expect(screen.getByTestId('year-change')).toHaveTextContent('Năm 2026, đến 24/10: 750.000 ₫ · ↑ 36,4% so với cùng kỳ năm 2025');
    expect(tile('Số đơn')).toHaveTextContent('4');
    expect(tile('Trung bình/đơn')).toHaveTextContent('325k');
    expect(tile('Hoàn tiền')).toHaveTextContent('900k');
    expect(tile('Tiết kiệm ước tính')).toHaveTextContent('50k');
  });

  it('ranks the top shops by spend', async () => {
    renderDashboard();

    const list = within(await screen.findByRole('list', { name: 'Top shop' }));
    const rows = list.getAllByRole('listitem').map(li => li.textContent);
    expect(rows[0]).toMatch(/Alpha.*650k/);
    expect(rows[1]).toMatch(/Gamma.*550k/);
    expect(rows[2]).toMatch(/Beta.*100k/);
  });

  it('opens a top shop’s orders in Đơn hàng, filtered by that shop', async () => {
    const { user } = renderDashboard();
    const list = within(await screen.findByRole('list', { name: 'Top shop' }));

    await user.click(list.getByRole('button', { name: /Alpha/ }));
    const ordersTab = screen.getByRole('tab', { name: 'Đơn hàng' });
    expect(ordersTab).toHaveAttribute('aria-selected', 'true');
    expect(ordersTab).toHaveFocus();
    const shop = screen.getByRole('combobox', { name: 'Lọc theo shop' }) as HTMLSelectElement;
    expect(shop.selectedOptions[0].textContent).toBe('a - Alpha');

    // Coming back through the tab bar starts unfiltered again.
    await user.click(screen.getByRole('tab', { name: 'Tổng quan' }));
    await user.click(screen.getByRole('tab', { name: 'Đơn hàng' }));
    expect((screen.getByRole('combobox', { name: 'Lọc theo shop' }) as HTMLSelectElement).value).toBe('');
  });

  const bars = () => [...document.querySelectorAll('[data-month]')];
  const bar = (month: string) => document.querySelector(`[data-month="${month}"]`)!;

  it('charts spend per month over the whole history and offers the same numbers as a year-by-month table', async () => {
    const { user } = renderDashboard();

    await screen.findByRole('heading', { name: 'Chi tiêu theo tháng' });
    // 8/2025 to 10/2026 is 15 months; the twelve without orders still have a column.
    const months = bars().map(el => el.getAttribute('data-month'));
    expect(months).toHaveLength(15);
    expect([months[0], months[13], months[14]]).toEqual(['8/2025', '9/2026', '10/2026']);
    // 1.3M over 15 months: the dashed average line and the summary both say so.
    expect(screen.getByRole('img', { name: /Chi tiêu theo tháng, 15 cột, trung bình 86\.667\s₫ mỗi tháng/ })).toBeInTheDocument();
    expect(screen.getByTestId('chart-average')).toHaveTextContent('Trung bình 87k/tháng');

    await user.click(screen.getByRole('radio', { name: 'Bảng số liệu' }));
    const cells = within(screen.getByRole('row', { name: /^2026/ })).getAllByRole('cell').map(td => td.textContent);
    // Twelve months then the year total; September is the ninth month.
    expect(cells).toHaveLength(13);
    expect(cells[8]).toBe('300k');
    expect(cells[9]).toBe('450k');
    expect(cells[10]).toBe('');
    expect(cells[12]).toBe('750k');
  });

  it('turns the month table on its side when narrow: a row per month, a column per year', async () => {
    vi.stubGlobal('ResizeObserver', class {
      constructor(private report: (entries: { contentRect: { width: number; height: number } }[]) => void) {}
      observe() {
        this.report([{ contentRect: { width: 300, height: 340 } }]);
      }
      disconnect() {}
    });
    try {
      const { user } = renderDashboard();
      await screen.findByRole('heading', { name: 'Chi tiêu theo tháng' });
      const chart = screen.getByRole('img', { name: /Biểu đồ cột/ });
      await waitFor(() => expect(chart).toHaveAttribute('width', '300'));
      const labels = chart.querySelectorAll('text[font-size="10"]');
      expect(labels.length).toBeGreaterThan(1);
      expect(labels.length).toBeLessThan(15);
      expect(labels[labels.length - 1]).toHaveTextContent('10');
      await user.click(await screen.findByRole('radio', { name: 'Bảng số liệu' }));

      const headers = within(screen.getByRole('region', { name: 'Chi tiêu theo tháng' })).getAllByRole('columnheader').map(th => th.textContent);
      expect(headers).toEqual(['Tháng', '2025', '2026']);
      expect(within(screen.getByRole('row', { name: /^Th9/ })).getAllByRole('cell').map(td => td.textContent)).toEqual(['–', '300k']);
      expect(within(screen.getByRole('row', { name: /^Cả năm/ })).getAllByRole('cell').map(td => td.textContent)).toEqual(['550k', '750k']);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('shows a month\u2019s figure on hover or arrow keys and picks it with Enter', async () => {
    const { user } = renderDashboard();
    await screen.findByRole('heading', { name: 'Chi tiêu theo tháng' });

    await user.hover(bar('9/2026'));
    expect(screen.getByTestId('chart-tip')).toHaveTextContent(/Tháng 9\/2026.*300\.000/);

    screen.getByRole('group', { name: /Chi tiêu theo tháng\. Dùng phím mũi tên/ }).focus();
    await user.keyboard('{ArrowRight}{Enter}');
    expect(hero()).toHaveTextContent(/450\.000/);
  });

  it('picks a month when its bar is clicked and clears on a second click', async () => {
    const { user } = renderDashboard();
    await screen.findByRole('heading', { name: 'Chi tiêu theo tháng' });

    await user.click(bar('8/2025'));
    expect(hero()).toHaveTextContent(/550\.000/);
    // The other months stay on the chart for comparison.
    expect(bars()).toHaveLength(15);

    await user.click(bar('8/2025'));
    expect(hero()).toHaveTextContent(/1\.300\.000/);
  });

  it('ignores keyboard month selection when the chart has no dated orders', async () => {
    const undated = makeData([makeOrder(null, { orderId: 'undated', status: 'Đang giao', statusCode: 8 })]);
    const { user } = renderDashboard(makeHost({ loadCached: vi.fn().mockResolvedValue(undated) }));
    await screen.findByRole('heading', { name: 'Chi tiêu theo tháng' });

    const chart = screen.getByRole('group', { name: /Chi tiêu theo tháng\. Dùng phím mũi tên/ });
    chart.focus();
    await user.keyboard('{ArrowLeft}{ArrowRight}{Home}{End}{Enter}{Space}');

    expect(screen.getByRole('combobox', { name: 'Khoảng thời gian' })).toHaveValue('all');
    expect(chart.querySelectorAll('[data-month]')).toHaveLength(0);
    expect(screen.queryByTestId('chart-tip')).not.toBeInTheDocument();
  });

  it('selects and reselects the only month with the keyboard', async () => {
    const oneMonth = makeData([makeOrder('2026-09-10T10:00:00', { orderId: 'one-month', subTotal: 250_000 })]);
    const { user } = renderDashboard(makeHost({ loadCached: vi.fn().mockResolvedValue(oneMonth) }));
    await screen.findByRole('heading', { name: 'Chi tiêu theo tháng' });
    const chart = screen.getByRole('group', { name: /Chi tiêu theo tháng\. Dùng phím mũi tên/ });
    chart.focus();

    await user.keyboard('{ArrowLeft}{Enter}');
    expect(screen.getByRole('combobox', { name: 'Khoảng thời gian' })).toHaveValue('month');
    expect(screen.getByRole('combobox', { name: 'Tháng' })).toHaveValue('9');
    expect(screen.getByRole('combobox', { name: 'Năm' })).toHaveValue('2026');
    await user.keyboard('{Enter}');
    expect(screen.getByRole('combobox', { name: 'Khoảng thời gian' })).toHaveValue('all');
  });

  it('does not let a removed month target select the replacement at the same position', async () => {
    const initial = makeData([
      makeOrder('2026-09-10T10:00:00', { orderId: 'removed-month', subTotal: 100_000 }),
      makeOrder('2026-10-10T10:00:00', { orderId: 'remaining-month', subTotal: 200_000 }),
    ]);
    const updated = makeData([makeOrder('2026-10-10T10:00:00', { orderId: 'remaining-month', subTotal: 200_000 })]);
    const host = makeHost({
      loadCached: vi.fn().mockResolvedValue(initial),
      refresh: vi.fn().mockResolvedValue({ data: updated, added: 0 }),
    });
    const { user } = renderDashboard(host);
    await screen.findByRole('heading', { name: 'Chi tiêu theo tháng' });
    const chart = screen.getByRole('group', { name: /Chi tiêu theo tháng\. Dùng phím mũi tên/ });
    chart.focus();
    await user.keyboard('{Home}');
    expect(screen.getByTestId('chart-tip')).toHaveTextContent('Tháng 9/2026');

    fireEvent.click(screen.getByRole('button', { name: 'Làm mới' }));
    await waitFor(() => expect(screen.getByRole('img', { name: /1 cột/ })).toBeInTheDocument());
    expect(chart).toHaveFocus();
    await user.keyboard('{Enter}{Space}');

    expect(screen.getByRole('combobox', { name: 'Khoảng thời gian' })).toHaveValue('all');
    expect(screen.getByRole('img', { name: /1 cột/ })).toBeInTheDocument();
  });

  it('creates the share image from the aggregate stats of the selected range, in the chosen artwork and size', async () => {
    const { user } = renderDashboard();

    await user.click(await screen.findByRole('button', { name: 'Tạo ảnh khoe' }));
    const dialog = within(screen.getByRole('dialog', { name: 'Tạo ảnh khoe' }));
    await user.click(dialog.getByRole('radio', { name: 'Khoảng đang chọn' }));
    await user.click(dialog.getByRole('radio', { name: 'Đêm' }));
    await user.click(dialog.getByRole('radio', { name: 'Story 9:16' }));
    await user.click(dialog.getByRole('button', { name: 'Lưu ảnh' }));

    expect(shareImage.downloadShareImage).toHaveBeenCalledOnce();
    const [data, template, ratio] = shareImage.downloadShareImage.mock.calls[0];
    expect(data).toMatchObject({ stats: { netSpend: 1_300_000 }, orders: 4, year: undefined });
    expect(data.monthly.at(-1)).toBe(450_000);
    expect([template, ratio]).toEqual(['night', 'story']);
  });

  it('copies the image from any screen and says whether the browser allowed it', async () => {
    shareImage.copyShareImage.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('denied'));
    const { user } = renderDashboard();

    await user.click(await screen.findByRole('tab', { name: 'Phân tích' }));
    await user.click(screen.getByRole('button', { name: 'Tạo ảnh khoe' }));
    const dialog = within(screen.getByRole('dialog', { name: 'Tạo ảnh khoe' }));
    await user.click(dialog.getByRole('button', { name: 'Sao chép ảnh' }));
    expect(await dialog.findByText(/Đã sao chép/)).toBeInTheDocument();
    await user.click(dialog.getByRole('button', { name: 'Sao chép ảnh' }));
    expect(await dialog.findByText(/Hãy dùng Lưu ảnh/)).toBeInTheDocument();
    // The latest year leads: 2026 has three counted orders (one is cancelled).
    expect(shareImage.copyShareImage).toHaveBeenCalledWith(expect.objectContaining({ year: 2026, orders: 3, stats: expect.objectContaining({ netSpend: 750_000 }) }), 'sale', 'square');
  });

  it('does not report a named image copied after the account choice changes to hidden', async () => {
    const data = makeData(ORDERS, { user: { username: 'minh.anh', avatar: '' } });
    const { user } = renderDashboard(makeHost({ loadCached: vi.fn().mockResolvedValue(data) }));
    let finish!: () => void;
    shareImage.copyShareImage.mockReturnValueOnce(new Promise<void>(resolve => { finish = resolve; }));

    await user.click(await screen.findByRole('button', { name: 'Tạo ảnh khoe' }));
    const dialog = within(screen.getByRole('dialog', { name: 'Tạo ảnh khoe' }));
    await user.click(dialog.getByRole('radio', { name: 'Tên' }));
    await user.click(dialog.getByRole('button', { name: 'Sao chép ảnh' }));
    expect(dialog.getByRole('status')).toHaveTextContent('Đang sao chép ảnh');
    await user.click(dialog.getByRole('radio', { name: 'Ẩn' }));

    await act(async () => finish());
    expect(dialog.getByRole('status')).toBeEmptyDOMElement();
  });

  it('keeps the newest successful copy result when an older failure finishes later', async () => {
    const { user } = renderDashboard();
    let finishFirst!: (error: Error) => void;
    let finishSecond!: () => void;
    shareImage.copyShareImage
      .mockReturnValueOnce(new Promise<void>((_, reject) => { finishFirst = reject; }))
      .mockReturnValueOnce(new Promise<void>(resolve => { finishSecond = resolve; }));

    await user.click(await screen.findByRole('button', { name: 'Tạo ảnh khoe' }));
    const dialog = within(screen.getByRole('dialog', { name: 'Tạo ảnh khoe' }));
    const copy = dialog.getByRole('button', { name: 'Sao chép ảnh' });
    await user.click(copy);
    await user.click(copy);

    await act(async () => finishSecond());
    expect(dialog.getByRole('status')).toHaveTextContent('Đã sao chép');
    await act(async () => finishFirst(new Error('denied')));
    expect(dialog.getByRole('status')).toHaveTextContent('Đã sao chép');
  });

  it('keeps the newest failed copy result when an older success finishes later', async () => {
    const { user } = renderDashboard();
    let finishFirst!: () => void;
    let finishSecond!: (error: Error) => void;
    shareImage.copyShareImage
      .mockReturnValueOnce(new Promise<void>(resolve => { finishFirst = resolve; }))
      .mockReturnValueOnce(new Promise<void>((_, reject) => { finishSecond = reject; }));

    await user.click(await screen.findByRole('button', { name: 'Tạo ảnh khoe' }));
    const dialog = within(screen.getByRole('dialog', { name: 'Tạo ảnh khoe' }));
    const copy = dialog.getByRole('button', { name: 'Sao chép ảnh' });
    await user.click(copy);
    await user.click(copy);

    await act(async () => finishSecond(new Error('denied')));
    expect(dialog.getByRole('status')).toHaveTextContent('Hãy dùng Lưu ảnh');
    await act(async () => finishFirst());
    expect(dialog.getByRole('status')).toHaveTextContent('Hãy dùng Lưu ảnh');
  });

  it.each([
    ['the period', (dialog: ReturnType<typeof within>) => dialog.getByRole('radio', { name: 'Khoảng đang chọn' })],
    ['the artwork', (dialog: ReturnType<typeof within>) => dialog.getByRole('radio', { name: 'Đêm' })],
    ['the ratio', (dialog: ReturnType<typeof within>) => dialog.getByRole('radio', { name: 'Story 9:16' })],
  ])('invalidates a pending copy when changing %s', async (_label, choice) => {
    const { user } = renderDashboard();
    let finish!: () => void;
    shareImage.copyShareImage.mockReturnValueOnce(new Promise<void>(resolve => { finish = resolve; }));

    await user.click(await screen.findByRole('button', { name: 'Tạo ảnh khoe' }));
    const dialog = within(screen.getByRole('dialog', { name: 'Tạo ảnh khoe' }));
    await user.click(dialog.getByRole('button', { name: 'Sao chép ảnh' }));
    await user.click(choice(dialog));

    await act(async () => finish());
    expect(dialog.getByRole('status')).toBeEmptyDOMElement();
  });

  it('invalidates a pending copy after the source data changes', async () => {
    const refreshed = makeData([...ORDERS, makeOrder('2026-10-04T10:00:00', { subTotal: 120_000 })]);
    const { user, rerender } = renderDashboard();
    let finish!: () => void;
    shareImage.copyShareImage.mockReturnValueOnce(new Promise<void>(resolve => { finish = resolve; }));

    await user.click(await screen.findByRole('button', { name: 'Tạo ảnh khoe' }));
    const dialog = within(screen.getByRole('dialog', { name: 'Tạo ảnh khoe' }));
    await user.click(dialog.getByRole('button', { name: 'Sao chép ảnh' }));
    rerender(<ThemeProvider><Dashboard host={makeHost({ loadCached: vi.fn().mockResolvedValue(refreshed) })} now={() => NOW} /></ThemeProvider>);
    await waitFor(() => expect(screen.getByText('5')).toBeInTheDocument());

    await act(async () => finish());
    expect(dialog.getByRole('status')).toBeEmptyDOMElement();
  });

  it('does not carry a pending copy result across closing and reopening the dialog', async () => {
    const { user } = renderDashboard();
    let finish!: () => void;
    shareImage.copyShareImage.mockReturnValueOnce(new Promise<void>(resolve => { finish = resolve; }));

    await user.click(await screen.findByRole('button', { name: 'Tạo ảnh khoe' }));
    let dialog = within(screen.getByRole('dialog', { name: 'Tạo ảnh khoe' }));
    await user.click(dialog.getByRole('button', { name: 'Sao chép ảnh' }));
    await user.click(dialog.getByRole('button', { name: 'Đóng' }));
    await user.click(screen.getByRole('button', { name: 'Tạo ảnh khoe' }));
    dialog = within(screen.getByRole('dialog', { name: 'Tạo ảnh khoe' }));

    await act(async () => finish());
    expect(dialog.getByRole('status')).toBeEmptyDOMElement();
  });

  it('puts the year card on Tổng quan: save straight away, or customise in the dialog', async () => {
    const { user } = renderDashboard();

    const card = within(await screen.findByRole('region', { name: 'Tổng kết Shopee 2026 của bạn' }));
    await user.click(card.getByRole('button', { name: 'Lưu ảnh' }));
    // 2026's second half has three paid orders but only 750.000 ₫: short of Bạc (1.000.000 ₫).
    expect(shareImage.downloadShareImage).toHaveBeenCalledWith(expect.objectContaining({ year: 2026, tier: null }), 'sale', 'square');

    await user.click(card.getByRole('button', { name: 'Tuỳ chỉnh…' }));
    const dialog = within(screen.getByRole('dialog', { name: 'Tạo ảnh khoe' }));
    expect(dialog.getByRole('radio', { name: 'Năm 2026' })).toBeChecked();
  });

  it('offers only the latest eligible year when the selected range has no spend orders', async () => {
    const data = makeData([
      makeOrder('2025-09-10T10:00:00', { subTotal: 200_000 }),
      makeOrder('2026-10-10T10:00:00', { statusCode: 4, subTotal: 0, refundAmount: 100_000 }),
    ]);
    const { user } = renderDashboard(makeHost({ loadCached: vi.fn().mockResolvedValue(data) }));

    const card = within(await screen.findByRole('region', { name: 'Tổng kết Shopee 2025 của bạn' }));
    await user.selectOptions(screen.getByRole('combobox', { name: 'Khoảng thời gian' }), 'thisMonth');
    await user.click(screen.getByRole('button', { name: 'Tạo ảnh khoe' }));
    const dialog = within(screen.getByRole('dialog', { name: 'Tạo ảnh khoe' }));

    expect(card.getByRole('button', { name: 'Lưu ảnh' })).toBeEnabled();
    expect(dialog.queryByRole('radio', { name: 'Khoảng đang chọn' })).not.toBeInTheDocument();
    await user.click(dialog.getByRole('button', { name: 'Lưu ảnh' }));
    expect(shareImage.downloadShareImage).toHaveBeenCalledWith(expect.objectContaining({ year: 2025, orders: 1 }), 'sale', 'square');
  });

  it('allows a zero-value eligible order and an undated eligible order to create range images', async () => {
    const zero = makeData([makeOrder('2026-10-10T10:00:00', { subTotal: 0, itemsTotal: 0 })]);
    const { user, unmount } = renderDashboard(makeHost({ loadCached: vi.fn().mockResolvedValue(zero) }));
    await user.click(await screen.findByRole('button', { name: 'Tạo ảnh khoe' }));
    let dialog = within(screen.getByRole('dialog', { name: 'Tạo ảnh khoe' }));
    await user.click(dialog.getByRole('button', { name: 'Lưu ảnh' }));
    expect(shareImage.downloadShareImage).toHaveBeenCalledWith(expect.objectContaining({ orders: 1, stats: expect.objectContaining({ netSpend: 0 }) }), 'sale', 'square');

    unmount();
    const undated = makeData([makeOrder(null, { subTotal: 200_000 })]);
    const second = renderDashboard(makeHost({ loadCached: vi.fn().mockResolvedValue(undated) }));
    await second.user.click(await screen.findByRole('button', { name: 'Tạo ảnh khoe' }));
    dialog = within(screen.getByRole('dialog', { name: 'Tạo ảnh khoe' }));
    expect(screen.queryByRole('region', { name: /Tổng kết Shopee/ })).not.toBeInTheDocument();
    expect(dialog.queryByRole('radio', { name: /Năm/ })).not.toBeInTheDocument();
    await second.user.click(dialog.getByRole('button', { name: 'Lưu ảnh' }));
    expect(shareImage.downloadShareImage).toHaveBeenLastCalledWith(expect.objectContaining({ year: undefined, orders: 1, stats: expect.objectContaining({ netSpend: 200_000 }) }), 'sale', 'square');
    expect(shareImage.downloadShareImage.mock.calls.at(-1)?.[0].monthly).toEqual([]);
  });

  it('uses only the selected image range for completeness in preview, download and copy', async () => {
    const data = makeData([
      makeOrder('2025-09-10T10:00:00', { statusCode: 4, subTotal: 0, refundAmount: undefined, itemsTotal: undefined, items: undefined }),
      makeOrder('2026-10-10T10:00:00', { subTotal: 100_000, itemsTotal: 160_000, items: [{ name: 'Túi vải', quantity: 1, unitPrice: 100_000 }] }),
    ]);
    shareImage.copyShareImage.mockResolvedValueOnce(undefined);
    const { user } = renderDashboard(makeHost({ loadCached: vi.fn().mockResolvedValue(data) }));
    await user.selectOptions(screen.getByRole('combobox', { name: 'Khoảng thời gian' }), 'thisYear');
    await user.click(await screen.findByRole('button', { name: 'Tạo ảnh khoe' }));
    const dialog = within(screen.getByRole('dialog', { name: 'Tạo ảnh khoe' }));
    await user.click(dialog.getByRole('radio', { name: 'Khoảng đang chọn' }));

    const previewHasRangeData = shareImage.drawShareImage.mock.calls.some(([, image]) =>
      image.year === undefined && image.orders === 1 && image.stats.coverage.savings.available === 1 && image.stats.coverage.savings.total === 1,
    );
    expect(previewHasRangeData).toBe(true);
    await user.click(dialog.getByRole('button', { name: 'Lưu ảnh' }));
    await user.click(dialog.getByRole('button', { name: 'Sao chép ảnh' }));
    expect(shareImage.copyShareImage.mock.calls[0][0]).toEqual(shareImage.downloadShareImage.mock.calls[0][0]);
    expect(shareImage.copyShareImage.mock.calls[0][0]).toMatchObject({
      stats: { estimatedSavings: 60_000, coverage: { savings: { available: 1, total: 1 }, products: { available: 1, total: 1 }, dates: { available: 1, total: 1 } } },
      monthly: [100_000],
      orders: 1,
      year: undefined,
    });
  });

  it('consumes an unavailable share request before a later refresh brings in eligible orders', async () => {
    const excluded = makeData([makeOrder(null, { statusCode: 4, subTotal: 0, refundAmount: 50000 })]);
    const { user } = renderDashboard(makeHost({ loadCached: async () => excluded, launch: Promise.resolve('share') }));
    await screen.findByTestId('net-spend');
    expect(screen.queryByRole('dialog')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Làm mới' }));
    await screen.findByRole('button', { name: 'Tạo ảnh khoe' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('keeps a pending range copy valid when refocusing on the same day', async () => {
    const { user } = renderSurface(<Dashboard host={makeHost()} now={() => new Date(NOW)} />);
    const { promise, resolve } = Promise.withResolvers<void>();
    shareImage.copyShareImage.mockReturnValueOnce(promise);
    await user.click(await screen.findByRole('button', { name: 'Tạo ảnh khoe' }));
    const dialog = within(screen.getByRole('dialog'));
    await user.click(dialog.getByRole('radio', { name: 'Khoảng đang chọn' }));
    await user.click(dialog.getByRole('button', { name: 'Sao chép ảnh' }));
    fireEvent.focus(window);
    await act(async () => resolve());
    expect(dialog.getByRole('status')).toHaveTextContent('Đã sao chép');
  });

  it('does not show sharing or open its dialog for only excluded orders', async () => {
    const data = makeData([
      makeOrder('2026-10-10T10:00:00', { statusCode: 4, status: 'Đã hủy', subTotal: 0, refundAmount: 100_000 }),
      makeOrder('2026-10-11T10:00:00', { statusCode: 9, status: 'Chờ thanh toán', subTotal: 0 }),
      makeOrder('2026-10-12T10:00:00', { statusCode: 12, status: 'Trả hàng', subTotal: 0, refundAmount: 100_000 }),
    ]);
    const { user } = renderDashboard(makeHost({ loadCached: vi.fn().mockResolvedValue(data), shareOnOpen: true }));

    await screen.findByRole('tab', { name: 'Đơn hàng' });
    expect(screen.queryByRole('button', { name: 'Tạo ảnh khoe' })).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: 'Tạo ảnh khoe' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: 'Đơn hàng' }));
    expect(screen.getAllByText('Đã hủy').length).toBeGreaterThan(0);
  });

  it('uses the tier earned in the previous half-year on the year card', async () => {
    const history = [
      ...Array.from({ length: 25 }, () => makeOrder('2025-09-10T10:00:00', { subTotal: 280_000 })),
      makeOrder('2026-01-15T10:00:00', { subTotal: 100_000 }),
    ];
    const data = makeData(history);
    const { user } = renderDashboard(makeHost({ loadCached: vi.fn().mockResolvedValue(data) }));

    const card = within(await screen.findByRole('region', { name: 'Tổng kết Shopee 2026 của bạn' }));
    await user.click(card.getByRole('button', { name: 'Lưu ảnh' }));

    expect(shareImage.downloadShareImage).toHaveBeenCalledWith(expect.objectContaining({ year: 2026, orders: 1, tier: 'gold' }), 'sale', 'square');
  });

  it('remembers the artwork and size: the year card and the next dialog start there', async () => {
    const { user, unmount } = renderDashboard();

    await user.click(await screen.findByRole('button', { name: 'Tạo ảnh khoe' }));
    let dialog = within(screen.getByRole('dialog', { name: 'Tạo ảnh khoe' }));
    await user.click(dialog.getByRole('radio', { name: 'Giáng sinh' }));
    await user.click(dialog.getByRole('radio', { name: 'Story 9:16' }));
    await user.click(dialog.getByRole('button', { name: 'Đóng' }));

    const card = within(screen.getByRole('region', { name: 'Tổng kết Shopee 2026 của bạn' }));
    await user.click(card.getByRole('button', { name: 'Lưu ảnh' }));
    expect(shareImage.downloadShareImage).toHaveBeenLastCalledWith(expect.objectContaining({ year: 2026 }), 'xmas', 'story');

    unmount();
    const again = renderDashboard();
    await again.user.click(await screen.findByRole('button', { name: 'Tạo ảnh khoe' }));
    dialog = within(screen.getByRole('dialog', { name: 'Tạo ảnh khoe' }));
    expect(dialog.getByRole('radio', { name: 'Giáng sinh' })).toBeChecked();
    expect(dialog.getByRole('radio', { name: 'Story 9:16' })).toBeChecked();
  });

  it('defaults the toolbar to the selected month and keeps quick saves and reopened dialogs anonymous', async () => {
    const { user } = renderDashboard(makeHost({ loadCached: async () => makeData(ORDERS, { user: { username: 'demo', avatar: '' } }) }));
    await screen.findByTestId('net-spend');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Khoảng thời gian' }), 'thisMonth');
    await user.click(screen.getByRole('button', { name: 'Tạo ảnh khoe' }));
    const dialog = within(screen.getByRole('dialog'));
    expect(dialog.getByRole('radio', { name: 'Khoảng đang chọn' })).toBeChecked();
    expect(dialog.getByRole('img')).toHaveAccessibleName(/1\/10\/2026.*31\/10\/2026.*450\.000.*Ẩn tài khoản/);
    await user.click(dialog.getByRole('radio', { name: 'Tên' }));
    expect(dialog.getByRole('img')).toHaveAccessibleName(/Hiện tên demo/);
    await user.keyboard('{Escape}');
    const card = within(screen.getByRole('region', { name: 'Tổng kết Shopee 2026 của bạn' }));
    expect(card.getByRole('img')).toHaveAccessibleName(/Năm 2026.*750\.000.*Ẩn tài khoản/);
    await user.click(card.getByRole('button', { name: 'Lưu ảnh' }));
    expect(shareImage.downloadShareImage.mock.calls.at(-1)?.[0].account).toBeFalsy();
    await user.click(card.getByRole('button', { name: 'Tuỳ chỉnh…' }));
    expect(screen.getByRole('radio', { name: 'Năm 2026' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Ẩn' })).toBeChecked();
  });

  it('puts the account on the image only when chosen, and offers it only when the orders have one', async () => {
    const withUser = makeData(ORDERS, { user: { username: 'minh.anh', avatar: '' } });
    const { user, unmount } = renderDashboard(makeHost({ loadCached: vi.fn().mockResolvedValue(withUser) }));

    await user.click(await screen.findByRole('button', { name: 'Tạo ảnh khoe' }));
    const dialog = within(screen.getByRole('dialog', { name: 'Tạo ảnh khoe' }));
    expect(dialog.getByRole('radio', { name: 'Ẩn' })).toBeChecked();
    await user.click(dialog.getByRole('button', { name: 'Lưu ảnh' }));
    expect(shareImage.downloadShareImage).toHaveBeenLastCalledWith(expect.objectContaining({ account: null }), 'sale', 'square');

    await user.click(dialog.getByRole('radio', { name: 'Ảnh và tên' }));
    await user.click(dialog.getByRole('button', { name: 'Lưu ảnh' }));
    expect(shareImage.downloadShareImage).toHaveBeenLastCalledWith(expect.objectContaining({ account: { name: 'minh.anh', avatar: true, image: null } }), 'sale', 'square');
    unmount();

    renderDashboard();
    await user.click(await screen.findByRole('button', { name: 'Tạo ảnh khoe' }));
    expect(within(screen.getByRole('dialog', { name: 'Tạo ảnh khoe' })).queryByRole('radio', { name: 'Ẩn' })).toBeNull();
  });

  it('carries a Kim Cương tier from 2025 into the 2026 year card', async () => {
    const history = [
      ...Array.from({ length: 75 }, (_, i) => makeOrder(`2025-08-${String((i % 28) + 1).padStart(2, '0')}T10:00:00`, { subTotal: 200_000 })),
      makeOrder('2026-02-10T10:00:00', { subTotal: 100_000 }),
    ];
    const { user } = renderDashboard(makeHost({ loadCached: vi.fn().mockResolvedValue(makeData(history)) }));

    const card = within(await screen.findByRole('region', { name: 'Tổng kết Shopee 2026 của bạn' }));
    await user.click(card.getByRole('button', { name: 'Lưu ảnh' }));
    expect(shareImage.downloadShareImage).toHaveBeenCalledWith(expect.objectContaining({ year: 2026, orders: 1, tier: 'diamond' }), 'sale', 'square');
  });

  it('opens the share dialog by itself when the popup asked for it', async () => {
    renderDashboard(makeHost({ shareOnOpen: true }));

    expect(await screen.findByRole('dialog', { name: 'Tạo ảnh khoe' })).toBeInTheDocument();
  });

  it('shows only missing values and a re-scan prompt when older orders lack their source fields', async () => {
    const stale = makeData([
      makeOrder('2026-10-02T10:00:00', { statusCode: 4, subTotal: 0, refundAmount: undefined }),
      makeOrder('2026-10-02T10:00:00', { itemsTotal: undefined, items: undefined }),
    ]);
    const host = makeHost({ loadCached: vi.fn().mockResolvedValue(stale) });
    const { user } = renderDashboard(host);

    expect(await screen.findByText(/Một số đơn trong lịch sử thiếu dữ liệu chi tiết/)).toBeInTheDocument();
    expect(tile('Hoàn tiền')).toHaveTextContent('—');
    expect(tile('Tiết kiệm ước tính')).toHaveTextContent('—');

    await user.click(screen.getByRole('button', { name: 'Phân tích lại' }));
    expect(host.refresh).toHaveBeenCalledOnce();
  });

  it('does not prompt for missing fields outside the selected range', async () => {
    const data = makeData([
      makeOrder('2025-09-10', { items: undefined, itemsTotal: undefined }),
      makeOrder('2026-09-10', { refundAmount: undefined }),
    ]);
    const { user } = renderDashboard(makeHost({ loadCached: async () => data }));
    await screen.findByTestId('net-spend');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Khoảng thời gian' }), 'thisYear');
    expect(screen.queryByRole('button', { name: 'Phân tích lại' })).toBeNull();
    await user.click(screen.getByRole('tab', { name: 'Phân tích' }));
    expect(screen.queryByRole('button', { name: 'Phân tích lại' })).toBeNull();
  });

  it('shows available figures with independent coverage for the selected range', async () => {
    const cancelledOrders = Array.from({ length: 10 }, (_, i) => makeOrder('2026-09-10T10:00:00', {
      statusCode: 4,
      status: 'Đã hủy',
      subTotal: 0,
      refundAmount: i < 8 ? 100_000 : undefined,
    }));
    const completedOrders = Array.from({ length: 90 }, (_, i) => makeOrder('2026-10-10T10:00:00', {
      itemsTotal: i < 80 ? 120_000 : undefined,
      items: i < 75 ? [{ name: 'Túi vải', quantity: 1, unitPrice: 100_000 }] : undefined,
    }));
    const data = makeData([
      ...cancelledOrders,
      ...completedOrders,
      makeOrder('2026-09-11T10:00:00', { statusCode: 9, subTotal: 0, refundAmount: undefined, itemsTotal: undefined, items: undefined }),
    ]);
    const { user } = renderDashboard(makeHost({ loadCached: vi.fn().mockResolvedValue(data) }));

    await screen.findByTestId('net-spend');
    expect(screen.getByTestId('net-spend')).toHaveTextContent('9.000.000');
    expect(tile('Hoàn tiền')).toHaveTextContent('800k');
    expect(tile('Hoàn tiền')).toHaveTextContent('11 đơn bị loại');
    expect(tile('Hoàn tiền')).toHaveTextContent('8/10');
    expect(tile('Tiết kiệm ước tính')).toHaveTextContent('1,6 tr');
    expect(tile('Tiết kiệm ước tính')).toHaveTextContent('80/90');
    expect(screen.getByText(/Một số đơn trong lịch sử thiếu dữ liệu chi tiết/)).toBeInTheDocument();

    await user.selectOptions(screen.getByRole('combobox', { name: 'Khoảng thời gian' }), 'thisMonth');
    expect(tile('Hoàn tiền')).toHaveTextContent('0');
    expect(tile('Hoàn tiền')).not.toHaveTextContent('8/10');
    expect(tile('Tiết kiệm ước tính')).toHaveTextContent('80/90');

    await user.click(screen.getByRole('tab', { name: 'Phân tích' }));
    expect(within(screen.getByRole('list', { name: 'Phân tích chi tiêu' })).getByText(/Giá trị gốc các đơn hủy\/trả có dữ liệu.*8\/10/)).toBeInTheDocument();
    expect(screen.getByText(/75\/90/)).toBeInTheDocument();
    expect(within(screen.getByRole('list', { name: 'Sản phẩm mua nhiều nhất' })).getByText(/Túi vải/)).toBeInTheDocument();
    expect(within(screen.getByRole('list', { name: 'Sản phẩm mua nhiều nhất' })).getByText('x75')).toBeInTheDocument();
  });

  it('shows missing when every related value is unknown and keeps a known zero numeric', async () => {
    const unknownRefund = makeOrder('2026-09-10T10:00:00', { statusCode: 4, subTotal: 0, refundAmount: undefined });
    const unknownProducts = makeOrder('2026-10-10T10:00:00', { itemsTotal: undefined, items: undefined });
    const { user, unmount } = renderDashboard(makeHost({ loadCached: vi.fn().mockResolvedValue(makeData([unknownRefund, unknownProducts])) }));

    await screen.findByTestId('net-spend');
    expect(tile('Hoàn tiền')).toHaveTextContent('—');
    expect(tile('Hoàn tiền')).toHaveTextContent('0/1');
    expect(tile('Tiết kiệm ước tính')).toHaveTextContent('—');
    expect(tile('Tiết kiệm ước tính')).toHaveTextContent('0/1');
    await user.click(screen.getByRole('tab', { name: 'Phân tích' }));
    expect(screen.getByText('Thiếu dữ liệu')).toBeInTheDocument();

    unmount();
    renderDashboard(makeHost({ loadCached: vi.fn().mockResolvedValue(makeData([
      makeOrder('2026-10-10T10:00:00', { itemsTotal: 100_000, subTotal: 100_000, items: [] }),
    ])) }));
    await screen.findByTestId('net-spend');
    expect(tile('Tiết kiệm ước tính')).toHaveTextContent('0');
    expect(tile('Tiết kiệm ước tính')).not.toHaveTextContent('0/1');
    await user.click(screen.getByRole('tab', { name: 'Phân tích' }));
    expect(screen.getByText('Chưa có dữ liệu sản phẩm.')).toBeInTheDocument();
    expect(screen.queryByText('Thiếu dữ liệu')).not.toBeInTheDocument();
  });
});

describe('người dùng', () => {
  it('shows the account name and avatar in the top bar', async () => {
    const withUser = makeData(ORDERS, { user: { username: 'ninh.dang', name: 'Ninh', avatar: 'https://cf.shopee.vn/file/abc' } });
    renderDashboard(makeHost({ loadCached: vi.fn().mockResolvedValue(withUser) }));

    const user = await screen.findByTestId('account');
    expect(user).toHaveTextContent('ninh.dang');
    expect(user.querySelector('img')).toHaveAttribute('src', 'https://cf.shopee.vn/file/abc');
  });

  it('shows no account chip when the data has no user', async () => {
    renderDashboard();
    await screen.findByText('Chi tiêu ròng');
    expect(screen.queryByTestId('account')).not.toBeInTheDocument();
  });
});

describe('khoảng ngày toàn cục', () => {
  it('updates the Tổng quan figures when the range changes', async () => {
    const { user } = renderDashboard();
    await screen.findByText('Chi tiêu ròng');

    await user.selectOptions(screen.getByRole('combobox', { name: 'Khoảng thời gian' }), 'Năm nay');
    expect(hero()).toHaveTextContent(/750\.000/);
    expect(tile('Số đơn')).toHaveTextContent('3');

    await user.selectOptions(screen.getByRole('combobox', { name: 'Khoảng thời gian' }), 'Tháng này');
    expect(hero()).toHaveTextContent(/450\.000/);
    expect(tile('Số đơn')).toHaveTextContent('1');
    expect(tile('Hoàn tiền')).toHaveTextContent('900k');
  });

  it('says which calendar months the change compares, whatever the range total is', async () => {
    const { user } = renderDashboard();
    await screen.findByText('Chi tiêu ròng');

    await user.selectOptions(screen.getByRole('combobox', { name: 'Khoảng thời gian' }), 'Năm nay');
    expect(hero()).toHaveTextContent(/750\.000/);
    expect(screen.getByTestId('month-change')).toHaveTextContent('Tháng 10/2026, đến ngày 24: 450.000 ₫ · ↑ 50% so với cùng kỳ tháng 9/2026');

    // The comparison follows the range's last month: September, which is over, against all of August.
    await user.selectOptions(screen.getByRole('combobox', { name: 'Khoảng thời gian' }), 'Tháng trước');
    expect(hero()).toHaveTextContent(/300\.000/);
    expect(screen.getByTestId('month-change')).toHaveTextContent('Tháng 9/2026: 300.000 ₫ · Chưa có dữ liệu tháng 8/2026');
  });

  it('filters by a chosen year, offering the years that have orders', async () => {
    const { user } = renderDashboard();
    await screen.findByText('Chi tiêu ròng');

    await user.selectOptions(screen.getByRole('combobox', { name: 'Khoảng thời gian' }), 'Theo năm');
    const year = screen.getByRole('combobox', { name: 'Năm' });
    expect(within(year).getAllByRole('option').map(o => o.textContent)).toEqual(['2026', '2025']);
    expect(hero()).toHaveTextContent(/750\.000/); // defaults to the latest year

    await user.selectOptions(year, '2025');
    expect(hero()).toHaveTextContent(/550\.000/);
  });

  it('filters by a chosen month of a year', async () => {
    const { user } = renderDashboard();
    await screen.findByText('Chi tiêu ròng');

    await user.selectOptions(screen.getByRole('combobox', { name: 'Khoảng thời gian' }), 'Theo tháng');
    expect(hero()).toHaveTextContent(/450\.000/); // this month

    await user.selectOptions(screen.getByRole('combobox', { name: 'Tháng' }), 'Tháng 9');
    expect(hero()).toHaveTextContent(/300\.000/);
  });

  it('offers the last 7 days', async () => {
    const { user } = renderDashboard();
    await screen.findByText('Chi tiêu ròng');

    await user.selectOptions(screen.getByRole('combobox', { name: 'Khoảng thời gian' }), '7 ngày qua');
    expect(screen.getByText('Không có đơn hàng trong khoảng này')).toBeInTheDocument(); // newest order is 3 Oct
  });

  it('accepts a custom range', async () => {
    const { user } = renderDashboard();
    await screen.findByText('Chi tiêu ròng');

    await user.selectOptions(screen.getByRole('combobox', { name: 'Khoảng thời gian' }), 'Tùy chỉnh');
    await user.type(screen.getByLabelText('Từ ngày'), '2026-09-01');
    await user.type(screen.getByLabelText('Đến ngày'), '2026-09-30');

    expect(hero()).toHaveTextContent(/300\.000/);
  });

  it('is kept when switching tabs', async () => {
    const { user } = renderDashboard();
    await screen.findByText('Chi tiêu ròng');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Khoảng thời gian' }), 'Năm nay');

    await user.click(screen.getByRole('tab', { name: 'Đơn hàng' }));
    await user.click(screen.getByRole('tab', { name: 'Tổng quan' }));

    expect(screen.getByRole('combobox', { name: 'Khoảng thời gian' })).toHaveDisplayValue('Năm nay');
    expect(hero()).toHaveTextContent(/750\.000/);
  });

  it('explains an empty range and offers to see everything again', async () => {
    const { user } = renderDashboard();
    await screen.findByText('Chi tiêu ròng');

    await user.selectOptions(screen.getByRole('combobox', { name: 'Khoảng thời gian' }), 'Tùy chỉnh');
    await user.type(screen.getByLabelText('Từ ngày'), '2030-01-01');
    expect(screen.getByText('Không có đơn hàng trong khoảng này')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Xem tất cả' }));
    expect(hero()).toHaveTextContent(/1\.300\.000/);
    expect(screen.getByRole('combobox', { name: 'Khoảng thời gian' })).toHaveDisplayValue('Tất cả');
  });
});

describe('tab', () => {
  it('starts on Tổng quan and switches to the Phân tích and Đơn hàng screens', async () => {
    const { user } = renderDashboard();
    await screen.findByText('Chi tiêu ròng');

    expect(screen.getByRole('tab', { name: 'Tổng quan' })).toHaveAttribute('aria-selected', 'true');

    await user.click(screen.getByRole('tab', { name: 'Phân tích' }));
    expect(screen.getByRole('tab', { name: 'Phân tích' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tabpanel')).toHaveTextContent('Thói quen mua sắm');
    expect(screen.queryByText('Chi tiêu ròng')).not.toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Đơn hàng' }));
    expect(screen.getByRole('searchbox', { name: 'Tìm kiếm đơn hàng' })).toBeInTheDocument();
  });

  it('moves between tabs with the arrow keys', async () => {
    const { user } = renderDashboard();
    await screen.findByText('Chi tiêu ròng');

    screen.getByRole('tab', { name: 'Tổng quan' }).focus();
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('tab', { name: 'Phân tích' })).toHaveFocus();
    expect(screen.getByRole('tab', { name: 'Phân tích' })).toHaveAttribute('aria-selected', 'true');

    await user.keyboard('{End}');
    expect(screen.getByRole('tab', { name: 'Đơn hàng' })).toHaveFocus();
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('tab', { name: 'Tổng quan' })).toHaveFocus();
  });
});

describe('bảng bên', () => {
  it('offers a full tab only inside the side panel', async () => {
    const openInTab = vi.fn();
    const { user } = renderDashboard(makeHost({ inSidePanel: vi.fn().mockResolvedValue(true), openInTab }));

    await user.click(await screen.findByRole('button', { name: 'Mở toàn màn hình' }));
    expect(openInTab).toHaveBeenCalledOnce();
  });

  it('reports when opening the full tab fails instead of leaving a rejected promise', async () => {
    const openInTab = vi.fn().mockRejectedValue(new Error('tab denied'));
    const { user } = renderDashboard(makeHost({ inSidePanel: vi.fn().mockResolvedValue(true), openInTab }));

    await user.click(await screen.findByRole('button', { name: 'Mở toàn màn hình' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Hãy thử lại.');
  });

  it('shows no full-tab button in a tab', async () => {
    renderDashboard(makeHost({ inSidePanel: vi.fn().mockResolvedValue(false), openInTab: vi.fn() }));

    expect(await screen.findByText('Chi tiêu ròng')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Mở toàn màn hình' })).not.toBeInTheDocument();
  });
});

describe('tải dữ liệu', () => {
  it('shows a skeleton while the cache loads', () => {
    renderDashboard(makeHost({ loadCached: vi.fn(() => new Promise<OrderData | null>(() => {})) }));

    expect(screen.getByRole('status', { name: 'Đang tải dữ liệu' })).toBeInTheDocument();
    expect(screen.queryByText('Chi tiêu ròng')).not.toBeInTheDocument();
  });

  it('also explains a stalled launch before a scan starts', async () => {
    vi.useFakeTimers();
    try {
      const host = makeHost({ launch: new Promise(() => {}) });
      renderDashboard(host);
      await act(() => vi.advanceTimersByTimeAsync(30_000));
      expect(screen.getByText('Mở dữ liệu lâu hơn dự kiến')).toBeVisible();
      expect(host.refresh).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('reports scan progress with the number of orders fetched', async () => {
    let report!: (n: number) => void;
    const host = makeHost({
      scanOnOpen: true,
      refresh: vi.fn((onProgress: (n: number) => void) => {
        report = onProgress;
        return new Promise<{ data: OrderData; added: number }>(() => {});
      }),
    });
    renderDashboard(host);

    expect(await screen.findByText('Đang kết nối với Shopee...')).toBeInTheDocument();
    act(() => report(120));
    expect(screen.getByText('Đã tải 120 đơn hàng...')).toBeInTheDocument();
  });

  it('warns when Shopee stops responding for a while', async () => {
    vi.useFakeTimers();
    try {
      renderDashboard(makeHost({ scanOnOpen: true, refresh: vi.fn(() => new Promise<{ data: OrderData; added: number }>(() => {})) }));
      expect(screen.queryByText(/Vẫn đang chờ Shopee/)).not.toBeInTheDocument();

      await act(() => vi.advanceTimersByTimeAsync(30_000));
      expect(screen.getByText(/Vẫn đang chờ Shopee/)).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps the scan in the panel, stops immediately and ignores late results on retry', async () => {
    let finish!: (value: { data: OrderData; added: number }) => void;
    let retry!: (value: { data: OrderData; added: number }) => void;
    const refresh = vi.fn<DashboardHost['refresh']>()
      .mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }))
      .mockImplementationOnce(() => new Promise(resolve => { retry = resolve; }));
    const openInTab = vi.fn();
    const { user } = renderDashboard(makeHost({ scanOnOpen: true, refresh, inSidePanel: async () => true, openInTab }));
    const expand = await screen.findByRole('button', { name: 'Mở toàn màn hình' });
    expect(expand).toBeDisabled();
    expect(expand).toHaveAccessibleDescription(/sau khi quét xong/);
    expect(screen.queryByRole('tablist')).toBeNull();
    expect(screen.getByRole('progressbar')).not.toHaveAttribute('aria-valuenow');
    await user.click(expand);
    expect(openInTab).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Dừng quét' }));
    expect(refresh.mock.calls[0][2]?.aborted).toBe(true);
    expect(screen.getByText('Đã dừng quét')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Quét lại từ đầu' }));
    expect(refresh.mock.calls[1][2]?.aborted).toBe(false);
    await act(async () => {
      refresh.mock.calls[1][0](20);
      refresh.mock.calls[0][0](99);
      finish({ data: DATA, added: 1 });
    });
    expect(screen.getByText('Đã tải 20 đơn hàng...')).toBeVisible();
    expect(screen.queryByTestId('net-spend')).toBeNull();
    act(() => refresh.mock.calls[1][3]?.());
    expect(screen.queryByRole('button', { name: 'Dừng quét' })).toBeNull();
    expect(screen.getByText('Đang lưu kết quả…')).toBeVisible();
    await act(async () => retry({ data: DATA, added: 1 }));
    expect(hero()).toBeVisible();
    expect(screen.getByRole('button', { name: 'Mở toàn màn hình' })).toBeEnabled();
  });

  it('shows elapsed time and slow refresh above saved data, then allows stopping with the keyboard', async () => {
    const refresh = vi.fn<DashboardHost['refresh']>(() => new Promise(() => {}));
    const { user } = renderDashboard(makeHost({ refresh }));
    await screen.findByTestId('net-spend');
    vi.useFakeTimers();
    try {
      fireEvent.click(screen.getByRole('button', { name: 'Làm mới' }));
      await act(() => vi.advanceTimersByTimeAsync(30_000));
      expect(screen.getByText('00:30')).toBeVisible();
      expect(screen.getByText(/Vẫn đang chờ Shopee/)).toBeVisible();
      act(() => refresh.mock.calls[0][0](42));
      expect(screen.queryByText(/Vẫn đang chờ Shopee/)).toBeNull();
    } finally {
      vi.useRealTimers();
    }
    screen.getByRole('button', { name: 'Dừng quét' }).focus();
    await user.keyboard('{Enter}');
    expect(refresh.mock.calls[0][2]?.aborted).toBe(true);
    expect(screen.getByRole('button', { name: 'Làm mới' })).toBeEnabled();
    expect(hero()).toHaveTextContent(/1\.300\.000/);
    expect(screen.getByText(/Đã dừng quét/)).toBeVisible();
  });

  it('identifies the cached account and gives Vietnamese guidance when the new scan fails', async () => {
    renderDashboard(makeHost({
      scanOnOpen: true,
      refresh: vi.fn().mockRejectedValue(new Error('Failed to fetch orders (HTTP 503)')),
      loadCached: async () => makeData(ORDERS, { user: { username: 'saved_user', avatar: '' } }),
    }));
    expect(await screen.findByText(/Đang xem dữ liệu đã lưu · saved_user/)).toBeVisible();
    expect(screen.getByRole('status')).toHaveTextContent(/Hãy thử lại sau/);
  });

  it('aborts an unfinished scan on unmount', () => {
    const refresh = vi.fn<DashboardHost['refresh']>(() => new Promise(() => {}));
    const { unmount } = renderDashboard(makeHost({ scanOnOpen: true, refresh }));
    unmount();
    expect(refresh.mock.calls[0][2]?.aborted).toBe(true);
  });

  it('opens straight into a scan when launched from the popup', async () => {
    const host = makeHost({ scanOnOpen: true });
    renderDashboard(host);

    expect(await screen.findByText('Chi tiêu ròng')).toBeInTheDocument();
    expect(host.refresh).toHaveBeenCalledOnce();
    expect(host.loadCached).not.toHaveBeenCalled();
  });

  it('runs an asynchronously claimed popup scan once instead of first loading the cache', async () => {
    const host = makeHost({ launch: Promise.resolve('scan') });
    renderDashboard(host);

    expect(await screen.findByText('Chi tiêu ròng')).toBeInTheDocument();
    expect(host.refresh).toHaveBeenCalledOnce();
    expect(host.loadCached).not.toHaveBeenCalled();
  });

  it('keeps history available with a retry message when a popup request cannot be claimed', async () => {
    const host = makeHost({ launch: Promise.resolve('failed') });
    renderDashboard(host);
    await screen.findByTestId('net-spend');
    expect(screen.getByText(/Không đọc được yêu cầu từ tiện ích/)).toBeVisible();
    expect(host.refresh).not.toHaveBeenCalled();
  });

  it('opens the share dialog from a claimed request without starting a scan', async () => {
    const host = makeHost({ launch: Promise.resolve('share') });
    renderDashboard(host);

    expect(await screen.findByRole('dialog', { name: 'Tạo ảnh khoe' })).toBeInTheDocument();
    expect(host.refresh).not.toHaveBeenCalled();
    expect(host.loadCached).toHaveBeenCalledOnce();
  });

  it.each([
    { scanOnOpen: true, hasOrders: false },
    { scanOnOpen: true, hasOrders: true },
    { scanOnOpen: false, hasOrders: true },
  ])('isolates accounts on scan (initial: $scanOnOpen, has orders: $hasOrders)', async ({ scanOnOpen, hasOrders }) => {
    const previous = makeData([makeOrder('2026-09-01T10:00:00', { orderId: 'A_ONLY', subTotal: 450_000 })], {
      user: { username: 'account_A', avatar: '' },
    });
    const fresh = makeData(hasOrders ? [makeOrder('2026-10-01T10:00:00', { orderId: 'B_ONLY', subTotal: 150_000 })] : [], {
      user: { username: 'account_B', avatar: '' },
    });
    let stored = previous;
    const metadata: Record<string, unknown> = {};
    vi.stubGlobal('chrome', {
      tabs: { get: async (id: number) => ({ id, url: 'https://shopee.vn/user/purchase' }) },
      storage: { local: {
        get: async () => ({ ...metadata, [STORAGE_KEYS.STATS]: stored }),
        set: async (value: Record<string, unknown>) => {
          Object.assign(metadata, value);
          if (STORAGE_KEYS.STATS in value) stored = value[STORAGE_KEYS.STATS] as OrderData;
        },
      } },
      runtime: { onMessage: { addListener: vi.fn(), removeListener: vi.fn() } },
      scripting: { executeScript: async ({ files }: { files?: string[] }) => files?.[0] === 'content.js' ? [{ result: { success: true, data: fresh } }] : [] },
    });
    try {
      const sourceHost = { ...(await loadChromeHost(123)), launch: undefined, scanOnOpen };
      const { user } = renderDashboard(sourceHost);
      if (!scanOnOpen) {
        expect(await screen.findByTestId('net-spend')).toHaveTextContent(/450\.000/);
        await user.click(screen.getByRole('button', { name: 'Làm mới' }));
      }
      const warning = within(await screen.findByRole('alertdialog', { name: 'Tài khoản Shopee khác' }));
      expect(warning.queryByRole('button', { name: /hợp nhất/ })).toBeNull();
      expect(stored).toBe(previous);
      await user.click(warning.getByRole('button', { name: 'Thay thế lịch sử' }));
      if (hasOrders) {
        await waitFor(() => expect(hero()).toHaveTextContent(/150\.000/));
      } else {
        expect(await screen.findByText('Chưa có đơn hàng nào')).toBeInTheDocument();
      }
      expect(stored.orders.map(o => o.orderId)).toEqual(hasOrders ? ['B_ONLY'] : []);
      expect(stored.user?.username).toBe('account_B');

      if (hasOrders) {
        fresh.orders = [];
        await user.click(screen.getByRole('button', { name: 'Làm mới' }));
        await screen.findByText('Không có đơn hàng mới');
        expect(hero()).toHaveTextContent(/150\.000/);
        expect(stored.orders.map(o => o.orderId)).toEqual(['B_ONLY']);
      }
    } finally {
      vi.unstubAllGlobals();
      history.replaceState(null, '', '/');
    }
  });

  it.each(['close', 'merge', 'replace'] as const)('waits for a decision when identities are incomparable (%s)', async choice => {
    const previous = makeData([makeOrder(null, { orderId: 'OLD' })], { user: { username: 'old', avatar: '', uid: '1' } });
    const fresh = makeData([makeOrder(null, { orderId: 'NEW' })], { user: null });
    const refresh = vi.fn<DashboardHost['refresh']>(async (_, decide) => {
      const decision = await decide!({ reason: 'unknown', saved: 'old' });
      if (decision === 'cancel') throw new Error('Cancelled');
      return { data: decision === 'merge' ? makeData([...previous.orders, ...fresh.orders]) : fresh, added: 1 };
    });
    const { user } = renderDashboard(makeHost({ refresh, loadCached: async () => previous }));
    await screen.findByTestId('net-spend');
    await user.click(screen.getByRole('button', { name: 'Làm mới' }));
    const dialog = within(await screen.findByRole('alertdialog', { name: 'Chưa xác định được tài khoản' }));
    expect(dialog.getByRole('button', { name: 'Huỷ' })).toHaveFocus();
    if (choice === 'close') await user.keyboard('{Escape}');
    else await user.click(dialog.getByRole('button', { name: choice === 'merge' ? /hợp nhất/ : 'Thay thế lịch sử' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(hero()).toHaveTextContent(choice === 'merge' ? /200\.000/ : /100\.000/);
    expect(screen.queryByTestId('account') !== null).toBe(choice === 'close');
  });

  it('hides the account, chart and share dialog in the previous window until a deliberate reopen', async () => {
    let changed!: () => void;
    const openSaved = vi.fn();
    const unsubscribe = vi.fn();
    const refresh = vi.fn(() => new Promise<never>(() => {}));
    const { user, unmount } = renderDashboard(makeHost({
      loadCached: async () => ({ ...DATA, user: { username: 'old-account', avatar: '' } }),
      refresh, openSaved,
      onAccountReplaced: listener => { changed = listener; return unsubscribe; },
    }));
    await screen.findByTestId('account');
    await user.click(screen.getByRole('button', { name: 'Làm mới' }));
    await user.click(screen.getByRole('button', { name: 'Tạo ảnh khoe' }));
    expect(screen.getByRole('dialog')).toBeVisible();
    act(() => changed());
    expect(screen.getByText('Tài khoản đã thay đổi')).toBeVisible();
    expect(screen.queryByTestId('account')).toBeNull();
    expect(screen.queryByTestId('net-spend')).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(openSaved).not.toHaveBeenCalled();
    expect(refresh.mock.calls[0][2].aborted).toBe(true);
    await user.click(screen.getByRole('button', { name: 'Xem dữ liệu mới' }));
    expect(openSaved).toHaveBeenCalledOnce();
    unmount();
    expect(unsubscribe).toHaveBeenCalledOnce();
  });

  it('explains when there are no orders yet and can fetch them', async () => {
    const host = makeHost({ loadCached: vi.fn().mockResolvedValue(null) });
    const { user } = renderDashboard(host);

    expect(await screen.findByText('Chưa có đơn hàng nào')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Lấy dữ liệu' }));

    expect(await screen.findByText('Chi tiêu ròng')).toBeInTheDocument();
    expect(host.refresh).toHaveBeenCalledOnce();
  });

  it('shows the failure with a retry that recovers', async () => {
    const refresh = vi
      .fn()
      .mockRejectedValueOnce(new Error('Không tìm thấy tab Shopee'))
      .mockResolvedValueOnce({ data: DATA, added: 4 });
    const { user } = renderDashboard(makeHost({ scanOnOpen: true, refresh, loadCached: vi.fn().mockResolvedValue(null) }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Không tìm thấy tab Shopee');
    await user.click(screen.getByRole('button', { name: 'Thử lại' }));

    expect(await screen.findByText('Chi tiêu ròng')).toBeInTheDocument();
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it('shows the saved orders when the opening scan fails', async () => {
    const refresh = vi.fn().mockRejectedValue(new Error('Không tìm thấy tab Shopee'));
    renderDashboard(makeHost({ scanOnOpen: true, refresh }));

    expect(await screen.findByText('Chi tiêu ròng')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Không tìm thấy tab Shopee');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('shows an error when the cache cannot be read', async () => {
    renderDashboard(makeHost({ loadCached: vi.fn().mockRejectedValue(new Error('storage lỗi')) }));
    expect(await screen.findByRole('alert')).toHaveTextContent('storage lỗi');
  });
});

describe('làm mới', () => {
  it('gives saved dashboards a way to reconnect instead of starting a scan without a source', async () => {
    const host = makeHost({ hasSource: false });
    const { user } = renderDashboard(host);
    await user.click(await screen.findByRole('button', { name: 'Cách cập nhật' }));
    expect(screen.getByRole('link', { name: 'Mở Shopee' })).toHaveAttribute('href', 'https://shopee.vn');
    expect(screen.queryByRole('button', { name: 'Làm mới' })).toBeNull();
    expect(host.refresh).not.toHaveBeenCalled();
  });

  it('shows when the data was updated', async () => {
    renderDashboard();
    expect(await screen.findByText('Cập nhật: 2 giờ trước')).toBeInTheDocument();
  });

  it('refreshes in place, says how many orders are new and keeps the screen', async () => {
    const fresh = makeData([...ORDERS, makeOrder('2026-10-20T10:00:00', { subTotal: 50_000 })], { cachedAt: NOW.toISOString() });
    const refresh = vi.fn().mockResolvedValue({ data: fresh, added: 1 });
    const { user } = renderDashboard(makeHost({ refresh }));
    await screen.findByText('Chi tiêu ròng');

    await user.click(screen.getByRole('button', { name: 'Làm mới' }));

    expect(await screen.findByText('Đã thêm 1 đơn hàng mới')).toBeInTheDocument();
    expect(hero()).toHaveTextContent(/1\.350\.000/);
    expect(screen.getByText('Cập nhật: vừa xong')).toBeInTheDocument();
  });

  it('keeps the data and reports the error when a refresh fails', async () => {
    const refresh = vi.fn().mockRejectedValue(new Error('mất mạng'));
    const { user } = renderDashboard(makeHost({ refresh }));
    await screen.findByText('Chi tiêu ròng');

    await user.click(screen.getByRole('button', { name: 'Làm mới' }));

    expect(await screen.findByText('Lỗi cập nhật: mất mạng')).toBeInTheDocument();
    expect(hero()).toHaveTextContent(/1\.300\.000/);
    expect(screen.getByRole('button', { name: 'Làm mới' })).toBeEnabled();
  });
});

describe('giao diện sáng/tối', () => {
  it('switches to Dark from the top bar and remembers it', async () => {
    const { user } = renderDashboard();
    await screen.findByText('Chi tiêu ròng');

    await user.click(screen.getByRole('radio', { name: 'Tối' }));

    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(localStorage.getItem('shopeestatx-color-mode')).toBe('dark');
  });

});
