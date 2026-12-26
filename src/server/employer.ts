import type { Pool, PoolClient } from "pg";
import { isManagedAccount, type OperationMode } from "@/domain/employer/access";
import { pool } from "@/lib/db-pool";

type Queryable = Pool | PoolClient;

export async function getOperationMode(db: Queryable = pool): Promise<OperationMode> {
  return (await db.query("SELECT value FROM app_settings WHERE key = 'operation_mode'")).rows[0]?.value === "employer" ? "employer" : "single";
}

export type EmployerStatus = {
  mode: OperationMode;
  admin: boolean;
  /** The employer manages this account; its owner only clocks in and out. */
  managed: boolean;
  /** First day the employer may see; null for a private account. */
  from: string | null;
  informed: boolean;
  requested: boolean;
  passwordReset: boolean;
};

export async function getEmployerStatus(userId: string, db: Queryable = pool): Promise<EmployerStatus> {
  const [mode, account] = [await getOperationMode(db), (await db.query(
    "SELECT role, employer_from, employer_informed_at, employer_requested_at, password_reset_at FROM app_users WHERE id = $1", [userId],
  )).rows[0]];
  const active = mode === "employer";
  return {
    mode, admin: account?.role === "admin",
    managed: Boolean(account) && isManagedAccount(mode, { role: account.role, employerFrom: account.employer_from }),
    from: active ? account?.employer_from ?? null : null,
    informed: Boolean(account?.employer_informed_at),
    requested: active && !account?.employer_from && Boolean(account?.employer_requested_at),
    passwordReset: active && Boolean(account?.password_reset_at),
  };
}

export const isManaged = async (userId: string) => (await getEmployerStatus(userId)).managed;

/** A stolen password alone must not open the data of the whole staff. A passkey does not count: signing in with the password still works without it. */
export async function isSecured(db: Queryable, userId: string): Promise<boolean> {
  return (await db.query("SELECT two_factor_enabled AS secured FROM app_users WHERE id = $1", [userId])).rows[0]?.secured ?? false;
}

/** Everything `audit` writes in this transaction is recorded as done by this administrator, with name and reason. */
export async function actAs(client: PoolClient, actorId: string, reason = "") {
  await client.query(
    "SELECT set_config('zeitlotse.actor', $1::text, true), set_config('zeitlotse.reason', $2, true), set_config('zeitlotse.actor_name', name, true) FROM app_users WHERE id = $1::uuid",
    [actorId, reason],
  );
}

/** Leaves an entry with every assigned account, e.g. when there is a new administrator. Call it after `actAs`. */
export async function tellEmployees(client: PoolClient, action: string, details: Record<string, unknown> = {}) {
  await client.query(
    `INSERT INTO audit_events (user_id, actor_user_id, action, entity_type, details)
     SELECT id, current_setting('zeitlotse.actor')::uuid, $1, 'installation', $2::jsonb || jsonb_build_object('actorName', current_setting('zeitlotse.actor_name'))
     FROM app_users WHERE employer_from IS NOT NULL`,
    [action, JSON.stringify(details)],
  );
}
