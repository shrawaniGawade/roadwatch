'use client';

/**
 * Workspace skeleton shown while the dashboard payload loads.
 * Mirrors the real layout so the first paint is stable (no layout shift).
 */
export default function WorkspaceSkeleton() {
  return (
    <div className="app-shell skeleton-shell" aria-busy="true" aria-live="polite">
      <span className="sr-only">Opening your road network…</span>
      <aside className="sidebar">
        <div className="brand-link">
          <span className="skeleton skeleton-logo" />
        </div>
        <div className="workspace-label">
          <span className="skeleton skeleton-avatar" />
          <div>
            <span className="skeleton skeleton-line w-60" />
            <span className="skeleton skeleton-line w-40" />
          </div>
        </div>
        <nav aria-hidden="true">
          {Array.from({ length: 7 }).map((_, i) => (
            <div key={i} className="nav-item skeleton-nav">
              <span className="skeleton skeleton-dot" />
              <span className="skeleton skeleton-line w-70" />
            </div>
          ))}
        </nav>
      </aside>
      <div className="workspace">
        <header className="topbar">
          <span className="skeleton skeleton-line w-30" />
          <span className="skeleton skeleton-search" />
        </header>
        <main id="main-content">
          <div className="skeleton-metrics">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="metric">
                <span className="skeleton skeleton-line w-50" />
                <span className="skeleton skeleton-value" />
                <span className="skeleton skeleton-line w-70" />
              </div>
            ))}
          </div>
          <div className="skeleton-panels">
            <div className="content-panel skeleton-map" />
            <div className="content-panel skeleton-list">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="skeleton-row">
                  <span className="skeleton skeleton-line w-40" />
                  <span className="skeleton skeleton-line w-70" />
                  <span className="skeleton skeleton-line w-30" />
                </div>
              ))}
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}
