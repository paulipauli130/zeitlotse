import { useState } from "react";
import { useAccount } from "@/components/account";
import type { Profile, SectionProps } from "../types";
import { Field, Hint, primaryButton, Section } from "../ui";

export function ReportDetailsSection({ profile, busy, run }: SectionProps & { profile: Profile }) {
  const { api, managedBy } = useAccount();
  const [form, setForm] = useState({ employer: profile.employer ?? "", personnelNumber: profile.personnel_number ?? "", timeCardNumber: profile.time_card_number ?? "" });
  return (
    <Section title="Angaben für den Arbeitszeitnachweis" id="report-details">
      <Hint>{managedBy ? "Diese Angaben pflegt dein Arbeitgeber. Sie" : "Diese freiwilligen Angaben"} stehen im Kopf des PDF, das du unter Auswertungen herunterlädst.</Hint>
      <form onSubmit={(event) => {
        event.preventDefault();
        void run(async () => { await api("/api/v1/profile", { method: "PATCH", body: form }); return "Angaben für den Arbeitszeitnachweis gespeichert."; });
      }}>
        <fieldset disabled={Boolean(managedBy)} className="mt-4 grid gap-3 sm:grid-cols-3">
          <Field label="Arbeitgeber (optional)" autoComplete="organization" maxLength={120} value={form.employer} onChange={(event) => setForm({ ...form, employer: event.target.value })} />
          <Field label="Personalnummer (optional)" autoComplete="off" maxLength={40} value={form.personnelNumber} onChange={(event) => setForm({ ...form, personnelNumber: event.target.value })} />
          <Field label="Zeitausweisnummer (optional)" autoComplete="off" maxLength={40} value={form.timeCardNumber} onChange={(event) => setForm({ ...form, timeCardNumber: event.target.value })} />
        </fieldset>
        {!managedBy && <button disabled={busy} className={"mt-4 " + primaryButton}>Angaben speichern</button>}
      </form>
    </Section>
  );
}
