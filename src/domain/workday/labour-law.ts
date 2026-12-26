/** Start and end in minutes since the epoch. */
export type Span = readonly [start: number, end: number];
export type LabourHint = { date: string; kind: "break" | "stretch" | "daily" | "rest"; minutes: number; limit: number };

/** Shorter interruptions are not a break (§ 4 ArbZG, § 11 JArbSchG). */
export const MIN_BREAK = 15;
/** A pause of this length after midnight separates two shifts instead of belonging to one. */
const SHIFT_GAP = 180;

const adult = { stretch: 360, daily: 600, rest: 660, breaks: [[540, 45], [360, 30]] };
const minor = { stretch: 270, daily: 480, rest: 720, breaks: [[360, 60], [270, 30]] };

const byStart = (a: Span, b: Span) => a[0] - b[0];

/** Work without its breaks, in order. One pass over both sorted lists, so many bookings stay cheap. */
function subtract(work: readonly Span[], breaks: readonly Span[]): Span[] {
  const pauses: Array<[number, number]> = [];
  for (const [from, to] of [...breaks].sort(byStart)) {
    const last = pauses.at(-1);
    if (last && from <= last[1]) last[1] = Math.max(last[1], to);
    else pauses.push([from, to]);
  }
  const parts: Span[] = [];
  let first = 0;
  for (const [start, end] of [...work].sort(byStart)) {
    while (first < pauses.length && pauses[first][1] <= start) first++;
    let position = start;
    for (let index = first; index < pauses.length && pauses[index][0] < end; index++) {
      if (pauses[index][0] > position) parts.push([position, pauses[index][0]]);
      position = Math.max(position, pauses[index][1]);
    }
    if (position < end) parts.push([position, end]);
  }
  return parts;
}

type Rules = typeof adult;
export type Shift = { date: string; /** Minutes since the shift before. */ gap: number; rules: Rules; parts: Span[] };

/** Work without breaks, grouped into shifts. A shift belongs to the day it starts on; days before minorUntil follow the JArbSchG. */
export function toShifts(work: readonly Span[], breaks: readonly Span[], dateOf: (minute: number) => string, minorUntil: string | null): Shift[] {
  const shifts: Shift[] = [];
  for (const part of subtract(work, breaks)) {
    const date = dateOf(part[0]);
    const shift = shifts.at(-1);
    const gap = shift ? part[0] - shift.parts.at(-1)![1] : Infinity;
    const rules = minorUntil && date < minorUntil ? minor : adult;
    if (shift && (gap < SHIFT_GAP || (date === shift.date && gap < rules.rest))) shift.parts.push(part);
    else shifts.push({ date, gap, rules, parts: [part] });
  }
  return shifts;
}

export const workedMinutes = ({ parts }: Shift) => parts.reduce((sum, [start, end]) => sum + end - start, 0);

/** Breaks, uninterrupted work and daily hours of one shift. */
export function shiftHints(shift: Shift): LabourHint[] {
  const { date, rules, parts } = shift;
  const hints: LabourHint[] = [];
  const worked = workedMinutes(shift);
  let rested = 0, stretch = 0, longest = 0;
  parts.forEach(([start, end], index) => {
    const gap = index ? start - parts[index - 1][1] : 0;
    if (gap >= MIN_BREAK) { rested += gap; stretch = 0; }
    stretch += end - start;
    longest = Math.max(longest, stretch);
  });
  const required = rules.breaks.find(([above]) => worked > above)?.[1] ?? 0;
  if (rested < required) hints.push({ date, kind: "break", minutes: rested, limit: required });
  else if (longest > rules.stretch) hints.push({ date, kind: "stretch", minutes: longest, limit: rules.stretch });
  if (worked > rules.daily) hints.push({ date, kind: "daily", minutes: worked, limit: rules.daily });
  return hints;
}

/**
 * General rules for breaks, daily hours and rest, as hints only. Exceptions from collective agreements,
 * weekly averages and night or Sunday work are not considered. Work is judged per shift, not per calendar day.
 */
export function labourHints(work: readonly Span[], breaks: readonly Span[], dateOf: (minute: number) => string, minorUntil: string | null): LabourHint[] {
  return toShifts(work, breaks, dateOf, minorUntil).flatMap((shift) => [
    ...(shift.gap < shift.rules.rest ? [{ date: shift.date, kind: "rest" as const, minutes: shift.gap, limit: shift.rules.rest }] : []),
    ...shiftHints(shift),
  ]);
}

export function hintText({ kind, minutes, limit }: LabourHint, hours: (minutes: number) => string): string {
  if (kind === "break") return minutes + " Minuten Pause, vorgeschrieben sind mindestens " + limit + ". Es zählen Pausen ab 15 Minuten.";
  if (kind === "stretch") return hours(minutes) + " h ohne Pause gearbeitet, erlaubt sind höchstens " + hours(limit) + " h am Stück.";
  if (kind === "daily") return hours(minutes) + " h gearbeitet, erlaubt sind in der Regel höchstens " + hours(limit) + " h am Tag.";
  return "Nur " + hours(minutes) + " h Ruhezeit seit dem letzten Arbeitsende, vorgeschrieben sind mindestens " + hours(limit) + " h.";
}
