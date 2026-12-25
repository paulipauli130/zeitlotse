import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { z } from "zod";
import { auth, pool } from "@/lib/auth";
import { isTrustedRequestOrigin } from "@/server/security";
import { readJson } from "@/server/request-body";
import { calendarDateSchema } from "@/lib/date-validation";

const schema = z.object({ localDate: calendarDateSchema });

export async function DELETE(request: Request) {
  if (!isTrustedRequestOrigin(request)) return NextResponse.json({ error: "Ungültiger Request-Ursprung." }, { status: 403 });
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json({ error: "Nicht angemeldet." }, { status: 401 });
  const parsed = schema.safeParse(await readJson(request));
  if (!parsed.success) return NextResponse.json({ error: "Ungültiges Datum." }, { status: 400 });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const day = await client.query("SELECT id, local_date FROM workdays WHERE user_id=$1 AND local_date=$2 FOR UPDATE", [session.user.id, parsed.data.localDate]);
    if (!day.rowCount) throw new Error("NOT_FOUND");
    const id = day.rows[0].id as string;
    await client.query("WITH doomed AS (SELECT id FROM ledger_entries WHERE user_id=$1 AND workday_id=$2) UPDATE ledger_entries SET reverses_entry_id=NULL WHERE user_id=$1 AND (workday_id=$2 OR reverses_entry_id IN (SELECT id FROM doomed))", [session.user.id, id]);
    await client.query("DELETE FROM ledger_entries WHERE user_id=$1 AND workday_id=$2", [session.user.id, id]);
    await client.query("DELETE FROM school_days WHERE user_id=$1 AND local_date=$2", [session.user.id, parsed.data.localDate]);
    await client.query("DELETE FROM absences WHERE user_id=$1 AND starts_on <= $2::date AND ends_on >= $2::date", [session.user.id, parsed.data.localDate]);
    await client.query("DELETE FROM workdays WHERE id=$1 AND user_id=$2", [id, session.user.id]);
    await client.query("INSERT INTO audit_events(user_id,actor_user_id,action,entity_type,entity_id,details) VALUES($1,$1,'workday.deleted','workday',$2,$3::jsonb)", [session.user.id, id, JSON.stringify({ localDate: parsed.data.localDate })]);
    await client.query("COMMIT");
    return NextResponse.json({ success: true });
  } catch (error) {
    await client.query("ROLLBACK");
    const code = error instanceof Error ? error.message : "";
    return NextResponse.json({ error: code === "NOT_FOUND" ? "Für diesen Tag existiert kein Arbeitstag." : "Arbeitstag konnte nicht gelöscht werden." }, { status: code === "NOT_FOUND" ? 404 : 400 });
  } finally { client.release(); }
}
