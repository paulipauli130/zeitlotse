import Link from "next/link";
import { deleteLink, editLink, Field, primaryButton, secondaryButton, Select, weekdays } from "@/app/settings/ui";
import { kindExplanations } from "@/components/kind-picker";
import { countsAsWorkday } from "@/domain/calendar/count";
import { eachDay, entryKinds, isoWeekday, kindLabels, type EntryKind } from "@/domain/calendar/entries";
import { formatCalendarDate, formatDays, parseDuration } from "@/lib/format";
import { useAccount } from "@/components/account";
import { useHours } from "@/components/time-format";
import type { CalendarDay, CalendarEntry, Period } from "./types";

export type FormValues = { kind: EntryKind; description: string; halfDay: boolean; credit: string; duration: string; counted: string; weekdays: number[]; status: string };
export const emptyForm: FormValues = { kind: "vacation", description: "", halfDay: false, credit: "8:00", duration: "", counted: "0:00", weekdays: [1, 2, 3, 4, 5], status: "scheduled" };

export const isHalfDay = (values: FormValues, period: Period) => values.halfDay && values.kind === "vacation" && period.startsOn === period.endsOn;

type Props = {
  offered: EntryKind[];
  period: Period; values: FormValues; editing: CalendarEntry | null; busy: boolean;
  entries: Map<string, CalendarEntry>; standby: Map<string, CalendarEntry>; days: Map<string, CalendarDay>;
  onPeriod: (period: Period) => void; onValues: (values: FormValues) => void;
  onSave: () => void; onCancel: () => void; onEdit: (entry: CalendarEntry) => void; onDelete: (entry: CalendarEntry) => void;
};

