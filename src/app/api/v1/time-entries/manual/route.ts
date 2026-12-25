import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { z } from "zod";
import { isTrustedRequestOrigin } from "@/server/security";
import { readJson } from "@/server/request-body";
import { auth, pool } from "@/lib/auth";
import { ensureWorkday } from "@/server/workdays";
import { offsetDateTimeSchema } from "@/lib/date-validation";

export const runtime = "nodejs";
const schema = z.object({
  entryType: z.enum(["work", "break"]),
  startsAt: offsetDateTimeSchema,
  endsAt: offsetDateTimeSchema,
  reason: z.string().trim().min(5).max(500),
  idempotencyKey: z.string().uuid(),
});
const idSchema = z.object({ id: z.string().uuid() });

export async function GET() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json({ error: "Nicht angemeldet." }, { status: 401 });
  const result = await pool.query("SELECT * FROM time_entries WHERE user_id=$1 ORDER BY starts_at DESC LIMIT 100", [session.user.id]);
  return NextResponse.json(result.rows, { headers: { "Cache-Control": "no-store, private" } });
}

export async function DELETE(request: Request) {
  if (!isTrustedRequestOrigin(request)) return NextResponse.json({ error: "Ungültiger Request-Ursprung." }, { status: 403 });
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json({ error: "Nicht angemeldet." }, { status: 401 });
  const parsed = idSchema.safeParse(await readJson(request));
  if (!parsed.success) return NextResponse.json({ error: "Ungültige Zeitbuchungs-ID." }, { status: 400 });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const entry = await client.query("SELECT e.id,e.workday_id,w.status FROM time_entries e JOIN workdays w ON w.id=e.workday_id WHERE e.id=$1 AND e.user_id=$2 FOR UPDATE", [parsed.data.id, session.user.id]);
    if (!entry.rowCount) throw new Error("NOT_FOUND");
    if (entry.rows[0].status === "closed") {
      await client.query("WITH doomed AS (SELECT id FROM ledger_entries WHERE user_id=$1 AND workday_id=$2) UPDATE ledger_entries SET reverses_entry_id=NULL WHERE user_id=$1 AND (workday_id=$2 OR reverses_entry_id IN (SELECT id FROM doomed))", [session.user.id, entry.rows[0].workday_id]);
      await client.query("DELETE FROM ledger_entries WHERE user_id=$1 AND workday_id=$2", [session.user.id, entry.rows[0].workday_id]);
      await client.query("UPDATE workdays SET status='open', closed_at=NULL, actual_minutes=0, balance_minutes=0, updated_at=now() WHERE id=$1", [entry.rows[0].workday_id]);
    }
    await client.query("DELETE FROM time_entries WHERE id=$1 AND user_id=$2", [parsed.data.id, session.user.id]);
    await client.query("INSERT INTO audit_events(user_id,actor_user_id,action,entity_type,entity_id) VALUES($1,$1,'time_entry.deleted','time_entry',$2)", [session.user.id, parsed.data.id]);
    await client.query("COMMIT");
    return NextResponse.json({ success: true });
  } catch (error) {
    await client.query("ROLLBACK");
    const code = error instanceof Error ? error.message : "";
    return NextResponse.json({ error: code === "NOT_FOUND" ? "Zeitbuchung nicht gefunden." : "Zeitbuchung konnte nicht gelöscht werden." }, { status: code === "NOT_FOUND" ? 404 : 409 });
  } finally { client.release(); }
}

