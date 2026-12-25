import type { Pool, PoolClient } from "pg";
import { defaultScheduleName, splitWeek } from "@/domain/schedule/week";
import { getAdminSettings } from "@/server/admin-settings";

/** Gives a new account what the administrator set for everyone, including the working hours it starts with. */
export async function applyAccountDefaults(db: Pool | PoolClient, userId: string, withSchedule = true): Promise<void> {
  const settings = await getAdminSettings(db);
  await db.query(
    `UPDATE app_users SET timezone = $2, employer = COALESCE(employer, $3), federal_state = COALESCE(federal_state, $4), time_format = $5 WHERE id = $1`,
    [userId, settings.defaultTimezone, settings.defaultEmployer || null, settings.defaultFederalState || null, settings.defaultTimeFormat],
  );
  if (withSchedule) await db.query(
    `INSERT INTO work_schedules (user_id, name, valid_from, monday_minutes, tuesday_minutes, wednesday_minutes, thursday_minutes, friday_minutes)
     SELECT $1, $2, (now() AT TIME ZONE timezone)::date, $3, $4, $5, $6, $7 FROM app_users WHERE id = $1
     ON CONFLICT (user_id, valid_from) DO NOTHING`,
    [userId, defaultScheduleName(settings.defaultWeekMinutes), ...splitWeek(settings.defaultWeekMinutes, [1, 2, 3, 4, 5]).slice(0, 5)],
  );
}
