import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Offline' };

/**
 * Served by the service worker when a navigation request fails with no network
 * and nothing matching is already cached. This page itself is pre-cached on
 * install so it is always available offline.
 */
export default function OfflinePage() {
  return (
    <div className="offline-fallback">
      <h1>You are offline</h1>
      <p>
        RoadWatch could not reach the server. Evidence capture, review and maintenance actions
        need a connection and are not available right now.
      </p>
      <p>Reconnect and reload this page to continue.</p>
    </div>
  );
}
