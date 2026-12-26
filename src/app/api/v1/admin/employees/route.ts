import { z } from "zod";
import { randomUUID } from "node:crypto";
import { accountCode } from "@/lib/account-code";
import { splitWeek, defaultScheduleName } from "@/domain/schedule/week";
import { applyAccountDefaults } from "@/server/account-defaults";
import { adminWriteRoute } from "@/server/admin-api";
import { getAdminSettings } from "@/server/admin-settings";
import { ApiError, audit, withTransaction } from "@/server/api";
import { actAs } from "@/server/employer";
import { EMAIL_TAKEN, isDuplicate, personEmail, personName } from "@/server/employer-changes";
import { refuseEmployer } from "@/server/employer-api";
import { createInvitation, sendInvitation } from "@/server/invitations";
import { errorCode } from "@/server/mail";
import { createSchedule } from "@/server/schedules";

export const runtime = "nodejs";

const currentPassword = z.string().min(1).max(128);
const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("create"), name: personName, email: personEmail, personnelNumber: z.string().trim().max(40).optional(), weekMinutes: z.number().int().min(0).max(7200).optional(), currentPassword }),
  z.object({ action: z.literal("invite_again"), userId: z.string().uuid(), currentPassword }),
  /** Asks the owner of an existing, private account. The code is the one people find in their settings. */
  z.object({ action: z.literal("request"), code: z.string().trim().toUpperCase().max(20), currentPassword }),
  z.object({ action: z.literal("withdraw"), code: z.string().trim().toUpperCase().max(20), currentPassword }),
]);
type Value = z.infer<typeof schema>;

async function create(adminId: string, value: Extract<Value, { action: "create" }>) {
  const settings = await getAdminSettings();
  const userId = randomUUID();
  const token = await withTransaction(async (client) => {
    await actAs(client, adminId);
    try { await client.query("INSERT INTO app_users (id, name, email, email_verified, onboarded_at, personnel_number, employer) VALUES ($1, $2, $3, false, now(), $4, $5)", [userId, value.name, value.email, value.personnelNumber || null, settings.defaultEmployer || settings.privacy.name]); }
    catch (error) { throw isDuplicate(error) ? new ApiError(EMAIL_TAKEN + " Gehört es der Person selbst, frage sie nach ihrer Kontokennung.") : error; }
    await applyAccountDefaults(client, userId, false);
    const { today } = (await client.query("UPDATE app_users SET employer_from = (now() AT TIME ZONE timezone)::date WHERE id = $1 RETURNING employer_from AS today", [userId])).rows[0];
    const week = value.weekMinutes ?? settings.defaultWeekMinutes;
    const [mondayMinutes, tuesdayMinutes, wednesdayMinutes, thursdayMinutes, fridayMinutes] = splitWeek(week, [1, 2, 3, 4, 5]);
    await createSchedule(client, userId, { name: defaultScheduleName(week), validFrom: today, mondayMinutes, tuesdayMinutes, wednesdayMinutes, thursdayMinutes, fridayMinutes, saturdayMinutes: 0, sundayMinutes: 0 });
    await audit(client, userId, { action: "employer.account_created", entityType: "account", entityId: userId });
    return createInvitation(client, userId);
  });
  return { userId, token };
}

/** Names and addresses only go in; the answer holds the account code at most. */
export const POST = adminWriteRoute({ schema, invalid: "Bitte gib Name und E-Mail-Adresse vollständig an.", failed: "Das Konto konnte nicht angelegt oder geändert werden." }, async ({ userId: adminId, value }) => {
  const refusal = await refuseEmployer(adminId);
  if (refusal) throw new ApiError(refusal, 403);

  if (value.action === "request" || value.action === "withdraw") {
    const asked = value.action === "request";
    return withTransaction(async (client) => {
      const matches = (await client.query("SELECT id FROM app_users WHERE employer_from IS NULL")).rows.filter((row) => accountCode(row.id) === value.code);
      // Two private accounts with the same short code cannot be told apart.
      if (matches.length !== 1) throw new ApiError("Zu dieser Kennung gibt es kein einzelnes privates Konto.", 404);
      await actAs(client, adminId);
      await client.query("UPDATE app_users SET employer_requested_at = CASE WHEN $2 THEN now() END WHERE id = $1 AND employer_from IS NULL", [matches[0].id, asked]);
      await audit(client, matches[0].id, { action: asked ? "employer.requested" : "employer.request_withdrawn", entityType: "account", entityId: matches[0].id });
      return { success: true, code: value.code };
    });
  }

  const { userId, token } = value.action === "create" ? await create(adminId, value) : await withTransaction(async (client) => {
    const pending = await client.query("SELECT 1 FROM app_users WHERE id = $1 AND employer_from IS NOT NULL AND NOT email_verified AND NOT EXISTS (SELECT 1 FROM account WHERE user_id = $1) FOR UPDATE", [value.userId]);
    if (!pending.rowCount) throw new ApiError("Für dieses Konto ist keine Einladung offen.", 404);
    await actAs(client, adminId);
    await audit(client, value.userId, { action: "employer.invited_again", entityType: "account", entityId: value.userId });
    return { userId: value.userId, token: await createInvitation(client, value.userId) };
  });
  // After the commit: the account stays when the mail server refuses, and the invitation can be sent again.
  const mailSent = await sendInvitation(userId, token).then(() => true, (error) => { console.error("[Zeitlotse] Einladung nicht verschickt:", errorCode(error)); return false; });
  return { success: true, code: accountCode(userId), mailSent };
});
