import { z } from "zod";
import { ApiError, postRoute, withTransaction } from "@/server/api";
import { lockAdminChanges } from "@/server/admin";
import { confirmPassword } from "@/server/reauth";

export const runtime = "nodejs";

const schema = z.object({ currentPassword: z.string().min(1).max(128) });

/** Deletes the own account with everything that belongs to it, for good. */
export const DELETE = postRoute({ schema, invalid: "Bitte gib dein aktuelles Passwort ein.", failed: "Konto konnte nicht gelöscht werden. Es ist unverändert." }, async ({ userId, value }) => {
  const confirmed = await confirmPassword(userId, value.currentPassword);
  if (confirmed === "blocked") throw new ApiError("Zu viele falsche Passworteingaben. Versuche es in 15 Minuten erneut.", 429);
  if (confirmed === "invalid") throw new ApiError("Das aktuelle Passwort ist falsch.", 403);
  return withTransaction(async (client) => {
    await lockAdminChanges(client);
    const { role } = (await client.query("SELECT role FROM app_users WHERE id = $1 FOR UPDATE", [userId])).rows[0] ?? {};
    if (role === "admin" && !(await client.query("SELECT 1 FROM app_users WHERE role = 'admin' AND locked_at IS NULL AND id <> $1 LIMIT 1", [userId])).rowCount) {
      throw new ApiError("Du bist der einzige Administrator. Mache zuerst unter Administration → Nutzerverwaltung ein anderes Konto zum Administrator.");
    }
    await client.query("DELETE FROM app_users WHERE id = $1", [userId]);
    return { body: { success: true } };
  });
});
