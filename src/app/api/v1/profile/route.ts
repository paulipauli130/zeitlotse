import { z } from "zod";
import { isTimezoneChangeAllowed } from "@/domain/profile/timezone";
import { pool } from "@/lib/auth";
import { ApiError, audit, readRoute, writeRoute } from "@/server/api";
import { isKnownTimezone } from "@/server/timezone";

export const runtime = "nodejs";

const states = ["BW", "BY", "BE", "BB", "HB", "HH", "HE", "MV", "NI", "NW", "RP", "SL", "SN", "ST", "SH", "TH"] as const;
const schema = z.object({ timezone: z.string().min(1).max(100).optional(), federalState: z.enum(states).nullable().optional() })
  .refine((value) => value.timezone !== undefined || value.federalState !== undefined);

export const GET = readRoute("Profil konnte nicht geladen werden.", async ({ userId }) =>
  (await pool.query("SELECT id, name, email, timezone, federal_state, created_at FROM app_users WHERE id = $1", [userId])).rows[0] ?? null);

export const PATCH = writeRoute({ schema, invalid: "Ungültige Profileinstellungen.", failed: "Profil konnte nicht gespeichert werden." }, async ({ client, userId, value }) => {
  const user = (await client.query("SELECT timezone, federal_state, EXISTS (SELECT 1 FROM workdays WHERE user_id = $1) AS has_workdays FROM app_users WHERE id = $1", [userId])).rows[0];
  const timezone = value.timezone ?? user.timezone;
  const federalState = value.federalState === undefined ? user.federal_state : value.federalState;
  if (timezone !== user.timezone && !await isKnownTimezone(timezone)) throw new ApiError("Diese IANA-Zeitzone ist nicht gültig.", 400);
  if (!isTimezoneChangeAllowed(user.timezone, timezone, user.has_workdays)) {
    throw new ApiError("Die Zeitzone kann nach der ersten erfassten Zeit oder angelegten Abwesenheit bzw. Berufsschule nicht mehr geändert werden, weil dies historische Tageszuordnungen verändern würde.");
  }
  await client.query("UPDATE app_users SET timezone = $2, federal_state = $3, updated_at = now() WHERE id = $1", [userId, timezone, federalState]);
  await audit(client, userId, { action: "profile.updated", entityType: "app_user", entityId: userId, details: { previous: { timezone: user.timezone, federalState: user.federal_state }, timezone, federalState } });
  return { body: { success: true, timezone, federalState } };
});
