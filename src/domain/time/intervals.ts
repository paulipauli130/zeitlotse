import { minutes, type Minutes } from "./duration";

export interface TimeInterval {
  /** ISO-8601 timestamp with an explicit UTC offset or Z suffix. */
  start: string;
  /** ISO-8601 timestamp with an explicit UTC offset or Z suffix. */
  end: string;
}

export interface WorkTimeSummary {
  grossMinutes: Minutes;
  deductedBreakMinutes: Minutes;
  netMinutes: Minutes;
}

function toEpochMinute(value: string): number {
  if (!/(?:Z|[+-][0-9]{2}:[0-9]{2})$/i.test(value)) {
    throw new RangeError("Zeitstempel benötigen eine explizite Zeitzone (Z oder UTC-Offset).");
  }
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp)) throw new RangeError(`Ungültiger Zeitstempel: ${value}`);
  if (timestamp % 60_000 !== 0) throw new RangeError("Zeitstempel müssen minutengenau sein.");
  return timestamp / 60_000;
}

function normalize(interval: TimeInterval): { start: number; end: number } {
  const start = toEpochMinute(interval.start);
  const end = toEpochMinute(interval.end);
  if (end <= start) throw new RangeError("Das Ende eines Zeitintervalls muss nach dem Start liegen.");
  return { start, end };
}

function sumIntervals(intervals: { start: number; end: number }[]): number {
  return intervals.reduce((total, interval) => total + interval.end - interval.start, 0);
}

function mergeIntervals(intervals: { start: number; end: number }[]): { start: number; end: number }[] {
  const sorted = [...intervals].sort((a, b) => a.start - b.start || a.end - b.end);
  const merged: { start: number; end: number }[] = [];
  for (const current of sorted) {
    const previous = merged.at(-1);
    if (!previous || current.start > previous.end) merged.push({ ...current });
    else previous.end = Math.max(previous.end, current.end);
  }
  return merged;
}

function assertNoOverlappingWork(intervals: { start: number; end: number }[]): void {
  const sorted = [...intervals].sort((a, b) => a.start - b.start);
  for (let index = 1; index < sorted.length; index += 1) {
    if (sorted[index]!.start < sorted[index - 1]!.end) {
      throw new RangeError("Arbeitsintervalle dürfen sich nicht überschneiden.");
    }
  }
}

/**
 * Calculates elapsed work minutes from absolute timestamps. Break intervals are
 * intersected with work intervals and merged first, so overlapping automatic
 * and manual breaks can never be deducted twice. Explicit offsets make DST
 * transitions unambiguous.
 */
export function calculateWorkTime(
  workIntervals: TimeInterval[],
  breakIntervals: TimeInterval[],
): WorkTimeSummary {
  const work = workIntervals.map(normalize);
  const breaks = breakIntervals.map(normalize);
  assertNoOverlappingWork(work);

  const gross = sumIntervals(work);
  const relevantBreaks = breaks.flatMap((pause) =>
    work.flatMap((shift) => {
      const start = Math.max(pause.start, shift.start);
      const end = Math.min(pause.end, shift.end);
      return end > start ? [{ start, end }] : [];
    }),
  );
  const deducted = sumIntervals(mergeIntervals(relevantBreaks));

  return {
    grossMinutes: minutes(gross),
    deductedBreakMinutes: minutes(deducted),
    netMinutes: minutes(gross - deducted),
  };
}

/** Signed balance: positive means overtime, negative means deficit. */
export function calculateDailyBalance(actualMinutes: Minutes, targetMinutes: Minutes): number {
  return actualMinutes - targetMinutes;
}
