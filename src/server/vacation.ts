import type { Pool, PoolClient } from "pg";
import { countsAsWorkday } from "@/domain/calendar/count";
import { eachDay } from "@/domain/calendar/entries";
import { vacationYear, type Entitlement } from "@/domain/calendar/vacation";
import { calculateDays } from "@/server/workdays";

export type VacationAccount = { year: number; days: number; carried: number; automatic: boolean; taken: number; planned: number; remaining: number };

/** Entitlement and use of one year; null while no entitlement is known. With `since`, nothing before that day counts or shows. */
export async function loadVacation(db: Pool | PoolClient, userId: string, year: number, since = "2000-01-01"): Promise<VacationAccount | null> {
  const entitlements = (await db.query(`SELECT year, days::float8 AS days, carried_days::float8 AS "carriedDays" FROM vacation_entitlements WHERE user_id = $1 AND year BETWEEN $3 AND $2`, [userId, year, Number(since.slice(0, 4))])).rows as Entitlement[];
  if (!entitlements.length) return null;
  const from = [Math.min(...entitlements.map((entry) => entry.year)) + "-01-01", since].sort()[1];
  const to = year + "-12-31";
  const absences = (await db.query(
    `SELECT GREATEST(starts_on, $2::date) AS from_date, LEAST(ends_on, $3::date) AS to_date, half_day FROM absences
     WHERE user_id = $1 AND absence_type = 'vacation' AND status = 'confirmed' AND starts_on <= $3::date AND ends_on >= $2::date`,
    [userId, from, to],
  )).rows;
  const today = (await db.query("SELECT (now() AT TIME ZONE timezone)::date AS today FROM app_users WHERE id = $1", [userId])).rows[0].today as string;
  const hours = new Map((await calculateDays(db, userId, from, to)).map((day) => [day.localDate, day.countedMinutes]));
  const used = new Map<number, number>();
  let taken = 0;
  for (const absence of absences) for (const date of eachDay(absence.from_date, absence.to_date)) {
    if (!countsAsWorkday("vacation", date, hours.get(date) ?? null)) continue;
    const share = absence.half_day ? 0.5 : 1;
    const own = Number(date.slice(0, 4));
    used.set(own, (used.get(own) ?? 0) + share);
    if (own === year && date <= today) taken += share;
  }
  const account = vacationYear(entitlements, (own) => used.get(own) ?? 0, year)!;
  const total = used.get(year) ?? 0;
  return { year, ...account, taken, planned: total - taken, remaining: account.days + account.carried - total };
}
