import { render, screen } from '@testing-library/react';
import { createAgent } from '@ui-sdk/react/agent';
import { expect, it, vi } from 'vitest';
import { ScanStatus } from '../src/dashboard-app/ScanStatus';

it('exposes named scan progress and the stop action', async () => {
  const agent = createAgent();
  const onStop = vi.fn();
  render(<ScanStatus progress={120} saving={false} stalled={false} refreshing={false} inPanel onStop={onStop} />);
  const components = agent.snapshot().filter(entry => !entry.offPage && entry.component !== 'more');
  for (const entry of components) expect(entry.label).toBeTruthy();
  expect(components.map(entry => entry.label)).toContain('Dừng quét');
  expect(screen.getByRole('progressbar', { name: 'Đang phân tích đơn hàng' })).toBeVisible();
  const result = await agent.act({ steps: [{ ref: 'Dừng quét', action: 'press' }] });
  expect(result.ok, result.error?.message).toBe(true);
  expect(onStop).toHaveBeenCalledOnce();
});
