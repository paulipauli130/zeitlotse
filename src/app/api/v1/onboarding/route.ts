import { z } from "zod";
import type { PublicHoliday } from "@/domain/holiday/public-holidays";
import { addDays } from "@/domain/time/calendar";
import { calendarDateSchema } from "@/lib/date-validation";
import { ApiError, audit, postRoute, withUserTransaction } from "@/server/api";
import { bookAdjustment } from "@/server/balance-adjustments";
import { insertPublicHolidays, loadPublicHolidays } from "@/server/holidays";
import { profileFields, updateProfile } from "@/server/profile";
import { createSchedule, findUntouchedDefault, scheduleFields } from "@/server/schedules";
import { createTemplate, generateSchoolDays } from "@/server/school-templates";

export const runtime = "nodejs";

const schema = z.object({
  idempotencyKey: z.string().uuid(),
  /** Holidays and school days are entered from this day on. */
  startsOn: calendarDateSchema,
  profile: profileFields.optional(),
  schedule: scheduleFields.optional(),
  holidays: z.boolean().default(false),
  school: z.object({ weekdays: z.array(z.number().int().min(1).max(7)).min(1).max(7), creditMinutes: z.number().int().min(0).max(1440), endsOn: calendarDateSchema }).optional(),
  balanceMinutes: z.number().int().min(-1_000_000).max(1_000_000).default(0),
})
  .refine((value) => !value.holidays || value.profile?.federalState)
  .refine((value) => !value.school || value.school.endsOn >= value.startsOn);

type Result = { schedule: boolean; holidays: number; holidaysFailed: boolean; schoolDays: number; balanceMinutes: number };

/** At most three years, up to the one after the current or the first year. */
function holidayYears(startsOn: string): number[] {
  const first = Number(startsOn.slice(0, 4));
  const last = Math.max(first, new Date().getUTCFullYear()) + 1;
  return [last - 2, last - 1, last].filter((year) => year >= first);
}

/** Saves everything from the assistant at once, or nothing. Skipping it sends no data and only marks it as done. */
export const POST = postRoute({ schema, invalid: "Bitte prüfe deine Angaben.", failed: "Die Einrichtung konnte nicht gespeichert werden. Es wurden keine Änderungen übernommen." }, async ({ userId, value }) => {
  let holidays: PublicHoliday[] = [];
  let holidaysFailed = false;
  if (value.holidays && value.profile?.federalState) {
    const state = value.profile.federalState;
    try { holidays = (await Promise.all(holidayYears(value.startsOn).map((year) => loadPublicHolidays(year, state)))).flat().filter((holiday) => holiday.date >= value.startsOn); }
    // The rest is worth saving without them; the calendar can add holidays at any time.
    catch { holidaysFailed = true; }
  }
  return withUserTransaction(userId, async (client) => {
    const done = (await client.query("SELECT details FROM audit_events WHERE user_id = $1 AND action = 'onboarding.completed' AND entity_id = $2", [userId, value.idempotencyKey])).rows[0];
    if (done) return { body: done.details as Result };

    // The time zone first: it is fixed as soon as a day exists. Holidays before school, so school leaves them out.
    if (value.profile && Object.values(value.profile).some((field) => field !== undefined)) await updateProfile(client, userId, value.profile);
    if (value.schedule) {
      const placeholder = await findUntouchedDefault(client, userId);
      if (placeholder) await client.query("DELETE FROM work_schedules WHERE id = $1 AND user_id = $2", [placeholder, userId]);
      await createSchedule(client, userId, value.schedule);
    }
    const entered = await insertPublicHolidays(client, userId, holidays);
    let schoolDays = 0;
    if (value.school) {
      const { weekdays, creditMinutes, endsOn } = value.school;
      for (const weekday of new Set(weekdays)) await createTemplate(client, userId, { weekday, creditMinutes, validFrom: value.startsOn, validUntil: addDays(endsOn, 1) });
      schoolDays = await generateSchoolDays(client, userId, { startsOn: value.startsOn, endsOn });
    }
    if (value.balanceMinutes) {
      if ((await client.query("SELECT 1 FROM ledger_entries WHERE user_id = $1 LIMIT 1", [userId])).rowCount) throw new ApiError("Dein Gleitzeitkonto enthält bereits Buchungen. Passe den Saldo in den Auswertungen an.");
      await bookAdjustment(client, userId, { amountMinutes: value.balanceMinutes, reason: "Startsaldo bei der Einrichtung", idempotencyKey: value.idempotencyKey });
    }
    await client.query("UPDATE app_users SET onboarded_at = COALESCE(onboarded_at, now()), updated_at = now() WHERE id = $1", [userId]);
    const result: Result = { schedule: Boolean(value.schedule), holidays: entered.length, holidaysFailed, schoolDays, balanceMinutes: value.balanceMinutes };
    await audit(client, userId, { action: "onboarding.completed", entityType: "onboarding", entityId: value.idempotencyKey, details: result });
    return { body: result };
  });
});
