import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { initLocale, t } from '../i18n/index.js';
import { ThemeProvider } from '../ui/theme/ThemeProvider';
import '../ui/styles/app.css';
import { Dashboard } from './Dashboard';
import { mockHost } from './mock-host';

initLocale();

// Outside the extension (no chrome.storage / chrome.scripting) fall back to demo data. In a dev build,
// `?mock=1` shows the demo data even inside the extension; a production build ignores it.
const inExtension = typeof chrome !== 'undefined' && !!chrome.storage && !!chrome.scripting;
const forceMock = import.meta.env.DEV && new URLSearchParams(window.location.search).get('mock') === '1';

const rootElement = document.getElementById('root')!;
const root = createRoot(rootElement);
const selectedHost = inExtension && !forceMock
  ? import('./chrome-host').then(module => module.chromeHost)
  : Promise.resolve(mockHost);

void selectedHost
  .then(host => {
    root.render(
      <StrictMode>
        <ThemeProvider>
          <Dashboard host={host} />
        </ThemeProvider>
      </StrictMode>,
    );
  })
  .catch(() => {
    const error = document.createElement('p');
    error.setAttribute('role', 'alert');
    error.textContent = t('dash.error.startup');
    rootElement.replaceChildren(error);
  });
