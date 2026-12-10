import { minutes, type Minutes } from "../time/duration";

export interface WorkScheduleVersion {
  id: string;
  /** Inclusive local calendar date, YYYY-MM-DD. */
  validFrom: string;
  /** Exclusive local calendar date, YYYY-MM-DD. Omit for an open-ended version. */
  validUntil?: string;
  /** Monday = 1 ... Sunday = 7. Values are canonical integer minutes. */
  targetMinutesByWeekday: Partial<Record<1 | 2 | 3 | 4 | 5 | 6 | 7, Minutes>>;
}

function assertLocalDate(value: string): void {
  if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(value)) throw new RangeError("Datum muss im Format YYYY-MM-DD angegeben werden.");
  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    throw new RangeError("Ungültiges Kalenderdatum.");
  }
}

export function findEffectiveSchedule(
  schedules: WorkScheduleVersion[],
  localDate: string,
): WorkScheduleVersion | null {
  assertLocalDate(localDate);
  const matching = schedules.filter((schedule) => {
    assertLocalDate(schedule.validFrom);
    if (schedule.validUntil) assertLocalDate(schedule.validUntil);
    if (schedule.validUntil && schedule.validUntil <= schedule.validFrom) {
      throw new RangeError(`Ungültiger Gültigkeitszeitraum für Arbeitszeitmodell ${schedule.id}.`);
    }
    return schedule.validFrom <= localDate && (!schedule.validUntil || localDate < schedule.validUntil);
  });

  if (matching.length > 1) throw new RangeError("Mehrere Arbeitszeitmodelle sind für diesen Tag gültig.");
  return matching[0] ?? null;
}

export function getTargetMinutesForDate(schedule: WorkScheduleVersion, localDate: string): Minutes {
  assertLocalDate(localDate);
  if (localDate < schedule.validFrom || (schedule.validUntil && localDate >= schedule.validUntil)) {
    throw new RangeError("Das Arbeitszeitmodell ist an diesem Tag nicht gültig.");
  }
  const date = new Date(`${localDate}T00:00:00.000Z`);
  const weekday = (date.getUTCDay() || 7) as 1 | 2 | 3 | 4 | 5 | 6 | 7;
  return schedule.targetMinutesByWeekday[weekday] ?? minutes(0);
}
