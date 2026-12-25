import { z } from "zod";
import { pool } from "@/lib/auth";
import { ApiError, audit, readRoute, writeRoute } from "@/server/api";

export const runtime = "nodejs";

const PREFIX = "account-adjustment:";
const schema = z.object({
  amountMinutes: z.number().int().min(-1_000_000).max(1_000_000).refine((value) => value !== 0),
  reason: z.string().trim().min(5).max(500),
  idempotencyKey: z.string().uuid(),
});

export const GET = readRoute("Kontoanpassungen konnten nicht geladen werden.", async ({ userId }) =>
  // Before the reason column was filled, it only existed in the audit event.
  (await pool.query(
    `SELECT l.id, l.amount_minutes, l.created_at, COALESCE(l.reason, (
       SELECT a.reason FROM audit_events a WHERE a.user_id = l.user_id AND a.entity_type = 'ledger_entry' AND a.entity_id = l.id LIMIT 1
     )) AS reason
     FROM ledger_entries l WHERE l.user_id = $1 AND l.workday_id IS NULL ORDER BY l.created_at DESC`,
    [userId],
  )).rows);

export const POST = writeRoute({ schema, invalid: "Bitte ganze Minuten ungleich null und eine Begründung mit mindestens fünf Zeichen angeben.", failed: "Gleitzeitkonto konnte nicht geändert werden." }, async ({ client, userId, value }) => {
  const sourceKey = PREFIX + value.idempotencyKey;
  const existing = (await client.query("SELECT * FROM ledger_entries WHERE user_id = $1 AND source_key = $2", [userId, sourceKey])).rows[0];
  if (existing) {
    if (existing.amount_minutes !== value.amountMinutes || existing.reason !== value.reason) throw new ApiError("Der Buchungsschlüssel wurde bereits für eine andere Anpassung verwendet.");
    return { body: existing };
  }
  const entry = (await client.query(
    "INSERT INTO ledger_entries (user_id, workday_id, entry_type, amount_minutes, source_key, reason) VALUES ($1, NULL, 'manual_adjustment', $2, $3, $4) RETURNING *",
    [userId, value.amountMinutes, sourceKey, value.reason],
  )).rows[0];
  await audit(client, userId, { action: "account.adjusted", entityType: "ledger_entry", entityId: entry.id, reason: value.reason, details: { amountMinutes: value.amountMinutes } });
  return { body: entry, status: 201 };
});
