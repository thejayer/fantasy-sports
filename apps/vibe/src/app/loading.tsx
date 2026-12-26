export default function Loading() {
  return (
    <main className="section state-loading" aria-busy="true" aria-label="Loading Vibe Split">
      <div className="skeleton skeleton-kicker" />
      <div className="skeleton skeleton-title" />
      <div className="skeleton skeleton-lede" />
      <div className="skeleton-row">
        <div className="skeleton skeleton-chip" />
        <div className="skeleton skeleton-chip" />
        <div className="skeleton skeleton-chip" />
      </div>
      <div className="skeleton skeleton-panel" />
      <div className="skeleton skeleton-panel short" />
    </main>
  );
}
