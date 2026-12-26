import { afterEach, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import { Dashboard } from '../src/dashboard-app/Dashboard';
import type { DashboardHost } from '../src/dashboard-app/host';
import { renderSurface } from './support/render';

const root = vi.hoisted(() => ({ render: vi.fn() }));
vi.mock('react-dom/client', () => ({ createRoot: () => root }));

const mockChrome = () => ({
  storage: {
    local: { get: vi.fn().mockResolvedValue({}), set: vi.fn().mockResolvedValue(undefined), remove: vi.fn().mockResolvedValue(undefined) },
    session: { get: vi.fn().mockResolvedValue({}), set: vi.fn().mockResolvedValue(undefined), remove: vi.fn().mockResolvedValue(undefined) },
  },
  scripting: { executeScript: vi.fn() },
  tabs: { get: vi.fn(), create: vi.fn() },
});

async function selectedHost(): Promise<DashboardHost> {
  vi.resetModules();
  await import('../src/dashboard-app/main');
  await vi.waitFor(() => expect(root.render).toHaveBeenCalled());
  const tree = root.render.mock.calls.at(-1)![0];
  return tree.props.children.props.children.props.host;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  history.replaceState(null, '', '/');
  document.body.innerHTML = '<div id="root"></div>';
  root.render.mockReset();
});

it('uses demo data when development mock mode is selected inside Chrome', async () => {
  const chrome = mockChrome();
  vi.stubGlobal('chrome', chrome);
  history.replaceState(null, '', '/dashboard-app/dashboard.html?mock=1&request=scan');

  const host = await selectedHost();
  const { mockHost } = await import('../src/dashboard-app/mock-host');

  expect(host).toBe(mockHost);
  const { user } = renderSurface(<Dashboard host={host} />);
  expect(await screen.findByText('Chi tiêu ròng')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Làm mới' }));
  expect(chrome.storage.local.get).not.toHaveBeenCalled();
  expect(chrome.storage.session.get).not.toHaveBeenCalled();
  expect(chrome.scripting.executeScript).not.toHaveBeenCalled();
  expect(chrome.storage.local.set).not.toHaveBeenCalled();
});

it('uses Chrome data in development when mock mode is not selected', async () => {
  vi.stubGlobal('chrome', mockChrome());

  const host = await selectedHost();
  const { chromeHost } = await import('../src/dashboard-app/chrome-host');

  expect(host).toBe(chromeHost);
});

it('uses demo data when Chrome APIs are absent, even without a mock flag', async () => {
  vi.stubGlobal('chrome', undefined);

  const host = await selectedHost();
  const { mockHost } = await import('../src/dashboard-app/mock-host');

  expect(host).toBe(mockHost);
});

it('ignores the mock flag in production when Chrome APIs are available', async () => {
  vi.stubEnv('DEV', false);
  vi.stubGlobal('chrome', mockChrome());
  history.replaceState(null, '', '/dashboard-app/dashboard.html?mock=1');

  const host = await selectedHost();
  const { chromeHost } = await import('../src/dashboard-app/chrome-host');

  expect(host).toBe(chromeHost);
});
