import { z } from "zod";
import type { PublicHoliday } from "@/domain/holiday/public-holidays";
import { calendarDateSchema } from "@/lib/date-validation";
import { renderMail } from "@/lib/mail-layout";
import { ApiError, audit, writeRoute } from "@/server/api";
import { insertPublicHolidays, loadPublicHolidays } from "@/server/holidays";
import { errorCode, sendMail } from "@/server/mail";
import { profileFields, states, updateProfile } from "@/server/profile";

export const personName = z.string().trim().min(2).max(100).refine((name) => !/\p{C}/u.test(name));
export const personEmail = z.string().trim().toLowerCase().max(255).email();

export const EMAIL_TAKEN = "Für diese E-Mail-Adresse existiert bereits ein Konto.";
export const isDuplicate = (error: unknown) => (error as { code?: string } | null)?.code === "23505";

/** Only reachable through employerWriteRoute; these fields are no choice of the person in employer mode. */
export const changeProfile = writeRoute({
  schema: profileFields.pick({ timezone: true, federalState: true, employer: true, personnelNumber: true, timeCardNumber: true })
    .extend({ name: personName.optional(), email: personEmail.optional(), minorUntil: calendarDateSchema.nullable().optional() }),
  invalid: "Bitte prüfe die Angaben zur Person.", failed: "Angaben zur Person konnten nicht gespeichert werden.",
}, async ({ client, userId, value: { name, email, ...fields } }) => {
  await updateProfile(client, userId, fields);
  const current = (await client.query("SELECT name, email FROM app_users WHERE id = $1", [userId])).rows[0] as { name: string; email: string };
  const next = { name: name ?? current.name, email: email ?? current.email };
  if (next.name === current.name && next.email === current.email) return { body: { success: true } };
  const moved = next.email !== current.email;
  // A new address has to be confirmed at the next sign-in like any other.
  try { await client.query("UPDATE app_users SET name = $2, email = $3, email_verified = email_verified AND NOT $4, updated_at = now() WHERE id = $1", [userId, next.name, next.email, moved]); }
  catch (error) { throw isDuplicate(error) ? new ApiError(EMAIL_TAKEN) : error; }
  await audit(client, userId, { action: "employer.person_changed", entityType: "app_user", entityId: userId, details: { previous: current, ...next } });
  // Whoever controls the new mailbox could reset the password, so the old one is told.
  if (moved) void sendMail(current.email, renderMail({
    subject: "Deine E-Mail-Adresse wurde geändert", title: "Neue E-Mail-Adresse für dein Konto",
    text: ["Ein Administrator hat für dein Zeitlotse-Konto eine andere E-Mail-Adresse eingetragen. Ab jetzt meldest du dich mit der neuen Adresse an.", "Wusstest du davon nichts, wende dich an deinen Arbeitgeber."],
  })).catch((error) => console.error("[Zeitlotse] Hinweis auf geänderte Adresse nicht verschickt:", errorCode(error)));
  return { body: { success: true } };
});

const holidayFields = z.object({ federalState: z.enum(states), year: z.number().int().min(2000).max(2100) });
type HolidayRequest = z.infer<typeof holidayFields>;

export async function loadHolidays(value: HolidayRequest): Promise<HolidayRequest & { holidays: PublicHoliday[] }> {
  try { return { ...value, holidays: await loadPublicHolidays(value.year, value.federalState) }; }
  catch { throw new ApiError("Die Feiertagsdaten konnten gerade nicht vom Feiertagsdienst geladen werden. Es wurden keine Einträge angelegt.", 502); }
}

/** Also used for the own account. For the employer never before the day of the assignment. */
export const enterHolidays = writeRoute({ schema: holidayFields, invalid: "Ungültiges Bundesland oder Zieljahr.", failed: "Feiertage konnten nicht gespeichert werden. Es wurden keine Änderungen übernommen." }, async ({ client, userId, value, employer }) => {
  const { federalState, year, holidays } = value as Awaited<ReturnType<typeof loadHolidays>>;
  const visible = holidays.filter((holiday) => holiday.date >= (employer?.from ?? ""));
  const dates = await insertPublicHolidays(client, userId, visible);
  await client.query("UPDATE app_users SET federal_state = $2, updated_at = now() WHERE id = $1", [userId, federalState]);
  const counts = { created: dates.length, skipped: visible.length - dates.length };
  await audit(client, userId, { action: "public_holidays.imported", entityType: "public_holiday", details: { federalState, year, ...counts } });
  return { body: { success: true, dates, ...counts } };
});
