import { Hint, Section } from "../ui";

export function InfoSections() {
  return (
    <>
      <Section title="Software-Updates">
        <Hint>Zeitlotse kann direkt auf dem bestehenden Server aktualisiert werden. Deine .env-Konfiguration und PostgreSQL-Daten bleiben erhalten; das Update lädt nur neue Git-Commits und baut den App-Container neu.</Hint>
        <div className="mt-4 rounded-xl bg-slate-950 p-4 text-sm text-slate-100">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">Auf dem Server im Zeitlotse-Verzeichnis</p>
          <code className="select-all">bash scripts/update.sh</code>
        </div>
        <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-[var(--muted)]">
          <li>Prüft GitHub auf neue Versionen, zeigt die Änderungen an und fragt nach.</li>
          <li>Erstellt vor dem Update automatisch ein PostgreSQL-Backup.</li>
          <li>Übernimmt Änderungen nur per Fast-Forward und bricht bei lokalen Änderungen ab.</li>
          <li>Baut und startet die Anwendung neu, prüft sie und stellt bei einem Fehler den vorherigen Stand wieder her.</li>
        </ul>
        <p className="mt-3 text-xs text-[var(--muted)]">Die Aktualisierung wird bewusst auf dem Server ausgeführt – nicht über den Browser. So benötigt die Web-App keinen Zugriff auf den Docker-Socket oder Server-Root-Rechte.</p>
      </Section>
      <Section title="Datenschutz und Datenexport">
        <Hint>Lade eine Kopie deiner persönlichen Zeitlotse-Daten herunter. Der Export enthält ausschließlich Datensätze deines angemeldeten Kontos.</Hint>
        <a href="/api/v1/privacy/export" className="mt-4 inline-flex rounded-xl border border-[var(--line)] px-4 py-3 text-sm font-semibold hover:bg-slate-50">Meine Daten exportieren (JSON)</a>
        <p className="mt-3 text-xs text-[var(--muted)]">Für eine vollständige Kontolöschung wende dich derzeit an den Betreiber des Servers. Die automatische Löschung ist noch nicht implementiert.</p>
      </Section>
    </>
  );
}
