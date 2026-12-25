/** Minutes as h:mm, e.g. 495 → "8:15" and -30 → "−0:30". */
export function formatMinutes(minutes: number): string {
  const absolute = Math.abs(Math.trunc(minutes));
  return (minutes < 0 ? "−" : "") + Math.floor(absolute / 60) + ":" + String(absolute % 60).padStart(2, "0");
}

/** Calendar date without any time zone conversion, e.g. "2026-12-04" → "Fr., 04.12.2026". */
export function formatCalendarDate(date: string): string {
  return new Intl.DateTimeFormat("de-DE", { weekday: "short", day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" }).format(new Date(date + "T00:00:00Z"));
}

/** Today's calendar date (YYYY-MM-DD) in the account's time zone. */
export function todayIn(timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}
