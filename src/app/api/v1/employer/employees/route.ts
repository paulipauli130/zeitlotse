import { pool } from "@/lib/auth";
import { accountCode } from "@/lib/account-code";
import { ApiError } from "@/server/api";
import { asAdmin, refuseEmployer } from "@/server/employer-api";

export const runtime = "nodejs";

/** Who works here, without any time data. Accounts that were only asked show nothing but their code. */
export const GET = (request: Request) => asAdmin(request, "Mitarbeitende konnten nicht geladen werden.", async ({ userId }) => {
  const refusal = await refuseEmployer(userId);
  if (refusal) throw new ApiError(refusal, 403);
  const assigned = (await pool.query(
    `SELECT id, name, email, personnel_number AS "personnelNumber", role, locked_at IS NOT NULL AS locked, employer_from AS "from", id = $1 AS self,
       CASE WHEN employer_informed_at IS NOT NULL THEN 'active' WHEN email_verified OR EXISTS (SELECT 1 FROM account a WHERE a.user_id = u.id) THEN 'uninformed' ELSE 'invited' END AS state
     FROM app_users u WHERE employer_from IS NOT NULL ORDER BY lower(name), id`, [userId],
  )).rows;
  const requested = (await pool.query("SELECT id FROM app_users WHERE employer_from IS NULL AND employer_requested_at IS NOT NULL ORDER BY employer_requested_at")).rows;
  return { employees: assigned.map((row) => ({ ...row, code: accountCode(row.id) })), requested: requested.map((row) => accountCode(row.id)) };
});
