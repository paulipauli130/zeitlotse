import { z } from "zod";
import { accountCode } from "@/lib/account-code";
import { pool } from "@/lib/auth";
import { lockAdminChanges } from "@/server/admin";
import { adminReadRoute, adminWriteRoute } from "@/server/admin-api";
import { actAs, getOperationMode, isSecured, tellEmployees } from "@/server/employer";
import { ApiError, audit, withTransaction } from "@/server/api";

export const runtime = "nodejs";

/**
 * Accounts without personal data: no names, e-mail addresses, time records or sign-in times.
 * People tell the operator the account code from their own settings.
 */
export const GET = adminReadRoute("Konten konnten nicht geladen werden.", async ({ userId }) => {
  const users = await pool.query(
    `SELECT u.id, u.role, u.locked_at IS NOT NULL AS locked, u.email_verified AS verified, to_char(u.created_at, 'YYYY-MM') AS "createdMonth",
       u.two_factor_enabled AS secured
     FROM app_users u ORDER BY u.created_at, u.id`,
  );
  return users.rows.map((user) => ({ ...user, code: accountCode(user.id), self: user.id === userId }));
});

const schema = z.object({
  userId: z.string().uuid(),
  action: z.enum(["lock", "unlock", "make_admin", "make_user", "sign_out", "delete"]),
  currentPassword: z.string().min(1).max(128),
});

export const POST = adminWriteRoute({ schema, invalid: "Ungültige Aktion.", failed: "Konto konnte nicht geändert werden." }, async ({ userId: adminId, value: { userId, action } }) => {
  // Because nobody can act on their own account here, at least one working administrator always remains.
  if (userId === adminId) throw new ApiError("Dein eigenes Konto kannst du hier nicht ändern.");
  return withTransaction(async (client) => {
    await lockAdminChanges(client);
    const rows = (await client.query("SELECT id, name, role, locked_at, employer_from FROM app_users WHERE id = ANY($1::uuid[]) ORDER BY id FOR UPDATE", [[adminId, userId]])).rows;
    const admin = rows.find((row) => row.id === adminId);
    if (admin?.role !== "admin" || admin.locked_at) throw new ApiError("Admin-Berechtigung erforderlich.", 403);
    const target = rows.find((row) => row.id === userId);
    if (!target) throw new ApiError("Konto nicht gefunden.", 404);

    if (action === "make_admin" && await getOperationMode(client) === "employer" && !await isSecured(client, userId)) {
      throw new ApiError("Im Arbeitgebermodus brauchen Administratoren einen zweiten Faktor. Die Person muss ihn zuerst unter „Sicherheit“ einrichten.");
    }

    if (action === "delete") await client.query("DELETE FROM app_users WHERE id = $1", [userId]);
    if (action === "lock") await client.query("UPDATE app_users SET locked_at = COALESCE(locked_at, now()), updated_at = now() WHERE id = $1", [userId]);
    if (action === "unlock") await client.query("UPDATE app_users SET locked_at = NULL, updated_at = now() WHERE id = $1", [userId]);
    if (action === "make_admin" || action === "make_user") await client.query("UPDATE app_users SET role = $2, updated_at = now() WHERE id = $1", [userId, action === "make_admin" ? "admin" : "user"]);
    if (action === "lock" || action === "sign_out") await client.query('DELETE FROM "session" WHERE user_id = $1', [userId]);
    await audit(client, adminId, { action: "admin.user_" + action, entityType: "account", entityId: userId });
    if (action === "delete") return { success: true };
    await actAs(client, adminId);
    // Assigned people see what happens to their account, and who may look into it.
    if (target.employer_from) await audit(client, userId, { action: "account." + action, entityType: "account", entityId: userId });
    if (action === "make_admin" || action === "make_user") await tellEmployees(client, action === "make_admin" ? "employer.admin_added" : "employer.admin_removed", target.employer_from ? { person: target.name } : {});
    return { success: true };
  });
});
