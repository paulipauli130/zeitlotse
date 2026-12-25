import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { selectPublicHolidays, type PublicHoliday } from "@/domain/holiday/public-holidays";
import { readLimitedBody } from "@/server/request-body";
import { ensureWorkday } from "@/server/workdays";

/** Asks the holiday service. Never call this inside a transaction: no connection may wait for it. */
export async function loadPublicHolidays(year: number, federalState: string): Promise<PublicHoliday[]> {
  const response = await fetch(`https://nagerholidays.com/api/v4/Holidays/DE/${year}`, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(12_000),
    cache: "no-store",
    redirect: "error",
  });
  if (!response.ok) throw new Error("HOLIDAY_SOURCE_UNAVAILABLE");
  const body = await readLimitedBody(response, 256 * 1024);
  if (!body) throw new Error("HOLIDAY_SOURCE_INVALID");
  return selectPublicHolidays(JSON.parse(new TextDecoder().decode(body)), year, federalState);
}

/** Enters the holidays on free days and returns their dates. */
export async function insertPublicHolidays(client: PoolClient, userId: string, holidays: PublicHoliday[]): Promise<string[]> {
  const dates: string[] = [];
  for (const holiday of holidays) {
    const inserted = await client.query(
      `INSERT INTO absences (user_id, absence_type, starts_on, ends_on, description, status, idempotency_key)
       SELECT $1, 'public_holiday', $2::date, $2::date, $3, 'confirmed', $4
       WHERE NOT EXISTS (SELECT 1 FROM absences WHERE user_id = $1 AND status = 'confirmed' AND starts_on <= $2::date AND ends_on >= $2::date)
         AND NOT EXISTS (SELECT 1 FROM school_days WHERE user_id = $1 AND local_date = $2::date AND status <> 'cancelled')
         AND NOT EXISTS (SELECT 1 FROM workdays WHERE user_id = $1 AND local_date = $2::date AND status = 'closed')`,
      [userId, holiday.date, holiday.name, randomUUID()],
    );
    if (!inserted.rowCount) continue;
    dates.push(holiday.date);
    await ensureWorkday(client, userId, holiday.date);
  }
  return dates;
}
