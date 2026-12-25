/** Minutes as h:mm, e.g. 495 → "8:15" and -30 → "−0:30". */
export function formatMinutes(minutes: number): string {
  const absolute = Math.abs(Math.trunc(minutes));
  return (minutes < 0 ? "−" : "") + Math.floor(absolute / 60) + ":" + String(absolute % 60).padStart(2, "0");
}

export type TimeFormat = "clock" | "decimal";

/** Minutes in the account's chosen form: 450 → "7:30" or "7,50". */
export function formatHours(minutes: number, format: TimeFormat): string {
  if (format === "clock") return formatMinutes(minutes);
  return (minutes < 0 ? "−" : "") + (Math.abs(minutes) / 60).toFixed(2).replace(".", ",");
}

/** Hours without superfluous zeros, for names and input fields: 2400 → "40", 2310 → "38,5". */
export const formatPlainHours = (minutes: number) => formatHours(minutes, "decimal").replace(/,?0+$/, (zeros) => zeros.startsWith(",") ? "" : zeros.replace(/0/g, ""));

/** Whole or half days: 12.5 → "12,5". */
export const formatDays = (days: number) => String(days).replace(".", ",").replace("-", "−");

/** Calendar date without any time zone conversion, e.g. "2026-12-04" → "Fr., 04.12.2026". */
export function formatCalendarDate(date: string): string {
  return new Intl.DateTimeFormat("de-DE", { weekday: "short", day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" }).format(new Date(date + "T00:00:00Z"));
}

/** Today's calendar date (YYYY-MM-DD) in the account's time zone. */
export function todayIn(timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

/** Reads hours typed as "8", "7:30" or "7,5" as minutes; null when unreadable or above the limit. */
export function parseHours(text: string, maxMinutes: number): number | null {
  const clock = /^(\d{1,4}):([0-5]\d)$/.exec(text.trim());
  const decimal = /^\d{1,4}([.,]\d{1,2})?$/.exec(text.trim());
  const minutes = clock ? Number(clock[1]) * 60 + Number(clock[2]) : decimal ? Math.round(Number(decimal[0].replace(",", ".")) * 60) : NaN;
  return minutes <= maxMinutes ? minutes : null;
}

/** Like parseHours, but also accepts a leading minus or plus. */
export function parseSignedHours(text: string, maxMinutes: number): number | null {
  const [, sign, rest] = /^\s*([-−+]?)(.*)$/.exec(text) ?? [];
  const minutes = parseHours(rest ?? "", maxMinutes);
  return minutes && /[-−]/.test(sign) ? -minutes : minutes;
}

/** A duration of at most one day. */
export const parseDuration = (text: string) => parseHours(text, 1440);
