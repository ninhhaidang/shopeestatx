import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import { Privacy } from '../src/privacy/Privacy';
import { renderSurface } from './support/render';
import { mockColorScheme } from './support/match-media';

beforeEach(() => {
  localStorage.clear();
  delete document.documentElement.dataset.theme;
  mockColorScheme('light');
});

describe('Privacy', () => {
  it('shows the title, brand and last-updated date', () => {
    renderSurface(<Privacy />);

    expect(screen.getByRole('heading', { level: 1, name: 'Chính sách bảo mật' })).toBeInTheDocument();
    expect(screen.getByText(/Cập nhật lần cuối: 27\/12\/2026/)).toBeInTheDocument();
    expect(screen.getByText('Privacy Policy')).toBeInTheDocument();
  });

  it('keeps all seven numbered sections in order', () => {
    renderSurface(<Privacy />);

    const headings = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    expect(headings).toEqual([
      '1. Tổng quan (Overview)',
      '2. Dữ liệu và mục đích sử dụng (Data and purpose)',
      '3. Quyền truy cập và lý do (Permissions)',
      '4. Xuất và chia sẻ dữ liệu (Exports and sharing)',
      '5. Lưu trữ, thay thế và xoá (Storage and deletion)',
      '6. Tính độc lập (Independence)',
      '7. Liên hệ (Contact)',
    ]);
  });

  it('lists the four permissions, each paired with its reason', () => {
    renderSurface(<Privacy />);

    const terms = screen.getAllByRole('term');
    expect(terms.map((dt) => dt.textContent)).toEqual(['storage', 'scripting', 'sidePanel', 'https://shopee.vn/*']);
    expect(terms[1].nextElementSibling).toHaveTextContent(/Chạy mã đóng gói sẵn trên tab Shopee/);
  });

  it('explains account changes, uncertain identity and retention of exported copies', () => {
    renderSurface(<Privacy />);
    const storage = screen.getByRole('region', { name: /Lưu trữ, thay thế/ });
    expect(storage).toHaveTextContent('giữ các đơn cũ');
    expect(storage).toHaveTextContent('chỉ thay thế lịch sử khi bạn xác nhận');
    expect(storage).toHaveTextContent('Cùng tài khoản – hợp nhất');
    expect(storage).toHaveTextContent('Huỷ hoặc đóng hộp thoại sẽ giữ nguyên lịch sử');
    expect(storage).toHaveTextContent('tự xoá các tệp');
  });

  it('describes the optional account on images and what happens to earlier copies', () => {
    renderSurface(<Privacy />);
    const sharing = screen.getByRole('region', { name: /Xuất và chia sẻ/ });
    expect(sharing).toHaveTextContent('mặc định là «Ẩn»');
    expect(sharing).toHaveTextContent('Ảnh và tên');
    expect(sharing).toHaveTextContent('chỉ nhớ mẫu và tỉ lệ ảnh');
    expect(sharing).toHaveTextContent('luôn ẩn tài khoản khi lưu nhanh');
    expect(sharing).toHaveTextContent('không thay đổi ảnh đã lưu hoặc đã sao chép');
    expect(sharing).toHaveTextContent('không tự đăng ảnh');
    expect(sharing).toHaveTextContent('including the Limited Use requirements');
  });

  it('matches every policy section in the public Markdown, including the permission reasons', () => {
    const policy = readFileSync('privacy.md', 'utf8').split('\n---\n')[0];
    const sections = policy.split(/^## /m).slice(1);
    renderSurface(<Privacy />);
    const rendered = screen.getAllByRole('region');
    expect(rendered).toHaveLength(sections.length);
    for (const [index, section] of sections.entries()) {
      const words = section
        .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
        .replace(/^\| --- .*$/gm, '')
        .replace(/^- /gm, '')
        .replace(/\*\*|^\*|\*$/gm, '')
        .replace(/[`|\s]/g, '');
      const copy = rendered[index].cloneNode(true) as HTMLElement;
      copy.querySelector(':scope > [aria-hidden="true"]')?.remove();
      expect(copy.textContent?.replace(/\s/g, '')).toBe(words);
    }
  });

  it('links to the GitHub issues and profile', () => {
    renderSurface(<Privacy />);

    expect(screen.getByRole('link', { name: 'github.com/ninhhaidang/shopeestatx/issues' })).toHaveAttribute(
      'href',
      'https://github.com/ninhhaidang/shopeestatx/issues',
    );
    expect(screen.getByRole('link', { name: 'github.com/ninhhaidang' })).toHaveAttribute('href', 'https://github.com/ninhhaidang');
    expect(screen.getByRole('link', { name: 'GitHub' })).toHaveAttribute('href', 'https://github.com/ninhhaidang/shopeestatx');
  });

  it('switches to Dark and remembers it', async () => {
    const { user } = renderSurface(<Privacy />);

    await user.click(screen.getByRole('radio', { name: 'Tối' }));
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(localStorage.getItem('shopeestatx-color-mode')).toBe('dark');
  });
});
