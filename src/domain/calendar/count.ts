import { isoWeekday, type EntryKind } from "./entries";

/** Whether a day counts, e.g. as a day of vacation. Without a work schedule Monday to Friday count. */
export function countsAsWorkday(kind: EntryKind, date: string, targetMinutes: number | null): boolean {
  if (kind === "school" || kind === "standby") return true;
  return targetMinutes === null ? isoWeekday(date) <= 5 : targetMinutes > 0;
}
