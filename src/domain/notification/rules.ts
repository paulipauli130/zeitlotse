export const notificationEvents = ["missing_day", "open_interval", "balance", "day_closed", "target_reached"] as const;
export type NotificationEvent = typeof notificationEvents[number];

/** Yesterday is complete only once the morning has begun: phones may still deliver offline bookings. */
export const MISSING_DAY_HOUR = 8;
/** How far back missing days are looked for, e.g. after the server was switched off. */
export const MISSING_DAY_LOOKBACK = 7;
/** Older mails would only confuse, e.g. after days without a mail server. */
export const MAX_AGE_HOURS = 48;

const RETRY_MINUTES = [5, 15, 60, 240];
export const MAX_ATTEMPTS = RETRY_MINUTES.length + 1;

/** Minutes until the next try after the given number of attempts; null when it was the last one. */
export const retryDelay = (attempts: number): number | null => RETRY_MINUTES[attempts - 1] ?? null;

// Creating a formatter is far slower than using it.
const formats = new Map<string, Intl.DateTimeFormat>();

/** Calendar day and hour an instant has in the account's time zone. */
export function localClock(instant: Date, timeZone: string): { date: string; hour: number } {
  let format = formats.get(timeZone);
  if (!format) {
    format = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" });
    formats.set(timeZone, format);
  }
  const parts = Object.fromEntries(format.formatToParts(instant).map((part) => [part.type, part.value]));
  return { date: parts.year + "-" + parts.month + "-" + parts.day, hour: Number(parts.hour) };
}

export type DayState = { localDate: string; targetMinutes: number | null; recorded: boolean; closed: boolean };

/** Past working days without any booking or absence. Today is never missing yet. */
export function missingDays(days: DayState[], clock: { date: string; hour: number }, since: string): string[] {
  if (clock.hour < MISSING_DAY_HOUR) return [];
  return days
    .filter((day) => day.localDate < clock.date && day.localDate >= since && (day.targetMinutes ?? 0) > 0 && !day.recorded && !day.closed)
    .map((day) => day.localDate);
}

/** Compares instants, so neither midnight nor a clock change shifts the elapsed time. */
export const isOpenTooLong = (startsAt: Date, now: Date, thresholdMinutes: number): boolean =>
  now.getTime() - startsAt.getTime() >= thresholdMinutes * 60_000;

export type BalanceZone = "inside" | "above" | "below";

/** The thresholds themselves still count as inside. */
export function balanceZone(minutes: number, above: number | null, below: number | null): BalanceZone {
  if (above !== null && minutes > above) return "above";
  if (below !== null && minutes < below) return "below";
  return "inside";
}

/** Only entering a zone is worth a mail, not staying in it. */
export const entersZone = (previous: BalanceZone, current: BalanceZone): boolean => current !== "inside" && current !== previous;
