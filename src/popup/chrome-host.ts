import { getActiveDomainUrl, getLoginUrl, LAUNCH_REQUEST_PREFIX, STORAGE_KEYS } from '../config.js';
import { isExcludedOrder } from '../dashboard/order-status.js';
import type { OrderData } from '../types/index.js';
import type { PopupHost, PopupUser } from './host';
import { t } from '../i18n/index.js';

const DASHBOARD = 'dashboard-app/dashboard.html';

/** Opens the dashboard in the side panel; a tab when Chrome refuses (no user gesture left, or no side panel). */
async function openView(path: string, source?: number) {
  try {
    // Setting a global path would also navigate panels open in other windows.
    const tabId = source ?? (await chrome.tabs.query({ active: true, currentWindow: true }))[0]?.id;
    if (tabId == null) throw new Error(t('popup.sourceRequired'));
    await chrome.sidePanel.setOptions({ tabId, path, enabled: true });
    await chrome.sidePanel.open({ tabId });
  } catch {
    await chrome.tabs.create({ url: chrome.runtime.getURL(path) });
  }
}

type LaunchRequest = { kind: 'scan'; sourceTabId: number } | { kind: 'share' };

async function storeLaunchRequest(token: string, request: LaunchRequest): Promise<string> {
  const key = `${LAUNCH_REQUEST_PREFIX}${token}`;
  try {
    if (chrome.storage.session) {
      await chrome.storage.session.set({ [key]: request });
      return key;
    }
  } catch {
    // Fall through to extension local storage. Neither route depends on page localStorage.
  }
  await chrome.storage.local.set({ [key]: request });
  return key;
}

async function removeLaunchRequest(key: string): Promise<void> {
  const removals: Promise<unknown>[] = [];
  try {
    if (chrome.storage.session) removals.push(chrome.storage.session.remove(key));
  } catch {
    // The local area is still a possible cleanup route.
  }
  try {
    removals.push(chrome.storage.local.remove(key));
  } catch {
    // No action remains open if Chrome rejects both launch routes.
  }
  await Promise.allSettled(removals);
}

function isShopeeTab(url: string | undefined): boolean {
  try {
    const parsed = new URL(url ?? '');
    return parsed.protocol === 'https:' && parsed.hostname === getActiveDomainUrl();
  } catch {
    return false;
  }
}

export const chromeHost: PopupHost = {
  async getUser() {
    try {
      const result = await chrome.storage.local.get(STORAGE_KEYS.STATS);
      const stats = result[STORAGE_KEYS.STATS] as
        | { user?: { avatar?: string; name?: string; username?: string } }
        | undefined;
      const user = stats?.user;
      const name = user?.username || user?.name;
      return user && name ? ({ name, avatar: user.avatar } satisfies PopupUser) : null;
    } catch (error) {
      console.warn('Failed to load user info from storage:', error);
      return null;
    }
  },

  async getCache() {
    try {
      const result = await chrome.storage.local.get(STORAGE_KEYS.STATS);
      const stats = result[STORAGE_KEYS.STATS] as OrderData | undefined;
      if (!stats?.orders?.length) return null;
      // Same count as the dashboard's "Số đơn": cancelled, returned and unpaid orders are left out.
      return { orders: stats.orders.filter((o) => !isExcludedOrder(o)).length, updatedAt: stats.cachedAt ?? stats.fetchedAt };
    } catch (error) {
      console.warn('Failed to load cached orders from storage:', error);
      return null;
    }
  },

  async isOnShopee() {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      // The collector fetches https://shopee.vn with same-origin cookies; any other origin cannot be read.
      return isShopeeTab(tab?.url);
    } catch {
      return false;
    }
  },

  async startAnalysis() {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!Number.isInteger(tab?.id) || tab.id! < 0 || !isShopeeTab(tab?.url)) throw new Error(t('popup.sourceRequired'));
    const token = crypto.randomUUID();
    const key = await storeLaunchRequest(token, { kind: 'scan', sourceTabId: tab.id! });
    try {
      await openView(`${DASHBOARD}?request=${token}&source=${tab.id}`, tab.id);
    } catch (error) {
      await removeLaunchRequest(key);
      throw error;
    }
    window.close();
  },

  async openLogin() {
    await chrome.tabs.create({ url: getLoginUrl() });
    window.close();
  },

  async openDashboard(share = false) {
    let path = DASHBOARD;
    let key: string | undefined;
    if (share) {
      const token = crypto.randomUUID();
      key = await storeLaunchRequest(token, { kind: 'share' });
      path += `?request=${token}`;
    }
    try {
      await openView(path);
    } catch (error) {
      if (key) await removeLaunchRequest(key);
      throw error;
    }
    window.close();
  },

  async openHelp() {
    await chrome.tabs.create({ url: chrome.runtime.getURL('welcome/welcome.html') });
  },

  async openPrivacy() {
    await chrome.tabs.create({ url: chrome.runtime.getURL('privacy.html') });
  },
};