export function EntryForm({ offered, period, values, editing, busy, entries, standby, days, onPeriod, onValues, onSave, onCancel, onEdit, onDelete }: Props) {
  const hours = useHours();
  const { employer } = useAccount();
  const { startsOn, endsOn } = period;
  const school = values.kind === "school";
  const validPeriod = Boolean(startsOn && endsOn && startsOn <= endsOn);
  const severalDays = validPeriod && startsOn !== endsOn;
  const duty = values.kind === "standby";
  const singleDate = editing?.kind === "school" || editing?.kind === "standby";
  const existing = startsOn === endsOn && !editing ? [entries.get(startsOn), standby.get(startsOn)].flatMap((entry) => entry ?? []) : [];
  // School and standby are records of their own; only the other kinds can be turned into each other.
  const kinds = entryKinds.filter((kind) => editing
    ? kind === editing.kind || (!singleDate && kind !== "school" && kind !== "standby" && offered.includes(kind))
    : offered.includes(kind) && !existing.some((entry) => (entry.kind === "standby") === (kind === "standby")));
  const duration = parseDuration(values.duration);
  const counted = parseDuration(values.counted);
  const selected = validPeriod ? eachDay(startsOn, endsOn).slice(0, 367) : [];
  const count = selected.filter((date) => {
    const taken = (duty ? standby : entries).get(date);
    const closed = days.get(date)?.closed && (!duty || counted);
    if ((taken && taken.id !== editing?.id) || closed) return false;
    return school || duty ? !severalDays || values.weekdays.includes(isoWeekday(date)) : countsAsWorkday(values.kind, date, days.get(date)?.targetMinutes ?? null);
  }).length * (isHalfDay(values, period) ? 0.5 : 1);
  const hoursValid = school ? parseDuration(values.credit) !== null : !duty || (Boolean(duration) && counted !== null && counted <= (duration ?? 0));
  const countText = school ? ["Schultag", "Schultage"] : duty ? ["Tag", "Tage"] : ["Arbeitstag", "Arbeitstage"];
  const dayHours = school ? parseDuration(values.credit) : duty ? duration : null;

  const cards = existing.map((entry) => (
    <div key={entry.id} className={"zeit-kind-" + entry.kind + " mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--line)] p-4 text-sm"}>
      <span className="flex items-center gap-2"><i className="zeit-kind-dot" /><span><strong>{entry.description || kindLabels[entry.kind]}</strong>{entry.halfDay && " (halber Tag)"} · {formatCalendarDate(entry.startsOn)}{entry.endsOn !== entry.startsOn && " – " + formatCalendarDate(entry.endsOn)}{entry.durationMinutes !== null && " · " + hours(entry.durationMinutes) + " h"}</span></span>
      <span className="flex gap-4"><button onClick={() => onEdit(entry)} className={editLink}>Bearbeiten</button><button disabled={busy} onClick={() => onDelete(entry)} className={deleteLink}>Löschen</button></span>
    </div>
  ));
  if (!kinds.length) return <>{cards}</>;
  if (!kinds.includes(values.kind)) {
    // The day already has an entry of the chosen kind, so only the remaining kinds are offered.
    return <>{cards}<button type="button" onClick={() => onValues({ ...values, kind: kinds[0] })} className={"mt-4 text-sm " + secondaryButton}>{kinds.length === 1 ? kindLabels[kinds[0]] + " zusätzlich eintragen" : "Weiteren Eintrag hinzufügen"}</button></>;
  }

  return (
    <>{cards}
    <form className="mt-5" onSubmit={(event) => { event.preventDefault(); onSave(); }}>
      <div className="grid grid-cols-2 gap-3">
        <Field label={singleDate ? "Datum" : "Von"} type="date" required value={startsOn} onChange={(event) => onPeriod({ startsOn: event.target.value, endsOn: singleDate || event.target.value > endsOn ? event.target.value : endsOn })} />
        {!singleDate && <Field label="Bis" type="date" required min={startsOn} value={endsOn} onChange={(event) => onPeriod({ startsOn, endsOn: event.target.value })} />}
      </div>
      <fieldset className="mt-4">
        <legend className="text-sm font-semibold">Was möchtest du eintragen?</legend>
        <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
          {kinds.map((kind) => (
            <label key={kind} className={"zeit-kind-tile zeit-kind-" + kind}>
              <input type="radio" name="kind" className="sr-only" checked={values.kind === kind} onChange={() => onValues({ ...values, kind, weekdays: kind === "standby" ? [1, 2, 3, 4, 5, 6, 7] : [1, 2, 3, 4, 5] })} />
              <i className="zeit-kind-dot" /><span>{kindLabels[kind]}<small>{kindExplanations[kind]}</small></span>
            </label>
          ))}
        </div>
        {!employer && <Link href="/settings#entry-kinds" className={"mt-2 inline-block text-xs " + editLink}>Auswahl der Vorlagen ändern</Link>}
      </fieldset>
      {school ? (
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <Field label="Gutschrift pro Tag (Stunden, z. B. 8:00)" inputMode="text" required aria-invalid={!hoursValid} disabled={values.status === "cancelled"} value={values.credit} onChange={(event) => onValues({ ...values, credit: event.target.value })} />
          {editing && <Select label="Status" value={values.status} onChange={(event) => onValues({ ...values, status: event.target.value })} options={[["scheduled", "Geplant"], ["attended", "Besucht"], ["cancelled", "Ausgefallen"]]} />}
        </div>
      ) : duty ? (
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <Field label="Bereitschaft pro Tag (Stunden, z. B. 15:00)" inputMode="text" required aria-invalid={values.duration !== "" && !duration} value={values.duration} onChange={(event) => onValues({ ...values, duration: event.target.value })} />
          <Field label="Davon als Arbeitszeit angerechnet" inputMode="text" required aria-invalid={counted === null || counted > (duration ?? 1440)} value={values.counted} onChange={(event) => onValues({ ...values, counted: event.target.value })} />
          <p className="text-xs text-[var(--muted)] sm:col-span-2">Bei 0:00 wird die Bereitschaft nur dokumentiert und verändert dein Gleitzeitkonto nicht. Einsätze während der Bereitschaft stempelst du wie normale Arbeitszeit.</p>
          <div className="grid sm:col-span-2"><Field label="Bezeichnung (optional)" maxLength={200} placeholder="z. B. Winterdienst" value={values.description} onChange={(event) => onValues({ ...values, description: event.target.value })} /></div>
        </div>
      ) : <div className="mt-4 grid"><Field label="Bezeichnung (optional)" maxLength={200} placeholder={values.kind === "day_off" ? "z. B. Umzug" : ""} value={values.description} onChange={(event) => onValues({ ...values, description: event.target.value })} /></div>}
          {values.kind === "vacation" && validPeriod && !severalDays && <label className="mt-4 flex items-center gap-3 text-sm"><input type="checkbox" checked={values.halfDay} onChange={(event) => onValues({ ...values, halfDay: event.target.checked })} />Nur ein halber Tag, die andere Hälfte arbeite ich</label>}
          {(school || duty) && !editing && severalDays && (
            <fieldset className="mt-4">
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
      {employer && !school && <p className="mt-2 text-xs text-[var(--muted)]">Die Bezeichnung sehen die Person und alle Administratoren. Trage dort keine Diagnosen oder andere Gesundheitsangaben ein.</p>}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button disabled={busy || !validPeriod || !hoursValid || ((school || duty) && !editing && severalDays && !values.weekdays.length)} className={primaryButton}>{editing ? "Änderungen speichern" : (values.kind === "day_off" ? "Freien Tag" : kindLabels[values.kind]) + " eintragen"}</button>
        {editing && <button type="button" onClick={onCancel} className={secondaryButton}>Abbrechen</button>}
        <span className="text-sm text-[var(--muted)]">
          {validPeriod ? formatDays(count) + " " + countText[count === 1 ? 0 : 1] : "Bitte einen gültigen Zeitraum wählen."}
          {dayHours !== null && !(school && values.status === "cancelled") && " je " + hours(dayHours) + " h"}
        </span>
      </div>
      {!editing && severalDays && <p className="mt-2 text-xs text-[var(--muted)]">Bereits belegte Tage, zum Beispiel Feiertage im Urlaub, bleiben unverändert.</p>}
    </form></>
  );
}
