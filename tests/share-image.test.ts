import { describe, expect, it } from 'vitest';
import { drawShareImage, SHARE_RATIOS, SHARE_TEMPLATES, type ShareAccount, type ShareRatio, type ShareTemplate } from '../src/dashboard/share-image';
import type { Stats } from '../src/dashboard/stats';
import type { Tier } from '../src/dashboard/tier';

const FOOTER = ['Xem chi tiêu Shopee của bạn', 'Quét mã: ShopeeStatX trên Chrome Web Store'];

const stats: Stats = {
  netSpend: 12_345_000,
  refundTotal: 250_000,
  excludedCount: 3,
  estimatedSavings: 1_800_000,
  busiestWeekday: 6,
  busiestHour: 21,
  longestMonthStreak: 5,
  dailySpendRate: 40_000,
  topByQuantity: [{ name: 'Sản phẩm bí mật A', quantity: 9 }],
  priciest: [{ name: 'Sản phẩm bí mật B', unitPrice: 9_999_000 }],
  coverage: {
    refund: { available: 1, total: 1 },
    savings: { available: 1, total: 1 },
    products: { available: 1, total: 1 },
    dates: { available: 1, total: 1 },
  },
};
const monthly = [100_000, 0, 300_000];

/** Canvas stand-in that records every string drawn; every other drawing call is accepted and ignored. */
function draw(s: Stats, template: ShareTemplate = 'label', ratio: ShareRatio = 'square', orders = 42, year?: number, tier: Tier | null = null, account: ShareAccount | null = null) {
  const texts: string[] = [];
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (_, key) => (key === 'fillText' ? (text: string) => texts.push(text) : key === 'measureText' ? () => ({ width: 100 }) : () => ({ addColorStop: () => {} })),
    set: () => true,
  }) as unknown as CanvasRenderingContext2D;
  const canvas = { width: 0, height: 0, getContext: () => ctx } as unknown as HTMLCanvasElement;
  drawShareImage(canvas, { stats: s, monthly, orders, year, tier, account }, template, ratio);
  return { canvas, texts };
}

const normalize = (s: string) => s.replace(/[\u00a0\u202f]/g, ' ');
const combos = SHARE_TEMPLATES.flatMap(template => (Object.keys(SHARE_RATIOS) as ShareRatio[]).map(ratio => [template, ratio] as const));

