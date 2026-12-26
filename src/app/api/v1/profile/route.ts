import { pool } from "@/lib/auth";
import { readRoute, writeRoute } from "@/server/api";
import { profileFields, updateProfile } from "@/server/profile";

export const runtime = "nodejs";

/** How the app looks for the person; everything else is set by the employer in employer mode. */
const DISPLAY = ["timeFormat", "labourHints", "entryKinds"];
const onlyDisplay = (value: unknown) => Object.entries(value as object).every(([key, field]) => field === undefined || DISPLAY.includes(key));

const schema = profileFields.refine((value) => Object.values(value).some((field) => field !== undefined));

export const GET = readRoute("Profil konnte nicht geladen werden.", async ({ userId }) =>
  (await pool.query("SELECT id, name, email, timezone, federal_state, employer, personnel_number, time_card_number, time_format, labour_hints, minor_until, entry_kinds, created_at FROM app_users WHERE id = $1", [userId])).rows[0] ?? null);

export const PATCH = writeRoute({ employees: onlyDisplay, schema, invalid: "Ungültige Profileinstellungen.", failed: "Profil konnte nicht gespeichert werden." }, async ({ client, userId, value }) => {
  return { body: { success: true, ...await updateProfile(client, userId, value) } };
});
