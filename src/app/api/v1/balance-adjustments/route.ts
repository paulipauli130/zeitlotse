import { z } from "zod";
import { pool } from "@/lib/auth";
import { readRoute, writeRoute } from "@/server/api";
import { bookAdjustment } from "@/server/balance-adjustments";

export const runtime = "nodejs";

const schema = z.object({
  amountMinutes: z.number().int().min(-1_000_000).max(1_000_000).refine((value) => value !== 0),
  reason: z.string().trim().min(5).max(500),
  idempotencyKey: z.string().uuid(),
});

export const GET = readRoute("Kontoanpassungen konnten nicht geladen werden.", async ({ userId, employer }) =>
  // Before the reason column was filled, it only existed in the audit event.
  (await pool.query(
    `SELECT l.id, l.amount_minutes, l.created_at, COALESCE(l.reason, (
       SELECT a.reason FROM audit_events a WHERE a.user_id = l.user_id AND a.entity_type = 'ledger_entry' AND a.entity_id = l.id LIMIT 1
     )) AS reason
     FROM ledger_entries l JOIN app_users u ON u.id = l.user_id
     WHERE l.user_id = $1 AND l.workday_id IS NULL AND ($2::date IS NULL OR (l.created_at AT TIME ZONE u.timezone)::date >= $2::date) ORDER BY l.created_at DESC`,
    [userId, employer?.from ?? null],
  )).rows);

export const POST = writeRoute({ schema, invalid: "Bitte ganze Minuten ungleich null und eine Begründung mit mindestens fünf Zeichen angeben.", failed: "Gleitzeitkonto konnte nicht geändert werden." }, async ({ client, userId, value }) => {
  const { entry, created } = await bookAdjustment(client, userId, value);
  return { body: entry, status: created ? 201 : 200 };
});
