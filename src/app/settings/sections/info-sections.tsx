import Link from "next/link";
import { Hint, Section } from "../ui";

export function InfoSections() {
  return (
    <>
      <Section title="Software-Updates">
        <Hint>Administratoren sehen unter <Link href="/admin#updates" className="underline">Administration → Version und Updates</Link> die installierte Version, prüfen auf neue Versionen und starten das Update.</Hint>
      </Section>
      <Section title="Datenschutz und Datenexport">
        <Hint>Lade eine Kopie deiner persönlichen Zeitlotse-Daten herunter. Der Export enthält ausschließlich Datensätze deines angemeldeten Kontos.</Hint>
        <a href="/api/v1/privacy/export" className="mt-4 inline-flex rounded-xl border border-[var(--line)] px-4 py-3 text-sm font-semibold hover:bg-slate-50">Meine Daten exportieren (JSON)</a>
        <p className="mt-3 text-xs text-[var(--muted)]">Für eine vollständige Kontolöschung nennst du dem Betreiber des Servers deine Kontokennung aus dem Abschnitt „Profil und Zeitzone“.</p>
      </Section>
    </>
  );
}
