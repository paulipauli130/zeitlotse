import { useState } from "react";
import { useAccount } from "@/components/account";
import type { Profile, SectionProps } from "../types";
import { Field, Hint, primaryButton, Section } from "../ui";

export function LabourHintsSection({ profile, busy, run }: SectionProps & { profile: Profile }) {
  const { api, managedBy } = useAccount();
  const [active, setActive] = useState(profile.labour_hints);
  const [minorUntil, setMinorUntil] = useState(profile.minor_until ?? "");
  return (
    <Section title="Hinweise zum Arbeitszeitgesetz" id="labour-hints">
      <Hint>Zeitlotse weist dich auf zu kurze Pausen, sehr lange Arbeitstage und zu wenig Ruhezeit hin. Das sind allgemeine Regeln und keine Rechtsberatung. An deinen Zeiten ändert sich nichts, und im PDF stehen die Hinweise nicht.</Hint>
      <form onSubmit={(event) => {
        event.preventDefault();
        void run(async () => { await api("/api/v1/profile", { method: "PATCH", body: { labourHints: active, ...(managedBy ? {} : { minorUntil: minorUntil || null }) } }); return "Hinweise zum Arbeitszeitgesetz gespeichert."; });
      }}>
        <label className="mt-4 flex items-center gap-3 text-sm"><input type="checkbox" checked={active} onChange={(event) => setActive(event.target.checked)} />Hinweise anzeigen</label>
        {active && !managedBy && <div className="mt-4 grid sm:max-w-sm"><Field label="Nur unter 18: dein 18. Geburtstag (optional)" type="date" value={minorUntil} onChange={(event) => setMinorUntil(event.target.value)} /></div>}
        {active && !managedBy && <p className="mt-2 text-xs text-[var(--muted)]">Bis zu diesem Tag gelten die strengeren Regeln für Jugendliche, zum Beispiel längere Pausen und höchstens 8 Stunden am Tag. Danach stellt Zeitlotse von selbst um.</p>}
        <button disabled={busy} className={"mt-4 " + primaryButton}>Speichern</button>
      </form>
    </Section>
  );
}
