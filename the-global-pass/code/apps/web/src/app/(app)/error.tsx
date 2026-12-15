'use client';

export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <section className="card" role="alert">
      <h2>This page could not be loaded</h2>
      <p className="muted">Try again. If it keeps happening, contact The Global Pass and quote this reference: {error.digest ?? 'none'}.</p>
      <div><button type="button" className="btn" onClick={reset}>Try again</button></div>
    </section>
  );
}
