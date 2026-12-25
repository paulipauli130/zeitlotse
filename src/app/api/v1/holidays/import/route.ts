import { z } from "zod";
import type { PublicHoliday } from "@/domain/holiday/public-holidays";
import { ApiError, audit, postRoute, withUserTransaction } from "@/server/api";
import { insertPublicHolidays, loadPublicHolidays } from "@/server/holidays";
import { states } from "@/server/profile";

export const runtime = "nodejs";
const schema = z.object({ federalState: z.enum(states), year: z.number().int().min(2000).max(2100) });

export const POST = postRoute({ schema, invalid: "Ungültiges Bundesland oder Zieljahr.", failed: "Feiertage konnten nicht gespeichert werden. Es wurden keine Änderungen übernommen." }, async ({ userId, value: { federalState, year } }) => {
  let holidays: PublicHoliday[];
  try { holidays = await loadPublicHolidays(year, federalState); }
  catch { throw new ApiError("Die Feiertagsdaten konnten gerade nicht vom Feiertagsdienst geladen werden. Es wurden keine Einträge angelegt.", 502); }
  // Only now is a transaction opened: no database connection waits for the external service.
  return withUserTransaction(userId, async (client) => {
    const dates = await insertPublicHolidays(client, userId, holidays);
    await client.query("UPDATE app_users SET federal_state = $2, updated_at = now() WHERE id = $1", [userId, federalState]);
    const counts = { created: dates.length, skipped: holidays.length - dates.length };
    await audit(client, userId, { action: "public_holidays.imported", entityType: "public_holiday", details: { federalState, year, ...counts } });
    return { body: { year, federalState, ...counts, dates } };
  });
});
