import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { isTrustedRequestOrigin } from "@/server/security";
import { readJson } from "@/server/request-body";
import { auth, pool } from "@/lib/auth";
import { calendarDateSchema } from "@/lib/date-validation";

export const runtime = "nodejs";
const schema = z.object({
  localDate: calendarDateSchema,
  correctedBalanceMinutes: z.number().int().min(-100_000).max(100_000),
  reason: z.string().trim().min(5).max(500),
});

export async function POST(request: Request) {
  if (!isTrustedRequestOrigin(request)) return NextResponse.json({ error: "Ungültiger Request-Ursprung." }, { status: 403 });
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json({ error: "Nicht angemeldet." }, { status: 401 });
  const parsed = schema.safeParse(await readJson(request));
  if (!parsed.success) return NextResponse.json({ error: "Ungültige Korrektur.", details: parsed.error.flatten() }, { status: 400 });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const day = await client.query("SELECT id, status FROM workdays WHERE user_id = $1 AND local_date = $2 FOR UPDATE", [session.user.id, parsed.data.localDate]);
    if (!day.rowCount || day.rows[0].status !== "closed") throw new Error("DAY_NOT_CLOSED");
    const current = await client.query("SELECT COALESCE(SUM(amount_minutes),0)::int AS amount FROM ledger_entries WHERE user_id = $1 AND workday_id = $2", [session.user.id, day.rows[0].id]);
    const delta = parsed.data.correctedBalanceMinutes - Number(current.rows[0].amount);
    if (delta !== 0) {
      const correctionId = randomUUID();
      await client.query(
        "INSERT INTO ledger_entries (user_id, workday_id, entry_type, amount_minutes, source_key) VALUES ($1,$2,'manual_adjustment',$3,$4)",
        [session.user.id, day.rows[0].id, delta, "correction:" + correctionId],
      );
      await client.query(
        "INSERT INTO audit_events (user_id, actor_user_id, action, entity_type, entity_id, reason, details) VALUES ($1,$1,'workday.corrected','workday',$2,$3,$4::jsonb)",
        [session.user.id, day.rows[0].id, parsed.data.reason, JSON.stringify({ deltaMinutes: delta, correctedBalanceMinutes: parsed.data.correctedBalanceMinutes })],
      );
    }
    await client.query("COMMIT");
    return NextResponse.json({ success: true, deltaMinutes: delta, correctedBalanceMinutes: parsed.data.correctedBalanceMinutes });
  } catch (error) {
    await client.query("ROLLBACK");
    const code = error instanceof Error ? error.message : "";
    return NextResponse.json({ error: code === "DAY_NOT_CLOSED" ? "Nur abgeschlossene Arbeitstage können korrigiert werden." : "Korrektur fehlgeschlagen." }, { status: code === "DAY_NOT_CLOSED" ? 409 : 400 });
  } finally { client.release(); }
}
