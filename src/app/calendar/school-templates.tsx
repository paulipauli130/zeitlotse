import { useState } from "react";
import type { SectionProps, Template } from "@/app/settings/types";
import { deleteLink, editLink, Field, listClass, rowClass, secondaryButton, Select, useList, weekdays } from "@/app/settings/ui";
import { useHours } from "@/components/time-format";
import { useAccount } from "@/components/account";
import { formatCalendarDate, parseDuration, todayIn } from "@/lib/format";

export function SchoolTemplates({ timezone, busy, run, onGenerated }: SectionProps & { onGenerated: () => void }) {
  const hours = useHours();
  const { api } = useAccount();
  const { items, load, error } = useList<Template>("/api/v1/school-templates");
  const empty = () => ({ weekday: 1, validFrom: todayIn(timezone), validUntil: "", credit: hours(480) });
  const [form, setForm] = useState(empty);
  const [editId, setEditId] = useState("");
  const [period, setPeriod] = useState(() => ({ startsOn: todayIn(timezone), endsOn: todayIn(timezone) }));
  const reset = () => { setEditId(""); setForm(empty()); };

  const save = () => run(async () => {
    const { credit, ...rest } = form;
    const creditMinutes = parseDuration(credit);
    if (creditMinutes === null) throw new Error("Bitte gib die Gutschrift zum Beispiel als 7:30 oder 7,5 ein.");
    await api("/api/v1/school-templates", { method: editId ? "PATCH" : "POST", body: { ...rest, creditMinutes, validUntil: form.validUntil || null, ...(editId ? { id: editId } : {}) } });
    reset();
    await load();
  });
  const remove = (item: Template) => {
    if (!window.confirm("Wiederkehrende Vorlage löschen? Bereits erzeugte Berufsschultage bleiben erhalten.")) return;
    void run(async () => { await api("/api/v1/school-templates", { method: "DELETE", body: { id: item.id } }); if (editId === item.id) reset(); await load(); });
  };
  const generate = () => run(async () => {
    const { created } = await api<{ created: number }>("/api/v1/school-templates/generate", { method: "POST", body: period });
    onGenerated();
    return created ? created + " Berufsschultag(e) angelegt." : "Keine neuen Berufsschultage: Es gibt keine passende Vorlage, oder die Tage sind schon belegt.";
  });

  return (
    <>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <Select label="Wochentag" value={form.weekday} onChange={(event) => setForm({ ...form, weekday: Number(event.target.value) })} options={weekdays.map((day, index) => [index + 1, day] as const)} />
        <Field label="Gutschrift (Stunden)" value={form.credit} onChange={(event) => setForm({ ...form, credit: event.target.value })} />
        <Field label="Gültig ab" type="date" value={form.validFrom} onChange={(event) => setForm({ ...form, validFrom: event.target.value })} />
        <Field label="Gültig bis (optional, exklusiv)" type="date" value={form.validUntil} onChange={(event) => setForm({ ...form, validUntil: event.target.value })} />
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <button disabled={busy} onClick={() => void save()} className={secondaryButton}>{editId ? "Vorlage aktualisieren" : "Vorlage speichern"}</button>
        {editId && <button onClick={reset} className={secondaryButton}>Abbrechen</button>}
      </div>
      {error}
      <ul className={listClass}>
        {items.filter((item) => item.active).map((item) => (
          <li key={item.id} className={rowClass}>
            <span>{weekdays[item.weekday - 1]} · ab {formatCalendarDate(item.valid_from)}{item.valid_until && " bis vor " + formatCalendarDate(item.valid_until)} · {hours(item.credit_minutes)} h</span>
            <span className="flex gap-3">
              <button onClick={() => { setEditId(item.id); setForm({ weekday: item.weekday, validFrom: item.valid_from, validUntil: item.valid_until ?? "", credit: hours(item.credit_minutes) }); }} className={editLink}>Bearbeiten</button>
              <button disabled={busy} onClick={() => remove(item)} className={deleteLink}>Löschen</button>
            </span>
          </li>
        ))}
      </ul>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <Field label="Tage erzeugen von" type="date" value={period.startsOn} onChange={(event) => setPeriod({ ...period, startsOn: event.target.value })} />
        <Field label="Bis" type="date" value={period.endsOn} onChange={(event) => setPeriod({ ...period, endsOn: event.target.value })} />
      </div>
      <button disabled={busy} onClick={() => void generate()} className={"mt-3 " + secondaryButton}>Vorlagen in einzelne Tage umwandeln</button>
    </>
  );
}
