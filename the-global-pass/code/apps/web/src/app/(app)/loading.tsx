export default function Loading() {
  return (
    <div aria-busy="true" aria-live="polite" style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <span className="sr">Loading</span>
      <div className="hero" style={{ minHeight: 150, opacity: 0.5 }} />
      <div className="card" style={{ minHeight: 220, opacity: 0.6 }} />
    </div>
  );
}
