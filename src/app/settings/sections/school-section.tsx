import { useState } from "react";
import { apiFetch } from "@/lib/api-client";
import { formatCalendarDate, todayIn } from "@/lib/format";
import type { SchoolDay, SectionProps, Template } from "../types";
import { deleteLink, editLink, Field, listClass, reopenedText, rowClass, secondaryButton, Section, Select, useDateRange, useList, weekdays } from "../ui";

const statuses = [["attended", "Besucht"], ["scheduled", "Geplant"], ["cancelled", "Ausgefallen"]] as const;
const statusLabel = (status: string) => statuses.find(([value]) => value === status)?.[1] ?? status;

function SchoolDays({ timezone, busy, run, refreshKey }: SectionProps & { refreshKey: number }) {
  const range = useDateRange(timezone, 14, 60);
  const { items, load, error } = useList<SchoolDay>("/api/v1/school-days" + range.query + "&v=" + refreshKey);
  const empty = () => ({ localDate: todayIn(timezone), status: "attended", creditMinutes: 480 });
  const [form, setForm] = useState(empty);
  const [editId, setEditId] = useState("");
  const reset = () => { setEditId(""); setForm(empty()); };

  const save = () => run(async () => {
    await apiFetch("/api/v1/school-days", { method: editId ? "PATCH" : "POST", body: { ...form, ...(editId ? { id: editId } : { idempotencyKey: crypto.randomUUID() }) } });
    reset();
    await load();
  });
  const remove = (item: SchoolDay) => {
    if (!window.confirm("Berufsschultag wirklich löschen? Ein bereits abgeschlossener Tag wird wieder geöffnet.")) return;
    void run(async () => {
      const result = await apiFetch<{ reopenedDates: string[] }>("/api/v1/school-days", { method: "DELETE", body: { id: item.id } });
      if (editId === item.id) reset();
      await load();
      return "Berufsschultag gelöscht." + reopenedText(result.reopenedDates);
    });
  };

  return (
    <>
      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <Field label="Datum" type="date" value={form.localDate} onChange={(event) => setForm({ ...form, localDate: event.target.value })} />
        <Select label="Status" value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value })} options={[...statuses]} />
        <Field label="Gutschrift (Minuten)" type="number" min="0" max="1440" disabled={form.status === "cancelled"} value={form.status === "cancelled" ? 0 : form.creditMinutes} onChange={(event) => setForm({ ...form, creditMinutes: Number(event.target.value) })} />
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <button disabled={busy} onClick={() => void save()} className={secondaryButton}>{editId ? "Änderungen speichern" : "Berufsschultag erfassen"}</button>
        {editId && <button onClick={reset} className={secondaryButton}>Abbrechen</button>}
      </div>
      {range.inputs}
      {error}
      <ul className={listClass}>
        {items.map((item) => (
          <li key={item.id} className={rowClass}>
            <span>{formatCalendarDate(item.local_date)} · {statusLabel(item.status)} · {item.credit_minutes} Min.</span>
            <span className="flex gap-3">
              <button onClick={() => { setEditId(item.id); setForm({ localDate: item.local_date, status: item.status, creditMinutes: item.status === "cancelled" ? 480 : item.credit_minutes }); }} className={editLink}>Bearbeiten</button>
              <button disabled={busy} onClick={() => remove(item)} className={deleteLink}>Löschen</button>
            </span>
          </li>
        ))}
        {!items.length && !error && <li className="py-2 text-[var(--muted)]">Keine Berufsschultage in diesem Zeitraum.</li>}
      </ul>
    </>
  );
}

function Templates({ timezone, busy, run, onGenerated }: SectionProps & { onGenerated: () => void }) {
  const { items, load, error } = useList<Template>("/api/v1/school-templates");
  const empty = () => ({ weekday: 1, validFrom: todayIn(timezone), validUntil: "", creditMinutes: 480 });
  const [form, setForm] = useState(empty);
  const [editId, setEditId] = useState("");
  const [period, setPeriod] = useState(() => ({ startsOn: todayIn(timezone), endsOn: todayIn(timezone) }));
  const reset = () => { setEditId(""); setForm(empty()); };

  const save = () => run(async () => {
    await apiFetch("/api/v1/school-templates", { method: editId ? "PATCH" : "POST", body: { ...form, validUntil: form.validUntil || null, ...(editId ? { id: editId } : {}) } });
    reset();
    await load();
  });
  const remove = (item: Template) => {
    if (!window.confirm("Wiederkehrende Vorlage löschen? Bereits erzeugte Berufsschultage bleiben erhalten.")) return;
    void run(async () => { await apiFetch("/api/v1/school-templates", { method: "DELETE", body: { id: item.id } }); if (editId === item.id) reset(); await load(); });
  };
  const generate = () => run(async () => {
    const { created } = await apiFetch<{ created: number }>("/api/v1/school-templates/generate", { method: "POST", body: period });
    onGenerated();
    return created ? created + " Berufsschultag(e) angelegt." : "Keine neuen Berufsschultage: Es gibt keine passende Vorlage, oder die Tage sind schon belegt.";
  });

  return (
    <div className="mt-6 border-t border-[var(--line)] pt-4">
      <h3 className="font-semibold">Wiederkehrende Vorlagen</h3>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <Select label="Wochentag" value={form.weekday} onChange={(event) => setForm({ ...form, weekday: Number(event.target.value) })} options={weekdays.map((day, index) => [index + 1, day] as const)} />
        <Field label="Gutschrift (Minuten)" type="number" min="0" max="1440" value={form.creditMinutes} onChange={(event) => setForm({ ...form, creditMinutes: Number(event.target.value) })} />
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
            <span>{weekdays[item.weekday - 1]} · ab {formatCalendarDate(item.valid_from)}{item.valid_until && " bis vor " + formatCalendarDate(item.valid_until)} · {item.credit_minutes} Min.</span>
            <span className="flex gap-3">
              <button onClick={() => { setEditId(item.id); setForm({ weekday: item.weekday, validFrom: item.valid_from, validUntil: item.valid_until ?? "", creditMinutes: item.credit_minutes }); }} className={editLink}>Bearbeiten</button>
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
    </div>
  );
}

export function SchoolSection(props: SectionProps) {
  const [refreshKey, setRefreshKey] = useState(0);
  return (
    <Section title="Berufsschule">
      <SchoolDays {...props} refreshKey={refreshKey} />
      <Templates {...props} onGenerated={() => setRefreshKey((key) => key + 1)} />
    </Section>
  );
}
