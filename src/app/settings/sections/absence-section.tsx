import { useState } from "react";
import { apiFetch } from "@/lib/api-client";
import { formatCalendarDate, todayIn } from "@/lib/format";
import type { Absence, SectionProps } from "../types";
import { deleteLink, editLink, Field, listClass, reopenedText, rowClass, secondaryButton, Section, Select, useList } from "../ui";

const types = [["vacation", "Urlaub"], ["sickness", "Krankheit"], ["public_holiday", "Feiertag"]] as const;
const typeLabel = (type: string) => types.find(([value]) => value === type)?.[1] ?? type;

export function AbsenceSection({ timezone, busy, run, refreshKey }: SectionProps & { refreshKey: number }) {
  // A new key reloads the list after the holiday import.
  const { items, load, error } = useList<Absence>("/api/v1/absences?v=" + refreshKey);
  const empty = () => ({ absenceType: "vacation", startsOn: todayIn(timezone), endsOn: todayIn(timezone) });
  const [form, setForm] = useState(empty);
  const [editId, setEditId] = useState("");
  const reset = () => { setEditId(""); setForm(empty()); };

  const save = () => run(async () => {
    await apiFetch("/api/v1/absences", { method: editId ? "PATCH" : "POST", body: { ...form, ...(editId ? { id: editId } : { idempotencyKey: crypto.randomUUID() }) } });
    reset();
    await load();
  });
  const remove = (item: Absence) => {
    if (!window.confirm("Abwesenheit wirklich endgültig löschen? Bereits abgeschlossene Tage in diesem Zeitraum werden wieder geöffnet.")) return;
    void run(async () => {
      const result = await apiFetch<{ reopenedDates: string[] }>("/api/v1/absences", { method: "DELETE", body: { id: item.id } });
      if (editId === item.id) reset();
      await load();
      return "Abwesenheit gelöscht." + reopenedText(result.reopenedDates);
    });
  };

  return (
    <Section title="Abwesenheiten">
      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <Select label="Art" value={form.absenceType} onChange={(event) => setForm({ ...form, absenceType: event.target.value })} options={[...types]} />
        <Field label="Von" type="date" value={form.startsOn} onChange={(event) => setForm({ ...form, startsOn: event.target.value })} />
        <Field label="Bis" type="date" value={form.endsOn} onChange={(event) => setForm({ ...form, endsOn: event.target.value })} />
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <button disabled={busy} onClick={() => void save()} className={secondaryButton}>{editId ? "Änderungen speichern" : "Abwesenheit erfassen"}</button>
        {editId && <button onClick={reset} className={secondaryButton}>Abbrechen</button>}
      </div>
      {error}
      <ul className={listClass}>
        {items.map((item) => (
          <li key={item.id} className={rowClass}>
            <span>
              <strong>{item.description || typeLabel(item.absence_type)}</strong>: {formatCalendarDate(item.starts_on)}{item.ends_on !== item.starts_on && " – " + formatCalendarDate(item.ends_on)}
              {item.partial_credit_minutes !== null && " · " + item.partial_credit_minutes + " Min."}{item.status === "cancelled" && " · storniert"}
            </span>
            <span className="flex gap-3">
              {item.status !== "cancelled" && <button onClick={() => { setEditId(item.id); setForm({ absenceType: item.absence_type, startsOn: item.starts_on, endsOn: item.ends_on }); }} className={editLink}>Bearbeiten</button>}
              <button disabled={busy} onClick={() => remove(item)} className={deleteLink}>Löschen</button>
            </span>
          </li>
        ))}
      </ul>
    </Section>
  );
}
