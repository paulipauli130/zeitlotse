import { z } from "zod";
import { ApiError, audit, writeRoute } from "@/server/api";
import { getEmployerStatus } from "@/server/employer";

export const runtime = "nodejs";

const schema = z.object({ action: z.enum(["acknowledge", "accept", "decline", "password_seen"]) });

/** What a person answers to the employer: the notice, and the request to join with an existing account. */
export const POST = writeRoute({ employees: true, schema, invalid: "Ungültige Antwort.", failed: "Deine Antwort konnte nicht gespeichert werden." }, async ({ client, userId, value: { action } }) => {
  const status = await getEmployerStatus(userId, client);
  if (action === "password_seen") {
    await client.query("UPDATE app_users SET password_reset_at = NULL WHERE id = $1", [userId]);
    return { body: { success: true } };
  }
  if (action === "acknowledge") {
    if (!status.from) throw new ApiError("Dein Konto ist keinem Arbeitgeber zugeordnet.");
    if (status.informed) return { body: { success: true } };
    await client.query("UPDATE app_users SET employer_informed_at = now() WHERE id = $1", [userId]);
  } else {
    if (!status.requested) throw new ApiError("Es liegt keine offene Anfrage vor.");
    if (action === "accept") {
      await client.query("UPDATE app_users SET employer_from = (now() AT TIME ZONE timezone)::date, employer_informed_at = now(), employer_requested_at = NULL, onboarded_at = COALESCE(onboarded_at, now()) WHERE id = $1", [userId]);
      // The employer may not touch records that begin earlier, so whatever reaches over this day continues as a record of its own.
      await client.query(
        `WITH cut AS (
           UPDATE absences a SET ends_on = u.employer_from - 1 FROM app_users u, absences old
           WHERE u.id = $1 AND a.user_id = u.id AND old.id = a.id AND a.starts_on < u.employer_from AND a.ends_on >= u.employer_from
           RETURNING a.*, old.ends_on AS until, u.employer_from
         ) INSERT INTO absences (user_id, absence_type, starts_on, ends_on, partial_credit_minutes, status, description, idempotency_key, created_at)
           SELECT user_id, absence_type, employer_from, until, partial_credit_minutes, status, description, gen_random_uuid(), created_at FROM cut`, [userId]);
      await client.query(
        `WITH cut AS (
           UPDATE school_day_templates t SET valid_until = u.employer_from FROM app_users u, school_day_templates old
           WHERE u.id = $1 AND t.user_id = u.id AND old.id = t.id AND t.active AND t.valid_from < u.employer_from AND (t.valid_until IS NULL OR t.valid_until > u.employer_from)
           RETURNING t.*, old.valid_until AS until
         ) INSERT INTO school_day_templates (user_id, weekday, valid_from, valid_until, credit_minutes)
           SELECT user_id, weekday, valid_until, until, credit_minutes FROM cut`, [userId]);
      // Whatever the person wrote for themselves so far stays theirs, also on days still to come.
      for (const table of ["absences", "standby_days"]) await client.query(`UPDATE ${table} SET description_private = true WHERE user_id = $1 AND description IS NOT NULL`, [userId]);
    } else await client.query("UPDATE app_users SET employer_requested_at = NULL WHERE id = $1", [userId]);
  }
  await audit(client, userId, { action: "employer." + { acknowledge: "notice_read", accept: "accepted", decline: "declined" }[action], entityType: "account", entityId: userId });
  return { body: { success: true } };
});
