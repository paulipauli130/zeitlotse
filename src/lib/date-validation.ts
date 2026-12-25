import { z } from "zod";

export function isValidCalendarDate(value: string): boolean {
  // PostgreSQL knows no year 0.
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000")) return false;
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
