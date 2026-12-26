import { useState } from "react";
import { KindPicker } from "@/components/kind-picker";
import { offeredKinds } from "@/domain/calendar/entries";
import { apiFetch } from "@/lib/api-client";
import type { Profile, SectionProps } from "../types";
import { Hint, primaryButton, Section } from "../ui";

export function EntryKindsSection({ profile, busy, run }: SectionProps & { profile: Profile }) {
  const [kinds, setKinds] = useState(() => offeredKinds(profile.entry_kinds));
  return (
    <Section title="Vorlagen im Kalender" id="entry-kinds">
      <Hint>Wähle nur die Arten aus, die du brauchst. Was du abwählst, bietet der Kalender nicht mehr zum Eintragen an. Vorhandene Einträge und dein Gleitzeitkonto bleiben unverändert.</Hint>
      <form onSubmit={(event) => {
        event.preventDefault();
        void run(async () => { await apiFetch("/api/v1/profile", { method: "PATCH", body: { entryKinds: kinds } }); return "Vorlagen im Kalender gespeichert."; });
      }}>
        <KindPicker value={kinds} onChange={setKinds} />
        {!kinds.length && <p className="mt-2 text-sm">Bitte wähle mindestens eine Art.</p>}
        <button disabled={busy || !kinds.length} className={"mt-4 " + primaryButton}>Speichern</button>
      </form>
    </Section>
  );
}
