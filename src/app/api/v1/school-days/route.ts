import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { z } from "zod";
import { isTrustedRequestOrigin } from "@/server/security";
import { auth, pool } from "@/lib/auth";
import { ensureWorkday } from "@/server/workdays";

export const runtime = "nodejs";
const schema = z.object({
  localDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  status: z.enum(["scheduled", "attended", "cancelled"]),
  creditMinutes: z.number().int().min(0).max(1440).optional(),
  idempotencyKey: z.string().uuid(),
});

export async function GET() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json({ error: "Nicht angemeldet." }, { status: 401 });
  const result = await pool.query("SELECT * FROM school_days WHERE user_id = $1 ORDER BY local_date DESC", [session.user.id]);
  return NextResponse.json(result.rows, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  if (!isTrustedRequestOrigin(request)) return NextResponse.json({ error: "Ungültiger Request-Ursprung." }, { status: 403 });
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json({ error: "Nicht angemeldet." }, { status: 401 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Ungültiger Berufsschultag.", details: parsed.error.flatten() }, { status: 400 });
  const value = parsed.data;
  const credit = value.status === "cancelled" ? 0 : (value.creditMinutes ?? 480);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT id FROM app_users WHERE id = $1 FOR UPDATE", [session.user.id]);
    const existingKey = await client.query("SELECT * FROM school_days WHERE user_id = $1 AND idempotency_key = $2", [session.user.id, value.idempotencyKey]);
    if (existingKey.rowCount) {
      const row = existingKey.rows[0];
      if (row.local_date !== value.localDate || row.status !== value.status || Number(row.credit_minutes) !== credit) throw new Error("IDEMPOTENCY_CONFLICT");
      await client.query("COMMIT");
      return NextResponse.json(row);
    }
    const conflict = await client.query(
      "SELECT 1 FROM absences WHERE user_id = $1 AND status = 'confirmed' AND starts_on <= $2::date AND ends_on >= $2::date LIMIT 1",
      [session.user.id, value.localDate],
    );
    if (conflict.rowCount) throw new Error("DATE_CONFLICT");
    const result = await client.query(
      "INSERT INTO school_days (user_id, local_date, status, credit_minutes, idempotency_key) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (user_id, local_date) DO NOTHING RETURNING *",
      [session.user.id, value.localDate, value.status, credit, value.idempotencyKey],
    );
    if (!result.rowCount) throw new Error("DATE_EXISTS");
    await ensureWorkday(client, session.user.id, value.localDate);
    await client.query("COMMIT");
    return NextResponse.json(result.rows[0], { status: 201 });
  } catch (error) {
    await client.query("ROLLBACK");
    const code = error instanceof Error ? error.message : "";
    const messages: Record<string, string> = {
      DATE_CONFLICT: "Für diesen Tag ist bereits eine Abwesenheit hinterlegt.",
      DATE_EXISTS: "Für diesen Tag existiert bereits ein Berufsschuleintrag.",
      IDEMPOTENCY_CONFLICT: "Der Buchungsschlüssel wurde bereits für einen anderen Berufsschultag verwendet.",
    };
    return NextResponse.json({ error: messages[code] || "Berufsschultag konnte nicht gespeichert werden." }, { status: code === "DATE_CONFLICT" || code === "DATE_EXISTS" || code === "IDEMPOTENCY_CONFLICT" ? 409 : 400 });
  } finally { client.release(); }
}
