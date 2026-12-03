"use client";

export default function ErrorScreen({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="gate">
      <div className="gate-card">
        <div className="gate-brand" aria-hidden="true">Popote</div>
        <section className="gate-form" role="alert">
          <h1 className="gate-title">Un souci d'affichage</h1>
          <p className="muted">Vos données sont en sécurité. Rechargez la page pour reprendre.</p>
          <button className="btn btn-primary btn-block" onClick={() => window.location.reload()}>Recharger</button>
          <button className="btn btn-ghost btn-block" onClick={reset}>Réessayer</button>
        </section>
      </div>
    </main>
  );
}
