import { createRoot } from 'react-dom/client';
import { Capacitor } from '@capacitor/core';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import './index.css';

const DEFAULT_API_BASE = 'https://ais-pre-ezk47nv73gekex6wnpalgk-570885706750.asia-northeast1.run.app';
const isSingleFileMode =
  Boolean((window as unknown as { __ZYRO_SINGLE_FILE__?: boolean }).__ZYRO_SINGLE_FILE__) ||
  window.location.protocol === 'file:';

if (!Capacitor.isNativePlatform() && !isSingleFileMode && 'serviceWorker' in navigator) {
  registerSW({ immediate: true });
}

if (Capacitor.isNativePlatform() || isSingleFileMode) {
  const apiBase =
    (window as unknown as { __ZYRO_API_BASE__?: string }).__ZYRO_API_BASE__?.replace(/\/+$/, '') ||
    (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/+$/, '') ||
    DEFAULT_API_BASE;
  const nativeFetch = window.fetch.bind(window);
  window.fetch = (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    if (typeof input === 'string' && input.startsWith('/api/')) {
      return nativeFetch(`${apiBase}${input}`, init);
    }
    if (input instanceof Request) {
      const url = new URL(input.url, window.location.origin);
      if (url.origin === window.location.origin && url.pathname.startsWith('/api/')) {
        return nativeFetch(new Request(`${apiBase}${url.pathname}${url.search}`, input), init);
      }
    }
    return nativeFetch(input, init);
  };
}

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>
);
