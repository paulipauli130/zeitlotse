import { isoWeekday, kindLabels, monthWeeks, type EntryKind } from "@/domain/calendar/entries";
import { formatCalendarDate } from "@/lib/format";
import type { CalendarEntry, Period } from "./types";

const shortLabels: Record<EntryKind, string> = { vacation: "Urlaub", sickness: "Krank", public_holiday: "Feier\u00adtag", day_off: "Frei", flex_day: "Gleit\u00adtag", school: "Schule" };

export function MonthGrid({ month, today, entries, period, onSelect }: { month: string; today: string; entries: Map<string, CalendarEntry>; period: Period; onSelect: (date: string) => void }) {
  return (
    <div className="zeit-calendar mt-4">
      {["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"].map((day) => <div key={day} aria-hidden="true" className="zeit-calendar-head">{day}</div>)}
      {monthWeeks(month).flat().map((date) => {
        const entry = entries.get(date);
        const classes = ["zeit-calendar-day", entry && "zeit-kind-" + entry.kind, isoWeekday(date) > 5 && "is-weekend", date === today && "is-today", !date.startsWith(month) && "is-outside"];
        return (
          <button
            key={date} type="button" className={classes.filter(Boolean).join(" ")}
            aria-pressed={date >= period.startsOn && date <= period.endsOn}
            aria-label={formatCalendarDate(date) + (date === today ? ", heute" : "") + (entry ? ", " + (entry.description || kindLabels[entry.kind]) : "")}
            title={entry ? entry.description || kindLabels[entry.kind] : undefined}
            onClick={() => onSelect(date)}
          >
            <span className="zeit-calendar-number">{Number(date.slice(8))}</span>
            {entry && <span className="zeit-calendar-label">{shortLabels[entry.kind]}</span>}
          </button>
        );
      })}
    </div>
  );
}
