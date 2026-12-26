import { localClock } from "../notification/rules";
import { MIN_BREAK, shiftHints, toShifts, workedMinutes, type Span } from "./labour-law";

/** More than this on a day is only allowed when it evens out to it on average (§ 3 ArbZG). */
const AVERAGE_DAY = 480;

export type DayForecast = {
  /** End of work without any further break. */
  targetAt: string;
  /** Break still to be taken by then. */
  breakMinutes: number;
  /** End of work including that break; null when it would lie after midnight. */
  withBreakAt: string | null;
  /** "daily": the limit of the day would be exceeded. "average": allowed, but has to be evened out. */
  warning: "daily" | "average" | null;
  limitMinutes: number;
};

type Input = {
  /** Current time in minutes since the epoch. If a break is running, work is assumed to go on now. */
  now: number;
  timeZone: string;
  /** Today's hours less credits; null without a work schedule or when nothing is owed. */
  neededMinutes: number | null;
  /** Today's work so far. Breaks are already taken off, so they are not subtracted here again. */
  workedToday: number;
  /** Work and breaks of the running shift up to now, also from before midnight. */
  work: readonly Span[];
  breaks: readonly Span[];
  /** Null leaves out breaks and limits, because the account does not want such hints. */
  rules: { minorUntil: string | null } | null;
};

/** When today's work can end. Null when nothing is left to do or the day ends before, as work after midnight counts for tomorrow. */
export function forecastDayEnd({ now, timeZone, neededMinutes, workedToday, work, breaks, rules }: Input): DayForecast | null {
  const dateOf = (minute: number) => localClock(new Date(minute * 60_000), timeZone).date;
  const instant = (minute: number) => new Date(minute * 60_000).toISOString();
  const target = neededMinutes === null ? now : now + neededMinutes - workedToday;
  if (target <= now || dateOf(target) !== dateOf(now)) return null;
  if (!rules) return { targetAt: instant(target), breakMinutes: 0, withBreakAt: instant(target), warning: null, limitMinutes: 0 };

  // The rules judge the shift as if work went on without a break until the target.
  const before = toShifts(work, breaks, dateOf, rules.minorUntil).at(-1);
  const shift = toShifts([...work, [now, target]], breaks, dateOf, rules.minorUntil).at(-1)!;
  const hints = shiftHints(shift);
  const missing = hints.find((hint) => hint.kind === "break");
  // Too long without a break in the past cannot be made up for any more.
  const stretch = hints.some((hint) => hint.kind === "stretch") && !(before && shiftHints(before).some((hint) => hint.kind === "stretch"));
  const resting = before ? now - before.parts.at(-1)![1] : 0;
  let breakMinutes = 0;
  if (missing && resting >= MIN_BREAK) breakMinutes = missing.limit - missing.minutes;
  else if (missing || stretch) breakMinutes = Math.max(MIN_BREAK, missing ? missing.limit - missing.minutes : 0) - (resting < MIN_BREAK ? resting : 0);

  const withBreak = target + breakMinutes;
  const daily = hints.some((hint) => hint.kind === "daily");
  const average = !daily && workedMinutes(shift) > AVERAGE_DAY;
  return {
    targetAt: instant(target), breakMinutes, withBreakAt: dateOf(withBreak) === dateOf(now) ? instant(withBreak) : null,
    warning: daily ? "daily" : average ? "average" : null, limitMinutes: daily ? shift.rules.daily : AVERAGE_DAY,
  };
}
