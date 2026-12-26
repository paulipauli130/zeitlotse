import { useState } from "react";
import { federalStates } from "@/app/calendar/holiday-import";
import type { Profile, SectionProps } from "@/app/settings/types";
import { Field, Hint, primaryButton, Section, Select } from "@/app/settings/ui";
import { useAccount } from "@/components/account";

export function PersonSection({ person, busy, run, onSaved }: SectionProps & { person: Profile; onSaved: () => Promise<void> }) {
  const { api } = useAccount();
  const [form, setForm] = useState({
    name: person.name, email: person.email, personnelNumber: person.personnel_number ?? "", timeCardNumber: person.time_card_number ?? "",
    employer: person.employer ?? "", timezone: person.timezone, federalState: person.federal_state ?? "", minorUntil: person.minor_until ?? "",
  });
  const field = (key: keyof typeof form, label: string, input: React.InputHTMLAttributes<HTMLInputElement> = {}) =>
    <Field label={label} value={form[key]} onChange={(event) => setForm({ ...form, [key]: event.target.value })} {...input} />;
  return (
    <Section title="Angaben zur Person">
      <form onSubmit={(event) => {
        event.preventDefault();
        const moved = form.email !== person.email;
        if (moved && !window.confirm("Die Person meldet sich künftig mit " + form.email + " an und muss diese Adresse bestätigen. Ihre bisherige Adresse bekommt einen Hinweis. Ändern?")) return;
        void run(async () => {
          await api("/api/v1/profile", { method: "PATCH", body: { ...form, federalState: form.federalState || null, minorUntil: form.minorUntil || null } });
          await onSaved();
          return "Angaben zur Person gespeichert.";
        });
      }}>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {field("name", "Name", { required: true, minLength: 2, maxLength: 100 })}
          {field("email", "E-Mail-Adresse", { required: true, type: "email", maxLength: 255 })}
          {field("personnelNumber", "Personalnummer (optional)", { maxLength: 40 })}
          {field("timeCardNumber", "Zeitausweisnummer (optional)", { maxLength: 40 })}
          {field("employer", "Arbeitgeber im PDF (optional)", { maxLength: 120 })}
          {field("timezone", "IANA-Zeitzone", { required: true })}
          <Select label="Bundesland für Feiertage" value={form.federalState} onChange={(event) => setForm({ ...form, federalState: event.target.value })} options={[["", "Keine Angabe"], ...federalStates]} />
          {field("minorUntil", "Nur unter 18: 18. Geburtstag (optional)", { type: "date" })}
        </div>
        <Hint>Ist der 18. Geburtstag eingetragen, gelten bis dahin in den Hinweisen der Person die strengeren Regeln für Jugendliche.</Hint>
        <button disabled={busy} className={"mt-4 " + primaryButton}>Angaben speichern</button>
      </form>
    </Section>
  );
}
