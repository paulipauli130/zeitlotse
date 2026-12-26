import { entryKinds, kindLabels, type EntryKind } from "@/domain/calendar/entries";

export const kindExplanations: Record<EntryKind, string> = {
  vacation: "Sollzeit wird gutgeschrieben",
  sickness: "Sollzeit wird gutgeschrieben",
  public_holiday: "Sollzeit wird gutgeschrieben",
  day_off: "Bezahlt frei, z. B. Sonderurlaub",
  flex_day: "Baut Überstunden ab",
  leave_paid: "Sollzeit wird gutgeschrieben",
  leave_unpaid: "Sollzeit entfällt, Gleitzeitkonto bleibt gleich",
  school: "Stunden selbst festlegen",
  standby: "Eigene Stunden, auch zusätzlich zum Arbeitstag",
};

/** Chooses which kinds of entries the calendar offers. */
export function KindPicker({ value, onChange }: { value: EntryKind[]; onChange: (kinds: EntryKind[]) => void }) {
  return (
    <fieldset className="mt-4">
      <legend className="text-sm font-semibold">Im Kalender anbieten</legend>
      <div className="mt-2 grid gap-2 sm:grid-cols-2">
        {entryKinds.map((kind) => (
          <label key={kind} className={"zeit-kind-tile zeit-kind-" + kind}>
            <input type="checkbox" checked={value.includes(kind)} onChange={(event) => onChange(event.target.checked ? [...value, kind] : value.filter((other) => other !== kind))} />
            <i className="zeit-kind-dot" /><span>{kindLabels[kind]}<small>{kindExplanations[kind]}</small></span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