describe('share image', () => {
  it.each([
    ['zero', { ...stats, refundTotal: 0, estimatedSavings: 0 }],
    ['incomplete', { ...stats, coverage: { ...stats.coverage, refund: { available: 1, total: 2 }, savings: { available: 0, total: 1 } } }],
  ] as const)('leaves %s financial figures off the image and lets Số đơn take a place', (_, s) => {
    const drawn = draw(s).texts.map(normalize);
    expect(drawn).not.toContain('Tiết kiệm ước tính');
    expect(drawn).not.toContain('Giá trị đơn hủy/trả');
    expect(drawn).not.toContain('0 ₫');
    expect(drawn).not.toContain('—');
    expect(drawn).toEqual(expect.arrayContaining(['Ngày hay nhận hàng', 'Chuỗi tháng liên tục', 'Số đơn', '42 đơn']));
    // Brand, title, hero label and amount, three figures of two strings, the store footer.
    expect(drawn).toHaveLength(12);
  });

  it('leaves date-based figures off the image when the selected period has incomplete dates', () => {
    const partial = { ...stats, coverage: { ...stats.coverage, dates: { available: 1, total: 2 } } };
    const drawn = draw(partial).texts.map(normalize);
    expect(drawn).toContain('Tiết kiệm ước tính');
    expect(drawn).toContain('Giá trị đơn hủy/trả');
    expect(drawn).not.toContain('Ngày hay nhận hàng');
    expect(drawn).not.toContain('Chuỗi tháng liên tục');
    expect(drawn).toContain('Số đơn');
  });

  it.each(combos)('%s / %s draws the brand, the net spend hero and the four headline figures, and nothing else', (template, ratio) => {
    const { texts, canvas } = draw(stats, template, ratio);
    const drawn = texts.map(normalize);

    expect(drawn).toContain('ShopeeStatX');
    expect(drawn).toContain('Chi tiêu Shopee của tôi');
    expect(drawn).toContain('Chi tiêu ròng');
    expect(drawn.some(text => text.includes('12.345.000'))).toBe(true);
    expect(drawn).toContain('Tiết kiệm ước tính');
    expect(drawn.some(text => text.includes('1.800.000'))).toBe(true);
    expect(drawn).toContain('Giá trị đơn hủy/trả');
    expect(drawn.some(text => text.includes('250.000'))).toBe(true);
    expect(drawn).toContain('Ngày hay nhận hàng');
    expect(drawn).toContain('Thứ 7');
    expect(drawn).toContain('Chuỗi tháng liên tục');
    expect(drawn).toContain('5 tháng');
    expect(drawn).toEqual(expect.arrayContaining(FOOTER));
    // No product names, prices, counts or month figures: only the fourteen strings above.
    expect(texts).toHaveLength(14);
    expect(texts.join('|')).not.toMatch(/bí mật|9\.999\.000|40\.000|300\.000/);
    expect([canvas.width, canvas.height]).toEqual(SHARE_RATIOS[ratio]);
  });

  it('draws only the hero when no figure has anything to show', () => {
    const { texts } = draw({ ...stats, refundTotal: 0, estimatedSavings: 0, busiestWeekday: null, longestMonthStreak: 0 }, 'label', 'square', 0);
    expect(texts.map(normalize)).toEqual(['ShopeeStatX', 'Chi tiêu Shopee của tôi', 'Chi tiêu ròng', '12.345.000 ₫', ...FOOTER]);
  });

  it('names the year on a year-end image', () => {
    const { texts } = draw(stats, 'label', 'square', 42, 2026);
    expect(texts.slice(0, 3)).toEqual(['ShopeeStatX', 'Tổng kết Shopee 2026', 'Chi tiêu ròng năm 2026']);
    expect(texts).not.toContain('Chi tiêu Shopee của tôi');
  });

  it.each([
    ['silver', 'Bạc'],
    ['gold', 'Vàng'],
    ['diamond', 'Kim Cương'],
  ] as const)('prints the %s tier badge in place of the title', (tier, name) => {
    const { texts } = draw(stats, 'night', 'story', 42, 2026, tier);
    expect(texts.slice(0, 3)).toEqual(['ShopeeStatX', `Thành viên ${name}`, 'Chi tiêu ròng năm 2026']);
  });

  it.each([
    ['the username', { name: 'minh.anh', avatar: false, image: null }, ['minh.anh']],
    ['the initial when the avatar picture is missing', { name: 'minh.anh', avatar: true, image: null }, ['M', 'minh.anh']],
  ] as const)('puts %s in place of the wordmark when the account is shown', (_, account, header) => {
    const { texts } = draw(stats, 'sale', 'square', 42, 2026, null, account);
    expect(texts.slice(0, header.length + 1)).toEqual([...header, 'Tổng kết Shopee 2026']);
    expect(texts).not.toContain('ShopeeStatX');
    expect(texts).toEqual(expect.arrayContaining(FOOTER));
  });

  it('draws a smaller copy for thumbnails', () => {
    const texts: string[] = [];
    const ctx = new Proxy({} as Record<string, unknown>, {
      get: (_, key) => (key === 'fillText' ? (text: string) => texts.push(text) : key === 'measureText' ? () => ({ width: 100 }) : () => ({ addColorStop: () => {} })),
      set: () => true,
    }) as unknown as CanvasRenderingContext2D;
    const canvas = { width: 0, height: 0, getContext: () => ctx } as unknown as HTMLCanvasElement;
    drawShareImage(canvas, { stats, monthly, orders: 1, tier: null }, 'cat', 'story', 0.12);
    expect([canvas.width, canvas.height]).toEqual([130, 230]);
    expect(texts).toContain('ShopeeStatX');
  });

  it('sizes the artwork for social feeds, stories and link previews', () => {
    expect(SHARE_RATIOS).toEqual({ square: [1080, 1080], portrait: [1080, 1350], story: [1080, 1920], wide: [1200, 630] });
  });
});
