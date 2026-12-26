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
      // Whatever the person wrote for themselves so far stays theirs, also on days still to come.
      for (const table of ["absences", "standby_days"]) await client.query(`UPDATE ${table} SET description_private = true WHERE user_id = $1 AND description IS NOT NULL`, [userId]);
    } else await client.query("UPDATE app_users SET employer_requested_at = NULL WHERE id = $1", [userId]);
  }
  await audit(client, userId, { action: "employer." + { acknowledge: "notice_read", accept: "accepted", decline: "declined" }[action], entityType: "account", entityId: userId });
  return { body: { success: true } };
});
