import { addDays } from "@/domain/time/calendar";

export const absenceKinds = ["vacation", "sickness", "public_holiday", "day_off", "flex_day", "leave_paid", "leave_unpaid"] as const;
export type AbsenceKind = (typeof absenceKinds)[number];
/** Standby may coincide with any other entry; all other kinds exclude each other. */
export const entryKinds = [...absenceKinds, "school", "standby"] as const;
export type EntryKind = (typeof entryKinds)[number];

export const kindLabels: Record<EntryKind, string> = {
  vacation: "Urlaub", sickness: "Krankheit", public_holiday: "Feiertag", day_off: "Freier Tag", flex_day: "Gleittag", leave_paid: "Freistellung bezahlt", leave_unpaid: "Freistellung unbezahlt", school: "Berufsschule", standby: "Bereitschaft",
};

/** The kinds an account wants to be offered, in the usual order. Null stands for all of them. */
export const offeredKinds = (chosen: readonly string[] | null): EntryKind[] => entryKinds.filter((kind) => !chosen || chosen.includes(kind));

/** Monday is 1 and Sunday is 7, as in the work schedules. */
export const isoWeekday = (date: string): number => new Date(date + "T00:00:00Z").getUTCDay() || 7;

export function eachDay(from: string, to: string): string[] {
  const dates: string[] = [];
  for (let date = from; date <= to; date = addDays(date, 1)) dates.push(date);
  return dates;
}

/** Splits a period into the parts that contain none of the occupied dates. */
export function freePeriods(from: string, to: string, occupied: ReadonlySet<string>): Array<{ startsOn: string; endsOn: string }> {
  const periods: Array<{ startsOn: string; endsOn: string }> = [];
  let extend = false;
  for (const date of eachDay(from, to)) {
    if (occupied.has(date)) { extend = false; continue; }
    if (extend) periods[periods.length - 1].endsOn = date;
    else periods.push({ startsOn: date, endsOn: date });
    extend = true;
  }
  return periods;
}

/** The weeks of a month from Monday to Sunday, including the days of the neighbouring months. */
export function monthWeeks(month: string): string[][] {
  const first = month + "-01";
  const start = addDays(first, 1 - isoWeekday(first));
  const weeks: string[][] = [];
  for (let monday = start; monday < first || monday.slice(0, 7) === month; monday = addDays(monday, 7)) {
    weeks.push(eachDay(monday, addDays(monday, 6)));
  }
  return weeks;
}

/** Month shifted by a number of months, e.g. ("2026-12", 1) → "2027-01". */
export function addMonths(month: string, count: number): string {
  const [year, number] = month.split("-").map(Number);
  return new Date(Date.UTC(year, number - 1 + count, 1)).toISOString().slice(0, 7);
}
