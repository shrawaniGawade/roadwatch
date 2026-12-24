'use client';

import { useEffect } from 'react';

/**
 * Registers the service worker in production builds only, so local development
 * (HMR, fast refresh) is never intercepted by a stale cached shell.
 */
export default function ServiceWorkerRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production') return;
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // Registration failure (e.g. unsupported browser, blocked storage) must not
      // block the application; the app works fully online without it.
    });
  }, []);
  return null;
}
