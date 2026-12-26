import { useState } from "react";
import { zonedDateTimeToIso } from "@/domain/time/zoned-date-time";
import { useAccount } from "@/components/account";
import type { SectionProps, TimeEntry } from "../types";
import { deleteLink, Field, Hint, listClass, reopenedText, rowClass, secondaryButton, Section, Select, useDateRange, useList } from "../ui";

const empty = { entryType: "work", startsAt: "", endsAt: "", reason: "" };

export function TimeEntrySection({ timezone, busy, run }: SectionProps) {
  const { api, employer, managedBy } = useAccount();
  const range = useDateRange(timezone, 31, 0);
  const { items, load, error } = useList<TimeEntry>("/api/v1/time-entries/manual" + range.query);
  const [form, setForm] = useState(empty);
  const format = (value: string) => new Intl.DateTimeFormat("de-DE", { weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: timezone }).format(new Date(value));

  const save = () => run(async () => {
    await api("/api/v1/time-entries/manual", { method: "POST", body: {
      ...form, startsAt: zonedDateTimeToIso(form.startsAt, timezone), endsAt: zonedDateTimeToIso(form.endsAt, timezone), idempotencyKey: crypto.randomUUID(),
    } });
    setForm(empty);
    await load();
  });
  const remove = (item: TimeEntry) => {
    const breaks = item.entry_type === "work" ? " Pausen in dieser Arbeitszeit werden mit gelöscht." : "";
    if (!window.confirm("Diese Zeitbuchung wirklich löschen?" + breaks + " Bereits abgeschlossene Tage werden dadurch wieder geöffnet.")) return;
    void run(async () => {
      const result = await api<{ reopenedDates: string[] }>("/api/v1/time-entries/manual", { method: "DELETE", body: { id: item.id } });
      await load();
      return "Zeitbuchung gelöscht." + reopenedText(result.reopenedDates);
    });
  };

  return (
    <Section title={managedBy ? "Zeitbuchungen" : "Manuelle Zeitbuchung"} id="manual-entry">
      {managedBy ? <Hint>Fehlt eine Zeit oder stimmt sie nicht, wende dich an deinen Arbeitgeber: {managedBy.contact}</Hint> : <>
      <Hint>Für vergessene oder nachzutragende Zeiten an offenen Arbeitstagen. Beginn und Ende gelten in der Zeitzone des Kontos ({timezone}), unabhängig von der Zeitzone deines Geräts. Den Saldo abgeschlossener Tage korrigierst du in {employer ? "der Auswertung" : "den Auswertungen"}.</Hint>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <Select label="Art" value={form.entryType} onChange={(event) => setForm({ ...form, entryType: event.target.value })} options={[["work", "Arbeitszeit"], ["break", "Pause"]]} />
        <Field label="Begründung (mindestens fünf Zeichen)" required minLength={5} maxLength={500} value={form.reason} onChange={(event) => setForm({ ...form, reason: event.target.value })} />
        <Field label={"Beginn (" + timezone + ")"} type="datetime-local" step="60" value={form.startsAt} onChange={(event) => setForm({ ...form, startsAt: event.target.value })} />
        <Field label={"Ende (" + timezone + ")"} type="datetime-local" step="60" value={form.endsAt} onChange={(event) => setForm({ ...form, endsAt: event.target.value })} />
      </div>
      <button disabled={busy || !form.startsAt || !form.endsAt || form.reason.trim().length < 5} onClick={() => void save()} className={"mt-4 " + secondaryButton}>Manuelle Buchung speichern</button>
      <h3 className="mt-6 border-t border-[var(--line)] pt-4 font-semibold">Zeitbuchungen</h3>
      </>}
      {range.inputs}
      {error}
      <ul className={listClass}>
        {items.map((item) => (
          <li key={item.id} className={rowClass}>
            <span>{item.entry_type === "work" ? "Arbeitszeit" : "Pause"} · {format(item.starts_at)} – {item.ends_at ? format(item.ends_at) : "läuft"}
              {item.entered_by && <span className="block text-xs text-[var(--muted)]">Eingetragen von {item.entered_by}</span>}
              {item.source === "offline_sync" && <span className="block text-xs text-[var(--muted)]">Mit der Uhr des Geräts gebucht, eingegangen am {format(item.updated_at)}</span>}
            </span>
            {!managedBy && <button disabled={busy} onClick={() => remove(item)} className={deleteLink}>Löschen</button>}
          </li>
        ))}
        {!items.length && !error && <li className="py-2 text-[var(--muted)]">Keine Buchungen in diesem Zeitraum.</li>}
      </ul>
    </Section>
  );
}
