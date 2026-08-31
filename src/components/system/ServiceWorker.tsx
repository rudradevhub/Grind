'use client';

import { useEffect } from 'react';

/**
 * Registers the service worker that makes the app installable and lets it open
 * without a connection.
 *
 * Registration is deferred until after `load` so it never competes with the
 * first paint for bandwidth, and it is skipped entirely in development where a
 * cached shell would serve stale bundles between edits.
 */
export function ServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production') return;
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;

    const register = () => {
      navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {
        // An unavailable service worker degrades the app to online-only, which
        // is a perfectly usable state — never surface it as an error.
      });
    };

    if (document.readyState === 'complete') register();
    else window.addEventListener('load', register, { once: true });

    return () => window.removeEventListener('load', register);
  }, []);

  return null;
}
