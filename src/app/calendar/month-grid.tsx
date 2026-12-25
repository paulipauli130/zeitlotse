import { isoWeekday, kindLabels, monthWeeks, type EntryKind } from "@/domain/calendar/entries";
import { formatCalendarDate } from "@/lib/format";
import { useHours } from "@/components/time-format";
import type { CalendarEntry, Period } from "./types";

const shortLabels: Record<EntryKind, string> = { vacation: "Urlaub", sickness: "Krank", public_holiday: "Feier\u00adtag", day_off: "Frei", flex_day: "Gleit\u00adtag", leave_paid: "Bezahlt frei", leave_unpaid: "Unbe\u00adzahlt", school: "Schule", standby: "Bereit" };

export function MonthGrid({ month, today, entries, standby, period, onSelect }: { month: string; today: string; entries: Map<string, CalendarEntry>; standby: Map<string, CalendarEntry>; period: Period; onSelect: (date: string) => void }) {
  const hours = useHours();
  return (
    <div className="zeit-calendar mt-4">
      {["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"].map((day) => <div key={day} aria-hidden="true" className="zeit-calendar-head">{day}</div>)}
      {monthWeeks(month).flat().map((date) => {
        const duty = standby.get(date);
        const entry = entries.get(date) ?? duty;
        const labels = [entries.get(date), duty].flatMap((item) => item ? [item.kind === "standby" ? "Bereitschaft " + hours(item.durationMinutes ?? 0) + " h" : (item.description || kindLabels[item.kind]) + (item.halfDay ? " (halber Tag)" : "")] : []);
        const classes = ["zeit-calendar-day", entry && "zeit-kind-" + entry.kind, isoWeekday(date) > 5 && "is-weekend", date === today && "is-today", !date.startsWith(month) && "is-outside"];
        return (
          <button
            key={date} type="button" className={classes.filter(Boolean).join(" ")}
            aria-pressed={date >= period.startsOn && date <= period.endsOn}
            aria-label={formatCalendarDate(date) + (date === today ? ", heute" : "") + labels.map((label) => ", " + label).join("")}
            title={labels.join(", ") || undefined}
            onClick={() => onSelect(date)}
          >
            <span className="zeit-calendar-number">{Number(date.slice(8))}</span>
            {entry && <span className="zeit-calendar-label">{entry.halfDay && "½ "}{shortLabels[entry.kind]}</span>}
            {duty && entry !== duty && <span className="zeit-calendar-duty zeit-kind-standby" />}
          </button>
        );
      })}
    </div>
  );
}
