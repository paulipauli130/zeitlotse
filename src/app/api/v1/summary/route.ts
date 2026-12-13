import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { z } from "zod";
import { auth, pool } from "@/lib/auth";
import { recordServerDiagnostic } from "@/server/diagnostics";

export const runtime = "nodejs";
const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => { const date = new Date(value + "T00:00:00.000Z"); return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value; }, "Ungültiges Kalenderdatum.");

export async function GET(request: Request) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json({ error: "Nicht angemeldet." }, { status: 401 });
  const url = new URL(request.url);
  const from = dateSchema.safeParse(url.searchParams.get("from"));
  const to = dateSchema.safeParse(url.searchParams.get("to"));
  if (!from.success || !to.success || to.data < from.data) return NextResponse.json({ error: "Bitte einen gültigen Zeitraum mit from und to angeben." }, { status: 400 });
  const rangeDays = (Date.parse(to.data + "T00:00:00Z") - Date.parse(from.data + "T00:00:00Z")) / 86_400_000;
  if (rangeDays > 365) return NextResponse.json({ error: "Der Auswertungszeitraum darf höchstens 366 Kalendertage umfassen." }, { status: 400 });

  try {
    const result = await pool.query(
      `SELECT to_char(w.local_date, 'YYYY-MM-DD') AS local_date, w.target_minutes, w.actual_minutes, w.balance_minutes, w.status,
         COALESCE((SELECT SUM(l.amount_minutes)::int FROM ledger_entries l WHERE l.workday_id = w.id),0) AS ledger_minutes
       FROM workdays w WHERE w.user_id = $1 AND w.local_date BETWEEN $2::date AND $3::date
       ORDER BY w.local_date`,
      [session.user.id, from.data, to.data],
    );
    const rows = result.rows.map((row) => ({
      ...row,
      targetMinutes: Number(row.target_minutes),
      actualMinutes: Number(row.actual_minutes),
      balanceMinutes: Number(row.balance_minutes),
      ledgerMinutes: Number(row.ledger_minutes),
    }));
    const totals = rows.reduce((acc, row) => ({
      targetMinutes: acc.targetMinutes + row.targetMinutes,
      actualMinutes: acc.actualMinutes + row.actualMinutes,
      balanceMinutes: acc.balanceMinutes + row.ledgerMinutes,
    }), { targetMinutes: 0, actualMinutes: 0, balanceMinutes: 0 });
    const lifetime = await pool.query("SELECT COALESCE(SUM(amount_minutes),0)::int AS balance FROM ledger_entries WHERE user_id = $1", [session.user.id]);
    return NextResponse.json({ from: from.data, to: to.data, days: rows, totals, lifetimeBalanceMinutes: Number(lifetime.rows[0].balance) }, { headers: { "Cache-Control": "no-store, private" } });
  } catch (error) {
    const requestId = recordServerDiagnostic(session.user.id, request, error);
    return NextResponse.json(
      { error: "Auswertung konnte aufgrund eines Serverfehlers nicht geladen werden.", requestId },
      { status: 500, headers: { "Cache-Control": "no-store, private", "X-Request-ID": requestId } },
    );
  }
}
