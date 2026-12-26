import type { PoolClient } from "pg";
import { z } from "zod";
import { entryKinds } from "@/domain/calendar/entries";
import { isTimezoneChangeAllowed } from "@/domain/profile/timezone";
import { calendarDateSchema } from "@/lib/date-validation";
import { ApiError, audit } from "@/server/api";
import { isKnownTimezone } from "@/server/timezone";

export const states = ["BW", "BY", "BE", "BB", "HB", "HH", "HE", "MV", "NI", "NW", "RP", "SL", "SN", "ST", "SH", "TH"] as const;
const detail = (max: number) => z.string().trim().max(max).transform((text) => text || null).nullable().optional();
export const profileFields = z.object({ timezone: z.string().min(1).max(100).optional(), federalState: z.enum(states).nullable().optional(), employer: detail(120), personnelNumber: detail(40), timeCardNumber: detail(40), timeFormat: z.enum(["clock", "decimal"]).optional(), labourHints: z.boolean().optional(), minorUntil: calendarDateSchema.nullable().optional(), entryKinds: z.array(z.enum(entryKinds)).min(1).max(entryKinds.length).optional() });

/** Changes only the given fields. */
export async function updateProfile(client: PoolClient, userId: string, value: z.infer<typeof profileFields>) {
  const user = (await client.query("SELECT timezone, federal_state, employer, personnel_number, time_card_number, time_format, labour_hints, minor_until, entry_kinds, EXISTS (SELECT 1 FROM workdays WHERE user_id = $1) AS has_workdays FROM app_users WHERE id = $1", [userId])).rows[0];
  const timezone = value.timezone ?? user.timezone;
  const federalState = value.federalState === undefined ? user.federal_state : value.federalState;
  if (timezone !== user.timezone && !await isKnownTimezone(timezone)) throw new ApiError("Diese IANA-Zeitzone ist nicht gültig.", 400);
  if (!isTimezoneChangeAllowed(user.timezone, timezone, user.has_workdays)) {
    throw new ApiError("Die Zeitzone kann nach der ersten erfassten Zeit oder angelegten Abwesenheit bzw. Berufsschule nicht mehr geändert werden, weil dies historische Tageszuordnungen verändern würde.");
  }
  const previous = { timezone: user.timezone, federalState: user.federal_state, employer: user.employer, personnelNumber: user.personnel_number, timeCardNumber: user.time_card_number, timeFormat: user.time_format, entryKinds: user.entry_kinds };
  const next = {
    timezone, federalState,
    employer: value.employer === undefined ? user.employer : value.employer,
    personnelNumber: value.personnelNumber === undefined ? user.personnel_number : value.personnelNumber,
    timeCardNumber: value.timeCardNumber === undefined ? user.time_card_number : value.timeCardNumber,
    timeFormat: value.timeFormat ?? user.time_format,
    // All of them is stored as null, so a kind added later is offered as well.
    entryKinds: value.entryKinds === undefined ? user.entry_kinds : entryKinds.every((kind) => value.entryKinds!.includes(kind)) ? null : entryKinds.filter((kind) => value.entryKinds!.includes(kind)),
  };
  await client.query(
    "UPDATE app_users SET timezone = $2, federal_state = $3, employer = $4, personnel_number = $5, time_card_number = $6, time_format = $7, entry_kinds = $8, updated_at = now() WHERE id = $1",
    [userId, next.timezone, next.federalState, next.employer, next.personnelNumber, next.timeCardNumber, next.timeFormat, next.entryKinds],
  );
  if (value.labourHints !== undefined || value.minorUntil !== undefined) {
    // Not in the audit log below, because the date is a date of birth in effect.
    await client.query("UPDATE app_users SET labour_hints = $2, minor_until = $3 WHERE id = $1", [userId, value.labourHints ?? user.labour_hints, value.minorUntil === undefined ? user.minor_until : value.minorUntil]);
  }
  await audit(client, userId, { action: "profile.updated", entityType: "app_user", entityId: userId, details: { previous, ...next } });
  return next;
}
