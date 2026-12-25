import { randomUUID } from "node:crypto";
import { z } from "zod";
import { calendarDateSchema } from "@/lib/date-validation";
import { ApiError, audit, writeRoute } from "@/server/api";

export const runtime = "nodejs";

const schema = z.object({
  localDate: calendarDateSchema,
  correctedBalanceMinutes: z.number().int().min(-100_000).max(100_000),
  reason: z.string().trim().min(5).max(500),
});

export const POST = writeRoute({ schema, invalid: "Ungültige Korrektur.", failed: "Korrektur fehlgeschlagen." }, async ({ client, userId, value }) => {
  const day = (await client.query("SELECT id, status FROM workdays WHERE user_id = $1 AND local_date = $2 FOR UPDATE", [userId, value.localDate])).rows[0];
  if (day?.status !== "closed") throw new ApiError("Nur abgeschlossene Arbeitstage können korrigiert werden.");
  const current = (await client.query("SELECT COALESCE(SUM(amount_minutes), 0)::int AS amount FROM ledger_entries WHERE user_id = $1 AND workday_id = $2", [userId, day.id])).rows[0].amount as number;
  const deltaMinutes = value.correctedBalanceMinutes - current;
  // The target balance makes repeats harmless: the second request finds no difference.
  if (deltaMinutes !== 0) {
    await client.query(
      "INSERT INTO ledger_entries (user_id, workday_id, entry_type, amount_minutes, source_key, reason) VALUES ($1, $2, 'manual_adjustment', $3, $4, $5)",
      [userId, day.id, deltaMinutes, "correction:" + randomUUID(), value.reason],
    );
    await audit(client, userId, { action: "workday.corrected", entityType: "workday", entityId: day.id, reason: value.reason, details: { localDate: value.localDate, previousBalanceMinutes: current, correctedBalanceMinutes: value.correctedBalanceMinutes, deltaMinutes } });
  }
  return { body: { success: true, deltaMinutes, correctedBalanceMinutes: value.correctedBalanceMinutes } };
});
