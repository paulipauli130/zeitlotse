import { z } from "zod";

export function isValidCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T00:00:00.000Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

/** Validate both the ISO date shape and that the date exists on the Gregorian calendar. */
export const calendarDateSchema = z
  .string()
  .refine(isValidCalendarDate, "Ungültiges Kalenderdatum.");

/** Validate an ISO timestamp with an explicit UTC offset and a real calendar date. */
export const offsetDateTimeSchema = z
  .string()
  .datetime({ offset: true })
  .refine((value) => isValidCalendarDate(value.slice(0, 10)), "Ungültiges Kalenderdatum.");

export const daysBetween = (from: string, to: string) => (Date.parse(to + "T00:00:00Z") - Date.parse(from + "T00:00:00Z")) / 86_400_000;

export function addDays(date: string, days: number): string {
  return new Date(Date.parse(date + "T00:00:00Z") + days * 86_400_000).toISOString().slice(0, 10);
}
