import { z } from "zod";
import { pool } from "@/lib/auth";
import { ApiError, audit, readRoute, writeRoute } from "@/server/api";
import { loadVacation } from "@/server/vacation";

export const runtime = "nodejs";

// A few years only, because every year between the first entry and the shown one is counted.
const year = z.coerce.number().int().refine((value) => Math.abs(value - new Date().getUTCFullYear()) <= 5);
const halves = z.number().multipleOf(0.5);
const schema = z.object({ year, days: halves.min(0).max(366), carriedDays: halves.min(-366).max(366).nullable() });

export const GET = readRoute("Urlaubskonto konnte nicht geladen werden.", async ({ userId, query, employer }) => {
  const parsed = year.safeParse(query.get("year") ?? "");
  if (!parsed.success) throw new ApiError("Das Urlaubskonto gibt es nur für fünf Jahre vor und nach dem aktuellen.", 400);
  return { account: await loadVacation(pool, userId, parsed.data, employer?.from) };
});

export const POST = writeRoute({ schema, invalid: "Bitte gib ganze oder halbe Urlaubstage an.", failed: "Urlaubsanspruch konnte nicht gespeichert werden." }, async ({ client, userId, value }) => {
  const previous = (await client.query('SELECT days::float8 AS days, carried_days::float8 AS "carriedDays" FROM vacation_entitlements WHERE user_id = $1 AND year = $2', [userId, value.year])).rows[0] ?? null;
  await client.query(
    `INSERT INTO vacation_entitlements (user_id, year, days, carried_days) VALUES ($1, $2, $3, $4)
     ON CONFLICT (user_id, year) DO UPDATE SET days = EXCLUDED.days, carried_days = EXCLUDED.carried_days`,
    [userId, value.year, value.days, value.carriedDays],
  );
  await audit(client, userId, { action: "vacation.entitlement_saved", entityType: "vacation_entitlement", details: { previous, ...value } });
  return { body: { account: await loadVacation(client, userId, value.year) } };
});
