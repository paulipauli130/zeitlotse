import { isoWeekday, type EntryKind } from "./entries";

/** Whether a day counts, e.g. as a day of vacation. Without a work schedule Monday to Friday count. */
export function countsAsWorkday(kind: EntryKind, date: string, targetMinutes: number | null): boolean {
  if (kind === "school" || kind === "standby") return true;
  return targetMinutes === null ? isoWeekday(date) <= 5 : targetMinutes > 0;
}

type CountedDay = { local_date: string; targetMinutes: number | null; scheduledMinutes: number | null };

/** Days of one kind within a report; a half day counts as 0.5. */
export function countDays(days: readonly CountedDay[], details: ReadonlyMap<string, { kind: EntryKind | null; halfDay: boolean }>, kind: EntryKind): number {
  return days.reduce((sum, day) => {
    const detail = details.get(day.local_date);
    // Unpaid leave lowers the target, which then says nothing about the hours of the day.
    if (detail?.kind !== kind || !countsAsWorkday(kind, day.local_date, kind === "leave_unpaid" ? day.scheduledMinutes : day.targetMinutes)) return sum;
    return sum + (detail.halfDay ? 0.5 : 1);
  }, 0);
}
