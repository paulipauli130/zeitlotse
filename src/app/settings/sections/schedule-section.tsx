import { useState } from "react";
import { useHours } from "@/components/time-format";
import { useAccount } from "@/components/account";
import { formatCalendarDate, parseDuration, todayIn } from "@/lib/format";
import type { Schedule, SectionProps } from "../types";
import { deleteLink, editLink, Field, Hint, listClass, primaryButton, rowClass, secondaryButton, Section, useList, weekdays } from "../ui";

const days = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"] as const;

const fromSchedule = (item: Schedule, hours: (minutes: number) => string) => ({
  name: item.name, validFrom: item.valid_from, validUntil: item.valid_until ?? "",
  week: days.map((day) => hours(item[`${day}_minutes`])),
});
const defaultWeek = [480, 480, 480, 480, 480, 0, 0];

export function ScheduleSection({ timezone, busy, run }: SectionProps) {
  const hours = useHours();
  const { api, managedBy } = useAccount();
  const { items, load, error } = useList<Schedule>("/api/v1/work-schedules");
  const empty = () => ({ name: "Arbeitszeitmodell", validFrom: todayIn(timezone), validUntil: "", week: defaultWeek.map(hours) });
  const [form, setForm] = useState(empty);
  const [editId, setEditId] = useState("");
  const reset = () => { setEditId(""); setForm(empty()); };

  const save = () => run(async () => {
    const { week, ...rest } = form;
    const minutes = week.map(parseDuration);
    if (minutes.includes(null)) throw new Error("Bitte gib die Stunden je Tag zum Beispiel als 7:30 oder 7,5 ein, höchstens 24.");
    await api("/api/v1/work-schedules", { method: editId ? "PATCH" : "POST", body: { ...rest, ...Object.fromEntries(days.map((day, index) => [day + "Minutes", minutes[index]])), validUntil: form.validUntil || null, ...(editId ? { id: editId } : {}) } });
    reset();
    await load();
  });
  const remove = (item: Schedule) => {
    if (!window.confirm("Arbeitszeitmodell wirklich löschen? Das vorherige Modell gilt dann weiter. Modelle, mit denen bereits Tage abgeschlossen wurden, können nicht gelöscht werden.")) return;
    void run(async () => { await api("/api/v1/work-schedules", { method: "DELETE", body: { id: item.id } }); if (editId === item.id) reset(); await load(); });
  };

  return (
    <Section title="Arbeitszeitmodelle">
      <Hint>Abgeschlossene Tage behalten ihre Sollzeit, offene Tage übernehmen Änderungen. Nach einem befristeten Modell gilt automatisch wieder das vorherige.</Hint>
      {!managedBy && /* A form, so that the browser refuses a half-typed date instead of leaving it out. */
      <form onSubmit={(event) => { event.preventDefault(); void save(); }}>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <Field label="Bezeichnung" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} />
        <Field label="Gültig ab" type="date" required value={form.validFrom} onChange={(event) => setForm({ ...form, validFrom: event.target.value })} />
        <Field label="Gültig bis (optional, exklusiv)" type="date" value={form.validUntil} onChange={(event) => setForm({ ...form, validUntil: event.target.value })} />
        {days.map((day, index) => (
          <Field key={day} label={weekdays[index] + " (Stunden)"} value={form.week[index]} onChange={(event) => setForm({ ...form, week: form.week.map((text, position) => position === index ? event.target.value : text) })} />
        ))}
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <button disabled={busy} className={primaryButton}>{editId ? "Änderungen speichern" : "Arbeitszeitmodell hinzufügen"}</button>
        {editId && <button type="button" onClick={reset} className={secondaryButton}>Abbrechen</button>}
      </div>
      </form>}
      {error}
      <ul className={listClass}>
        {items.map((item) => (
          <li key={item.id} className={rowClass}>
            <span><strong>{item.name}</strong> · ab {formatCalendarDate(item.valid_from)}{item.valid_until ? " bis vor " + formatCalendarDate(item.valid_until) : " · unbefristet"} · {hours(days.reduce((sum, day) => sum + item[`${day}_minutes`], 0))} h pro Woche</span>
            {!managedBy && <span className="flex gap-3">
              <button onClick={() => { setEditId(item.id); setForm(fromSchedule(item, hours)); }} className={editLink}>Bearbeiten</button>
              <button disabled={busy} onClick={() => remove(item)} className={deleteLink}>Löschen</button>
            </span>}
          </li>
        ))}
      </ul>
    </Section>
  );
}
