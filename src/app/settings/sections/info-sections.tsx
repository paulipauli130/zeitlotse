import Link from "next/link";
import { Hint, Section } from "../ui";

export function InfoSections() {
  return (
    <>
      <Section title="Version und Updates">
        <p className="mt-2 text-sm">Installiert: <strong>Zeitlotse {process.env.APP_VERSION}</strong>{process.env.APP_COMMIT && <span className="text-[var(--muted)]"> · Stand {process.env.APP_COMMIT.slice(0, 7)}</span>}</p>
        <Hint>Administratoren sehen unter <Link href="/admin#updates" className="underline">Administration → Version und Updates</Link>, ob es eine neue Version gibt, und starten dort das Update.</Hint>
      </Section>
      <Section title="Datenschutz und Datenexport">
        <Hint>Lade eine Kopie deiner persönlichen Zeitlotse-Daten herunter. Der Export enthält ausschließlich Datensätze deines angemeldeten Kontos.</Hint>
        <a href="/api/v1/privacy/export" className="mt-4 inline-flex rounded-xl border border-[var(--line)] px-4 py-3 text-sm font-semibold hover:bg-slate-50">Meine Daten exportieren (JSON)</a>
        <p className="mt-3 text-xs text-[var(--muted)]">Der Export ist nicht verschlüsselt, bewahre ihn sicher auf. <Link href="/privacy#security" className="text-[var(--brand)] underline">So schützt Zeitlotse deine Daten</Link></p>
        <p className="mt-3 text-xs text-[var(--muted)]">Für eine vollständige Kontolöschung nennst du dem Betreiber des Servers deine Kontokennung aus dem Abschnitt „Profil und Zeitzone“.</p>
      </Section>
    </>
  );
}
