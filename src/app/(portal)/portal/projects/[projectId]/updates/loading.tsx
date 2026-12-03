export default function ProjectUpdatesLoading() {
  return (
    <main id="main-content" className="portal-main portal-updates-page" aria-busy="true" aria-live="polite">
      <p className="portal-eyebrow">טוען עדכוני בנייה…</p>
      <div className="portal-loading-stack" aria-hidden="true"><span /><span /><span /></div>
    </main>
  );
}
