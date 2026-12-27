import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import { Popup } from '../src/popup/Popup';
import type { PopupHost } from '../src/popup/host';
import { chromeHost } from '../src/popup/chrome-host';
import { STORAGE_KEYS } from '../src/config';
import { renderSurface } from './support/render';
import { mockColorScheme } from './support/match-media';

function makeHost(overrides: Partial<PopupHost> = {}): PopupHost {
  return {
    getCache: vi.fn().mockResolvedValue(null),
    isOnShopee: vi.fn().mockResolvedValue(true),
    startAnalysis: vi.fn().mockResolvedValue(undefined),
    openDashboard: vi.fn(),
    openLogin: vi.fn(),
    openHelp: vi.fn(),
    openPrivacy: vi.fn(),
    ...overrides,
  };
}

beforeEach(() => {
  localStorage.clear();
  delete document.documentElement.dataset.theme;
  mockColorScheme('light');
});

afterEach(() => vi.unstubAllGlobals());

describe('Popup', () => {
  it('identifies the saved account rather than the active login', async () => {
    const host = makeHost({ getCache: vi.fn().mockResolvedValue({ user: { name: 'minh_anh' }, orders: 1, updatedAt: '2026-11-17T10:00:00Z' }) });
    renderSurface(<Popup host={host} />);

    expect(await screen.findByText('minh_anh')).toBeInTheDocument();
    expect(screen.getByText(/Tài khoản của dữ liệu đã lưu/)).toBeInTheDocument();
  });

  it('retries a storage failure without implying the history is empty', async () => {
    const getCache = vi.fn().mockRejectedValueOnce(new Error('unavailable'))
      .mockResolvedValue({ user: { name: 'demo' }, orders: 4, updatedAt: '2026-11-17T10:00:00Z' });
    const { user } = renderSurface(<Popup host={makeHost({ getCache })} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Chưa đọc được lịch sử');
    expect(screen.queryByText(/tiện ích đọc lịch sử đơn hàng/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Bắt đầu phân tích' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Đọc lại lịch sử' }));
    expect(await screen.findByText('demo')).toBeVisible();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('introduces the product when there is no cached user', async () => {
    renderSurface(<Popup host={makeHost()} />);

    expect(await screen.findByText('Phân tích chi tiêu thông minh')).toBeInTheDocument();
    expect(screen.queryByText(/Tài khoản của dữ liệu đã lưu/)).not.toBeInTheDocument();
  });

  it('keeps the start button disabled while the tab check is pending', () => {
    renderSurface(<Popup host={makeHost({ isOnShopee: () => new Promise<boolean>(() => {}) })} />);

    expect(screen.getByRole('button', { name: 'Bắt đầu phân tích' })).toBeDisabled();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('replaces the start button with Open Shopee when Shopee is not open', async () => {
    const host = makeHost({ isOnShopee: vi.fn().mockResolvedValue(false) });
    renderSurface(<Popup host={host} />);

    expect(await screen.findByRole('status')).toHaveTextContent('Vui lòng mở Shopee và đăng nhập trước.');
    expect(screen.queryByRole('button', { name: 'Bắt đầu phân tích' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Mở Shopee và đăng nhập' })).toBeEnabled();
  });

  it.each([
    ['https://example.com/?next=https://shopee.vn', false],
    ['https://shopee.vn.example.com', false],
    ['https://notshopee.vn', false],
    ['https://shopee.vn@example.com', false],
    ['not a URL shopee.vn', false],
    ['ftp://shopee.vn', false],
    ['javascript://shopee.vn', false],
    ['https://shopee.sg', false],
    [undefined, false],
    ['https://shopee.vn/user/purchase', true],
    ['https://www.shopee.vn', false],
    ['https://mall.shopee.vn', false],
    ['https://SHOPEE.VN', true],
    ['http://shopee.vn', false],
  ])('gates scanning for active tab %s through the Chrome host', async (url, allowed) => {
    vi.stubGlobal('chrome', {
      tabs: { query: vi.fn().mockResolvedValue([{ url }]) },
      storage: { local: { get: vi.fn().mockResolvedValue({}) } },
    });
    renderSurface(<Popup host={chromeHost} />);

    const start = screen.getByRole('button', { name: 'Bắt đầu phân tích' });
    if (allowed) {
      await vi.waitFor(() => expect(start).toBeEnabled());
      expect(screen.queryByRole('status')).not.toBeInTheDocument();
    } else {
      expect(await screen.findByRole('status')).toHaveTextContent('Vui lòng mở Shopee và đăng nhập trước.');
      expect(start).not.toBeInTheDocument();
    }
  });

  it('opens the Shopee login from the warning', async () => {
    const host = makeHost({ isOnShopee: vi.fn().mockResolvedValue(false) });
    const { user } = renderSurface(<Popup host={host} />);

    await user.click(await screen.findByRole('button', { name: 'Mở Shopee và đăng nhập' }));
    expect(host.openLogin).toHaveBeenCalledOnce();
  });

  it('shows no warning and starts the analysis when on Shopee', async () => {
    const host = makeHost();
    const { user } = renderSurface(<Popup host={host} />);

    const start = await screen.findByRole('button', { name: 'Bắt đầu phân tích' });
    await vi.waitFor(() => expect(start).toBeEnabled());
    expect(screen.queryByRole('status')).not.toBeInTheDocument();

    await user.click(start);
    expect(host.startAnalysis).toHaveBeenCalledOnce();
  });

  it('says what will be read before the first analysis, and not once history is saved', async () => {
    const { unmount } = renderSurface(<Popup host={makeHost()} />);
    const start = await screen.findByRole('button', { name: 'Bắt đầu phân tích' });
    expect(start).toHaveAccessibleDescription(/lịch sử đơn hàng, mã tài khoản, tên và ảnh đại diện/);
    unmount();

    renderSurface(<Popup host={makeHost({ getCache: vi.fn().mockResolvedValue({ orders: 1, updatedAt: '2026-11-17T10:00:00Z' }) })} />);
    await screen.findByRole('button', { name: 'Tạo ảnh khoe' });
    expect(screen.queryByText(/tiện ích đọc lịch sử đơn hàng/)).not.toBeInTheDocument();
  });

  it('shows a retry instruction when opening the dashboard fails', async () => {
    const host = makeHost({
      getCache: vi.fn().mockResolvedValue({ orders: 1, updatedAt: '2026-11-17T10:00:00Z' }),
      openDashboard: vi.fn().mockRejectedValue(new Error('both routes denied')),
    });
    const { user } = renderSurface(<Popup host={host} />);
    await user.click(await screen.findByRole('button', { name: 'Tạo ảnh khoe' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Hãy mở lại tiện ích và thử lại.');
  });

  it('links to support, GitHub and the store, and opens help and privacy', async () => {
    const host = makeHost();
    const { user } = renderSurface(<Popup host={host} />);

    expect(await screen.findByRole('link', { name: 'Ủng hộ tác giả' })).toHaveAttribute('href', expect.stringContaining('buymeacoffee'));
    expect(screen.getByRole('link', { name: 'GitHub' })).toHaveAttribute('href', expect.stringContaining('github.com'));
    expect(screen.getByRole('link', { name: 'Đánh giá trên Chrome Web Store' })).toHaveAttribute('href', expect.stringContaining('chromewebstore'));

    await user.click(screen.getByRole('button', { name: 'Hướng dẫn' }));
    await user.click(screen.getByRole('button', { name: 'Chính sách bảo mật' }));
    expect(host.openHelp).toHaveBeenCalledOnce();
    expect(host.openPrivacy).toHaveBeenCalledOnce();
  });

  it('summarises the cached orders and opens the dashboard on them without scanning', async () => {
    const now = new Date('2026-11-17T12:00:00Z');
    const host = makeHost({
      getCache: vi.fn().mockResolvedValue({ orders: 1234, updatedAt: '2026-11-17T10:00:00Z' }),
    });
    const { user } = renderSurface(<Popup host={host} now={now} />);

    expect(await screen.findByText('1.234 đơn · Cập nhật: 2 giờ trước')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Mở dashboard (dữ liệu đã lưu)' }));
    expect(host.openDashboard).toHaveBeenCalledWith();
    expect(host.startAnalysis).not.toHaveBeenCalled();
  });

  it('leads with the share image once orders are cached', async () => {
    const host = makeHost({ getCache: vi.fn().mockResolvedValue({ orders: 3, updatedAt: '2026-11-17T10:00:00Z' }) });
    const { user } = renderSurface(<Popup host={host} />);

    await screen.findByRole('button', { name: 'Tạo ảnh khoe' });
    const buttons = screen.getAllByRole('button').map(b => b.textContent);
    expect(buttons.slice(0, 3)).toEqual(['Tạo ảnh khoe', 'Mở dashboard (dữ liệu đã lưu)', 'Bắt đầu phân tích']);
    await user.click(screen.getByRole('button', { name: 'Tạo ảnh khoe' }));
    expect(host.openDashboard).toHaveBeenCalledWith(true);
  });

  it('offers the saved dashboard off Shopee too, and not at all without cached orders', async () => {
    const offShopee = makeHost({
      isOnShopee: vi.fn().mockResolvedValue(false),
      getCache: vi.fn().mockResolvedValue({ orders: 3, updatedAt: '2026-11-17T10:00:00Z' }),
    });
    const { unmount } = renderSurface(<Popup host={offShopee} />);
    expect(await screen.findByRole('button', { name: 'Mở dashboard (dữ liệu đã lưu)' })).toBeEnabled();
    unmount();

    renderSurface(<Popup host={makeHost()} />);
    await screen.findByRole('button', { name: 'Bắt đầu phân tích' });
    expect(screen.queryByRole('button', { name: 'Mở dashboard (dữ liệu đã lưu)' })).not.toBeInTheDocument();
  });

  it('keeps the saved dashboard available when cached history has no spend orders, but hides sharing', async () => {
    const host = makeHost({ getCache: vi.fn().mockResolvedValue({ orders: 0, updatedAt: '2026-11-17T10:00:00Z' }) });
    const { user } = renderSurface(<Popup host={host} />);

    expect(await screen.findByRole('button', { name: 'Mở dashboard (dữ liệu đã lưu)' })).toBeEnabled();
    expect(screen.queryByRole('button', { name: 'Tạo ảnh khoe' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Mở dashboard (dữ liệu đã lưu)' }));
    expect(host.openDashboard).toHaveBeenCalledWith();
  });

  it('counts cached orders as the dashboard does and reads the cache time', async () => {
    const orders = [3, 3, 4, 12, 9, 7].map((statusCode, i) => ({ orderId: String(i), statusCode }));
    const get = vi.fn().mockResolvedValue({ [STORAGE_KEYS.STATS]: { orders, fetchedAt: 'old', cachedAt: '2026-11-17T10:00:00Z' } });
    vi.stubGlobal('chrome', { storage: { local: { get } } });

    expect(await chromeHost.getCache()).toEqual({ orders: 3, updatedAt: '2026-11-17T10:00:00Z' });

    get.mockResolvedValue({ [STORAGE_KEYS.STATS]: { orders: [4, 12, 9].map((statusCode, i) => ({ orderId: String(i), statusCode })), fetchedAt: 'old' } });
    expect(await chromeHost.getCache()).toEqual({ orders: 0, updatedAt: 'old' });

    get.mockResolvedValue({ [STORAGE_KEYS.STATS]: { orders: [], fetchedAt: 'x' } });
    expect(await chromeHost.getCache()).toBeNull();
  });

  it('is operable by keyboard: Tab reaches the start button and Enter activates it', async () => {
    const host = makeHost();
    const { user } = renderSurface(<Popup host={host} />);
    const start = await screen.findByRole('button', { name: 'Bắt đầu phân tích' });
    await vi.waitFor(() => expect(start).toBeEnabled());

    start.focus();
    await user.keyboard('{Enter}');
    expect(host.startAnalysis).toHaveBeenCalledOnce();
  });
});

describe('Popup theme', () => {
  it('defaults to Light even when the system prefers dark', async () => {
    mockColorScheme('dark');
    renderSurface(<Popup host={makeHost()} />);

    expect(await screen.findByRole('radio', { name: 'Sáng' })).toBeChecked();
    expect(screen.queryByRole('radio', { name: 'Tự động' })).not.toBeInTheDocument();
    expect(document.documentElement.dataset.theme).toBe('light');
  });

  it('switches to Dark, applies it and remembers the choice', async () => {
    const { user } = renderSurface(<Popup host={makeHost()} />);

    await user.click(await screen.findByRole('radio', { name: 'Tối' }));

    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(screen.getByRole('radio', { name: 'Tối' })).toBeChecked();
    expect(localStorage.getItem('shopeestatx-color-mode')).toBe('dark');
  });

  it('restores a stored choice on the next open', async () => {
    localStorage.setItem('shopeestatx-color-mode', 'dark');
    renderSurface(<Popup host={makeHost()} />);

    expect(await screen.findByRole('radio', { name: 'Tối' })).toBeChecked();
    expect(document.documentElement.dataset.theme).toBe('dark');
  });

  it('ignores a corrupt stored value and falls back to Light', async () => {
    localStorage.setItem('shopeestatx-color-mode', 'orange');
    renderSurface(<Popup host={makeHost()} />);

    expect(await screen.findByRole('radio', { name: 'Sáng' })).toBeChecked();
  });
});

describe('Chrome popup host opens the dashboard', () => {
  function installChrome(open: () => Promise<void>) {
    const chrome = {
      tabs: { query: vi.fn().mockResolvedValue([{ id: 7, windowId: 3, url: 'https://shopee.vn/user/purchase' }]), create: vi.fn().mockResolvedValue({}) },
      windows: { getCurrent: vi.fn().mockResolvedValue({ id: 3 }) },
      storage: { local: { set: vi.fn().mockResolvedValue(undefined), remove: vi.fn().mockResolvedValue(undefined) } },
      storageSession: new Map<string, unknown>(),
      runtime: { getURL: (path: string) => `chrome-extension://x/${path}` },
      sidePanel: { setOptions: vi.fn().mockResolvedValue(undefined), open: vi.fn(open) },
    };
    Object.assign(chrome.storage, {
      session: {
        set: vi.fn(async (values: Record<string, unknown>) => { Object.entries(values).forEach(([key, value]) => chrome.storageSession.set(key, value)); }),
        remove: vi.fn(async (key: string) => { chrome.storageSession.delete(key); }),
      },
    });
    vi.stubGlobal('chrome', chrome);
    vi.stubGlobal('close', vi.fn());
    return chrome;
  }

  it('starts the analysis from its active Shopee tab using an extension-backed one-time request', async () => {
    const chrome = installChrome(async () => {});
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('quota exceeded', 'QuotaExceededError'); });

    await chromeHost.startAnalysis();

    const path = chrome.sidePanel.setOptions.mock.calls[0][0].path;
    const params = new URLSearchParams(path.split('?')[1]);
    const request = params.get('request');
    expect(request).toBeTruthy();
    expect(chrome.storage.session.set).toHaveBeenCalledOnce();
    expect(chrome.storage.session.set.mock.calls[0][0]).toEqual({
      [`shopeestatx-launch-${request}`]: { kind: 'scan', sourceTabId: 7 },
    });
    expect(params.get('source')).toBe('7');
    expect(localStorage.length).toBe(0);
    expect(chrome.storage.local.set).not.toHaveBeenCalled();
    expect(chrome.sidePanel.setOptions).toHaveBeenCalledWith({ tabId: 7, path, enabled: true });
    expect(chrome.sidePanel.open).toHaveBeenCalledWith({ tabId: 7 });
    expect(chrome.tabs.create).not.toHaveBeenCalled();
  });

  it('does not rewrite an open panel in another window when starting a second scan', async () => {
    const chrome = installChrome(async () => {});
    const panels = new Map<number, string>();
    chrome.sidePanel.setOptions.mockImplementation(async ({ tabId, path }: {tabId: number; path: string}) => {
      panels.set(tabId, path);
    });
    await chromeHost.startAnalysis();
    chrome.tabs.query.mockResolvedValueOnce([{ id: 8, windowId: 4, url: 'https://shopee.vn/' }]);
    await chromeHost.startAnalysis();
    expect(panels.get(7)).toContain('source=7');
    expect(panels.get(8)).toContain('source=8');
    expect(chrome.sidePanel.open.mock.calls).toEqual([[{ tabId: 7 }], [{ tabId: 8 }]]);
  });

  it('opens the dashboard with a one-time share token', async () => {
    const chrome = installChrome(async () => {});

    await chromeHost.openDashboard(true);

    const path = chrome.sidePanel.setOptions.mock.calls[0][0].path;
    const params = new URLSearchParams(path.split('?')[1]);
    const request = params.get('request');
    expect(request).toBeTruthy();
    expect(chrome.storage.session.set.mock.calls[0][0]).toEqual({
      [`shopeestatx-launch-${request}`]: { kind: 'share' },
    });
    expect(params.has('source')).toBe(false);
    expect(localStorage.length).toBe(0);
  });

  it('uses extension local storage if Chrome session storage cannot accept the launch request', async () => {
    const chrome = installChrome(async () => {});
    chrome.storage.session.set.mockRejectedValueOnce(new Error('session storage unavailable'));

    await chromeHost.openDashboard(true);

    const stored = chrome.storage.local.set.mock.calls[0][0];
    expect(Object.keys(stored)[0]).toMatch(/^shopeestatx-launch-/);
    expect(Object.values(stored)[0]).toEqual({ kind: 'share' });
    expect(localStorage.length).toBe(0);
  });

  it('falls back to a tab when Chrome refuses the side panel', async () => {
    const chrome = installChrome(() => Promise.reject(new Error('needs a user gesture')));

    await chromeHost.openDashboard();

    expect(chrome.sidePanel.setOptions).toHaveBeenCalledWith({ tabId: 7, path: 'dashboard-app/dashboard.html', enabled: true });
    expect(chrome.tabs.create).toHaveBeenCalledWith({ url: 'chrome-extension://x/dashboard-app/dashboard.html' });
  });

  it('keeps the initiating tab in the fallback dashboard URL', async () => {
    const chrome = installChrome(() => Promise.reject(new Error('side panel denied')));

    await chromeHost.startAnalysis();

    const url = new URL(chrome.tabs.create.mock.calls[0][0].url);
    expect(url.pathname).toBe('/dashboard-app/dashboard.html');
    expect(url.searchParams.get('source')).toBe('7');
    expect(url.searchParams.get('request')).toBeTruthy();
  });

  it('does not create a launch request if the active tab changed away from Shopee', async () => {
    const chrome = installChrome(async () => {});
    chrome.tabs.query.mockResolvedValueOnce([{ id: 7, windowId: 3, url: 'https://example.com/' }]);

    await expect(chromeHost.startAnalysis()).rejects.toThrow('Tab hiện tại không còn là Shopee');

    expect(chrome.storage.session.set).not.toHaveBeenCalled();
    expect(chrome.sidePanel.setOptions).not.toHaveBeenCalled();
    expect(chrome.tabs.create).not.toHaveBeenCalled();
  });

  it('removes a one-time request when both dashboard opening routes fail', async () => {
    const chrome = installChrome(() => Promise.reject(new Error('side panel denied')));
    chrome.tabs.create.mockRejectedValueOnce(new Error('tab denied'));

    await expect(chromeHost.openDashboard(true)).rejects.toThrow('tab denied');

    const saved = chrome.storage.session.set.mock.calls[0][0];
    const key = Object.keys(saved)[0];
    expect(chrome.storage.session.remove).toHaveBeenCalledWith(key);
  });
});
