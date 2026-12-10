const metrics = [
  { label: "Heute", value: "—", detail: "Noch keine Buchung" },
  { label: "Diese Woche", value: "—", detail: "Noch keine Buchung" },
  { label: "Gleitzeitkonto", value: "—", detail: "Wird nach Tagesabschluss berechnet" },
];

export default function Home() {
  return (
    <main className="min-h-screen px-4 py-6 sm:px-8 sm:py-10">
      <div className="mx-auto max-w-5xl">
        <header className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="grid size-11 place-items-center rounded-2xl bg-[var(--brand)] text-xl font-bold text-white">Z</div>
            <div>
              <p className="text-lg font-bold tracking-tight">Zeitlotse</p>
              <p className="text-xs text-[var(--muted)]">Deine Zeit. Dein Überblick.</p>
            </div>
          </div>
          <span className="rounded-full border border-[var(--line)] bg-white px-3 py-1.5 text-xs font-medium text-[var(--muted)]">Persönlicher Bereich</span>
        </header>

        <section className="mt-10 sm:mt-14">
          <p className="text-sm font-semibold text-[var(--brand)]">DASHBOARD</p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">Guten Tag.</h1>
          <p className="mt-2 text-sm text-[var(--muted)]">Deine Arbeitszeit auf einen Blick.</p>
        </section>

        <section className="mt-8 grid gap-3 sm:grid-cols-3">
          {metrics.map((metric) => (
            <article key={metric.label} className="rounded-2xl border border-[var(--line)] bg-white p-5 shadow-sm">
              <p className="text-sm text-[var(--muted)]">{metric.label}</p>
              <p className="mt-3 text-3xl font-bold tracking-tight">{metric.value}</p>
              <p className="mt-2 text-xs text-[var(--muted)]">{metric.detail}</p>
            </article>
          ))}
        </section>

        <section className="mt-6 rounded-3xl border border-[var(--line)] bg-white p-5 shadow-sm sm:p-8">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-xl font-bold">Zeiterfassung</h2>
              <p className="mt-1 text-sm text-[var(--muted)]">Deine Buchungen werden hier später live angezeigt.</p>
            </div>
            <span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800">Einrichtung läuft</span>
          </div>
          <div className="mt-6 grid gap-3 sm:grid-cols-2">
            <button disabled className="min-h-16 cursor-not-allowed rounded-2xl bg-[var(--brand)] px-6 py-4 text-base font-bold text-white opacity-50">KOMMEN</button>
            <button disabled className="min-h-16 cursor-not-allowed rounded-2xl border border-[var(--line)] bg-slate-50 px-6 py-4 text-base font-bold text-slate-500 opacity-70">GEHEN</button>
          </div>
          <p className="mt-4 text-xs leading-5 text-[var(--muted)]">Die Erfassung ist noch deaktiviert, bis Anmeldung, Datenbank und die geprüfte Zeitbuchungslogik eingerichtet sind. Es werden derzeit keine Arbeitszeiten gespeichert.</p>
        </section>

        <section className="mt-6 grid gap-3 sm:grid-cols-2">
          <article className="rounded-2xl border border-[var(--line)] bg-white p-5">
            <p className="text-sm font-semibold">Letzte Buchungen</p>
            <p className="mt-3 text-sm text-[var(--muted)]">Noch keine Einträge vorhanden.</p>
          </article>
          <article className="rounded-2xl border border-[var(--line)] bg-white p-5">
            <p className="text-sm font-semibold">Abwesenheiten</p>
            <p className="mt-3 text-sm text-[var(--muted)]">Urlaub, Krankheit und Berufsschule erscheinen hier.</p>
          </article>
        </section>

        <footer className="py-10 text-center text-xs text-[var(--muted)]">Zeitlotse · Persönliche Arbeitszeitverwaltung · Entwicklungsstand 0.1.0</footer>
      </div>
    </main>
  );
}
