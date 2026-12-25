import { deleteLink, editLink, Field, primaryButton, secondaryButton, Select, weekdays } from "@/app/settings/ui";
import { countsAsWorkday } from "@/domain/calendar/count";
import { eachDay, entryKinds, isoWeekday, kindLabels, type EntryKind } from "@/domain/calendar/entries";
import { formatCalendarDate, formatMinutes, parseDuration } from "@/lib/format";
import type { CalendarDay, CalendarEntry, Period } from "./types";

export type FormValues = { kind: EntryKind; description: string; credit: string; weekdays: number[]; status: string };
export const emptyForm: FormValues = { kind: "vacation", description: "", credit: "8:00", weekdays: [1, 2, 3, 4, 5], status: "scheduled" };

const explanations: Record<EntryKind, string> = {
  vacation: "Sollzeit wird gutgeschrieben",
  sickness: "Sollzeit wird gutgeschrieben",
  public_holiday: "Sollzeit wird gutgeschrieben",
  day_off: "Bezahlt frei, z. B. Sonderurlaub",
  flex_day: "Baut Überstunden ab",
  school: "Stunden selbst festlegen",
};

type Props = {
  period: Period; values: FormValues; editing: CalendarEntry | null; busy: boolean;
  entries: Map<string, CalendarEntry>; days: Map<string, CalendarDay>;
  onPeriod: (period: Period) => void; onValues: (values: FormValues) => void;
  onSave: () => void; onCancel: () => void; onEdit: (entry: CalendarEntry) => void; onDelete: (entry: CalendarEntry) => void;
};

export function EntryForm({ period, values, editing, busy, entries, days, onPeriod, onValues, onSave, onCancel, onEdit, onDelete }: Props) {
  const { startsOn, endsOn } = period;
  const school = values.kind === "school";
  const validPeriod = Boolean(startsOn && endsOn && startsOn <= endsOn);
  const severalDays = validPeriod && startsOn !== endsOn;
  const existing = startsOn === endsOn ? entries.get(startsOn) : undefined;
  // An entry can become another kind only within its own table.
  const kinds = entryKinds.filter((kind) => !editing || (kind === "school") === (editing.kind === "school"));
  const selected = validPeriod ? eachDay(startsOn, endsOn).slice(0, 367) : [];
  const count = selected.filter((date) => {
    const taken = entries.get(date);
    if ((taken && taken.id !== editing?.id) || days.get(date)?.closed) return false;
    return school ? !severalDays || values.weekdays.includes(isoWeekday(date)) : countsAsWorkday(values.kind, date, days.get(date)?.targetMinutes ?? null);
  }).length;
  const creditValid = !school || parseDuration(values.credit) !== null;

  if (existing && !editing) {
    return (
      <div className={"zeit-kind-" + existing.kind + " mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--line)] p-4 text-sm"}>
        <span className="flex items-center gap-2"><i className="zeit-kind-dot" /><span><strong>{existing.description || kindLabels[existing.kind]}</strong> · {formatCalendarDate(existing.startsOn)}{existing.endsOn !== existing.startsOn && " – " + formatCalendarDate(existing.endsOn)}</span></span>
        <span className="flex gap-4"><button onClick={() => onEdit(existing)} className={editLink}>Bearbeiten</button><button disabled={busy} onClick={() => onDelete(existing)} className={deleteLink}>Löschen</button></span>
      </div>
    );
  }

  return (
    <form className="mt-5" onSubmit={(event) => { event.preventDefault(); onSave(); }}>
      <div className="grid grid-cols-2 gap-3">
        <Field label={editing && school ? "Datum" : "Von"} type="date" required value={startsOn} onChange={(event) => onPeriod({ startsOn: event.target.value, endsOn: (editing && school) || event.target.value > endsOn ? event.target.value : endsOn })} />
        {!(editing && school) && <Field label="Bis" type="date" required min={startsOn} value={endsOn} onChange={(event) => onPeriod({ startsOn, endsOn: event.target.value })} />}
      </div>
      <fieldset className="mt-4">
        <legend className="text-sm font-semibold">Was möchtest du eintragen?</legend>
        <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
          {kinds.map((kind) => (
            <label key={kind} className={"zeit-kind-tile zeit-kind-" + kind}>
              <input type="radio" name="kind" className="sr-only" checked={values.kind === kind} onChange={() => onValues({ ...values, kind })} />
              <i className="zeit-kind-dot" /><span>{kindLabels[kind]}<small>{explanations[kind]}</small></span>
            </label>
          ))}
        </div>
      </fieldset>
      {school ? (
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <Field label="Gutschrift pro Tag (Stunden, z. B. 8:00)" inputMode="text" required aria-invalid={!creditValid} disabled={values.status === "cancelled"} value={values.credit} onChange={(event) => onValues({ ...values, credit: event.target.value })} />
          {editing && <Select label="Status" value={values.status} onChange={(event) => onValues({ ...values, status: event.target.value })} options={[["scheduled", "Geplant"], ["attended", "Besucht"], ["cancelled", "Ausgefallen"]]} />}
          {!editing && severalDays && (
            <fieldset className="sm:col-span-2">
              <legend className="text-sm font-semibold">An diesen Wochentagen</legend>
              <div className="mt-2 flex flex-wrap gap-x-4 gap-y-2">
                {weekdays.map((name, index) => (
                  <label key={name} className="flex items-center gap-1.5">
                    <input type="checkbox" checked={values.weekdays.includes(index + 1)} onChange={(event) => onValues({ ...values, weekdays: event.target.checked ? [...values.weekdays, index + 1] : values.weekdays.filter((day) => day !== index + 1) })} />{name}
                  </label>
                ))}
              </div>
            </fieldset>
          )}
        </div>
      ) : <div className="mt-4 grid"><Field label="Bezeichnung (optional)" maxLength={200} placeholder={values.kind === "day_off" ? "z. B. Umzug" : ""} value={values.description} onChange={(event) => onValues({ ...values, description: event.target.value })} /></div>}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button disabled={busy || !validPeriod || !creditValid || (school && !editing && severalDays && !values.weekdays.length)} className={primaryButton}>{editing ? "Änderungen speichern" : (values.kind === "day_off" ? "Freien Tag" : kindLabels[values.kind]) + " eintragen"}</button>
        {editing && <button type="button" onClick={onCancel} className={secondaryButton}>Abbrechen</button>}
        <span className="text-sm text-[var(--muted)]">
          {validPeriod ? count + (school ? (count === 1 ? " Schultag" : " Schultage") : count === 1 ? " Arbeitstag" : " Arbeitstage") : "Bitte einen gültigen Zeitraum wählen."}
          {school && creditValid && values.status !== "cancelled" && " je " + formatMinutes(parseDuration(values.credit) ?? 0) + " h"}
        </span>
      </div>
      {!editing && severalDays && <p className="mt-2 text-xs text-[var(--muted)]">Bereits belegte Tage, zum Beispiel Feiertage im Urlaub, bleiben unverändert.</p>}
    </form>
  );
}
