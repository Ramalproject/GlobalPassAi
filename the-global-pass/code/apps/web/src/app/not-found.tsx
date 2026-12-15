import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="auth">
      <div className="card">
        <h1>Page not found</h1>
        <p className="muted">It may have been removed, or you may not have access to it.</p>
        <div style={{ marginTop: 16 }}><Link className="btn" href="/dashboard">Go to the dashboard</Link></div>
      </div>
    </main>
  );
}