export async function POST(request: Request) {
  if (!isTrustedRequestOrigin(request)) return NextResponse.json({ error: "Ungültiger Request-Ursprung." }, { status: 403 });
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json({ error: "Nicht angemeldet." }, { status: 401 });
  const parsed = schema.safeParse(await readJson(request));
  if (!parsed.success) return NextResponse.json({ error: "Ungültige Zeitbuchung.", details: parsed.error.flatten() }, { status: 400 });
  const value = parsed.data;
  const startsAt = new Date(value.startsAt);
  const endsAt = new Date(value.endsAt);
  if (startsAt.getTime() >= endsAt.getTime() || startsAt.getUTCSeconds() !== 0 || endsAt.getUTCSeconds() !== 0 || startsAt.getUTCMilliseconds() !== 0 || endsAt.getUTCMilliseconds() !== 0) {
    return NextResponse.json({ error: "Beginn und Ende müssen auf volle Minuten fallen; das Ende muss nach dem Beginn liegen." }, { status: 400 });
  }
  if (endsAt.getTime() > Date.now()) return NextResponse.json({ error: "Manuelle Zeitbuchungen dürfen nicht in der Zukunft enden." }, { status: 400 });
  if (endsAt.getTime() - startsAt.getTime() > 7 * 24 * 60 * 60 * 1000) return NextResponse.json({ error: "Eine manuelle Zeitbuchung darf höchstens sieben Tage umfassen." }, { status: 400 });

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT id FROM app_users WHERE id = $1 FOR UPDATE", [session.user.id]);
    const existing = await client.query("SELECT * FROM time_entries WHERE user_id = $1 AND idempotency_key = $2", [session.user.id, value.idempotencyKey]);
    if (existing.rowCount) {
      const row = existing.rows[0];
      if (row.entry_type !== value.entryType || new Date(row.starts_at).getTime() !== startsAt.getTime() || new Date(row.ends_at).getTime() !== endsAt.getTime()) throw new Error("IDEMPOTENCY_CONFLICT");
      await client.query("COMMIT");
      return NextResponse.json(row);
    }

    const timezoneResult = await client.query("SELECT timezone FROM app_users WHERE id = $1", [session.user.id]);
    const timezone = timezoneResult.rows[0]?.timezone as string;
    const localDateResult = await client.query(
      "SELECT ($1::timestamptz AT TIME ZONE $3)::date AS local_date, (($2::timestamptz - interval '1 microsecond') AT TIME ZONE $3)::date AS end_local_date",
      [startsAt, endsAt, timezone],
    );
    const localDate = localDateResult.rows[0].local_date as string;
    const endLocalDate = localDateResult.rows[0].end_local_date as string;
    const closedDays = await client.query(
      "SELECT local_date FROM workdays WHERE user_id = $1 AND status = 'closed' AND local_date BETWEEN $2::date AND $3::date ORDER BY local_date LIMIT 1 FOR UPDATE",
      [session.user.id, localDate, endLocalDate],
    );
    if (closedDays.rowCount) throw new Error("DAY_CLOSED");
    const affectedDates = await client.query(
      "SELECT day::date AS local_date FROM generate_series($1::date, $2::date, interval '1 day') AS days(day)",
      [localDate, endLocalDate],
    );
    for (const day of affectedDates.rows) await ensureWorkday(client, session.user.id, day.local_date);
    const workday = await client.query("SELECT id, status FROM workdays WHERE user_id = $1 AND local_date = $2 FOR UPDATE", [session.user.id, localDate]);
    if (!workday.rowCount || workday.rows[0].status !== "open") throw new Error("DAY_CLOSED");

    let workdayId = workday.rows[0].id as string;
    if (value.entryType === "work") {
      const overlap = await client.query(
        "SELECT 1 FROM time_entries WHERE user_id = $1 AND entry_type = 'work' AND starts_at < $3 AND COALESCE(ends_at, 'infinity'::timestamptz) > $2 LIMIT 1",
        [session.user.id, startsAt, endsAt],
      );
      if (overlap.rowCount) throw new Error("INTERVAL_OVERLAP");
    } else {
      const parent = await client.query(
        "SELECT id, workday_id FROM time_entries WHERE user_id = $1 AND entry_type = 'work' AND starts_at <= $2 AND COALESCE(ends_at, 'infinity'::timestamptz) >= $3 ORDER BY starts_at DESC LIMIT 1 FOR UPDATE",
        [session.user.id, startsAt, endsAt],
      );
      if (!parent.rowCount) throw new Error("BREAK_OUTSIDE_WORK");
      workdayId = parent.rows[0].workday_id as string;
      const parentDay = await client.query("SELECT status FROM workdays WHERE id = $1 FOR UPDATE", [workdayId]);
      if (parentDay.rows[0]?.status !== "open") throw new Error("DAY_CLOSED");
      const overlap = await client.query(
        "SELECT 1 FROM time_entries WHERE user_id = $1 AND entry_type = 'break' AND starts_at < $3 AND COALESCE(ends_at, 'infinity'::timestamptz) > $2 LIMIT 1",
        [session.user.id, startsAt, endsAt],
      );
      if (overlap.rowCount) throw new Error("BREAK_OVERLAP");
    }

    const result = await client.query(
      "INSERT INTO time_entries (user_id, workday_id, entry_type, starts_at, ends_at, source, idempotency_key, note) VALUES ($1,$2,$3,$4,$5,'manual',$6,$7) RETURNING *",
      [session.user.id, workdayId, value.entryType, startsAt, endsAt, value.idempotencyKey, value.reason],
    );
    await client.query(
      "INSERT INTO audit_events (user_id, actor_user_id, action, entity_type, entity_id, reason, details) VALUES ($1,$1,'time_entry.manual_created','time_entry',$2,$3,$4::jsonb)",
      [session.user.id, result.rows[0].id, value.reason, JSON.stringify({ entryType: value.entryType, startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString() })],
    );
    await client.query("COMMIT");
    return NextResponse.json(result.rows[0], { status: 201 });
  } catch (error) {
    await client.query("ROLLBACK");
    const code = error instanceof Error ? error.message : "";
    const messages: Record<string, string> = {
      IDEMPOTENCY_CONFLICT: "Der Buchungsschlüssel wurde bereits für einen anderen Eintrag verwendet.",
      DAY_CLOSED: "Abgeschlossene Tage können nicht nachträglich verändert werden. Nutze dafür eine Gleitzeitkorrektur.",
      INTERVAL_OVERLAP: "Die Arbeitszeit überschneidet sich mit einer bestehenden Arbeitszeit.",
      BREAK_OUTSIDE_WORK: "Eine manuelle Pause muss vollständig innerhalb einer Arbeitszeit liegen.",
      BREAK_OVERLAP: "Die Pause überschneidet sich mit einer bestehenden Pause.",
    };
    return NextResponse.json({ error: messages[code] || "Manuelle Zeitbuchung fehlgeschlagen." }, { status: messages[code] ? 409 : 400 });
  } finally { client.release(); }
}
