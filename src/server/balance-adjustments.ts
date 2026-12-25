import type { PoolClient } from "pg";
import { ApiError, audit } from "@/server/api";

const PREFIX = "account-adjustment:";

/** Books an amount on the flexitime account that belongs to no workday. The same key books only once. */
export async function bookAdjustment(client: PoolClient, userId: string, value: { amountMinutes: number; reason: string; idempotencyKey: string }) {
  const sourceKey = PREFIX + value.idempotencyKey;
  const existing = (await client.query("SELECT * FROM ledger_entries WHERE user_id = $1 AND source_key = $2", [userId, sourceKey])).rows[0];
  if (existing) {
    if (existing.amount_minutes !== value.amountMinutes || existing.reason !== value.reason) throw new ApiError("Der Buchungsschlüssel wurde bereits für eine andere Anpassung verwendet.");
    return { entry: existing, created: false };
  }
  const entry = (await client.query(
    "INSERT INTO ledger_entries (user_id, workday_id, entry_type, amount_minutes, source_key, reason) VALUES ($1, NULL, 'manual_adjustment', $2, $3, $4) RETURNING *",
    [userId, value.amountMinutes, sourceKey, value.reason],
  )).rows[0];
  await audit(client, userId, { action: "account.adjusted", entityType: "ledger_entry", entityId: entry.id, reason: value.reason, details: { amountMinutes: value.amountMinutes } });
  return { entry, created: true };
}
