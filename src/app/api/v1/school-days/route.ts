import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { z } from "zod";
import { isTrustedRequestOrigin } from "@/server/security";
import { readJson } from "@/server/request-body";
import { auth, pool } from "@/lib/auth";
import { ensureWorkday } from "@/server/workdays";
import { calendarDateSchema } from "@/lib/date-validation";

export const runtime = "nodejs";
const schema = z.object({
  localDate: calendarDateSchema,
  status: z.enum(["scheduled", "attended", "cancelled"]),
  creditMinutes: z.number().int().min(0).max(1440).optional(),
  idempotencyKey: z.string().uuid(),
});

export async function GET() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json({ error: "Nicht angemeldet." }, { status: 401 });
  const result = await pool.query("SELECT * FROM school_days WHERE user_id = $1 ORDER BY local_date DESC", [session.user.id]);
  return NextResponse.json(result.rows, { headers: { "Cache-Control": "no-store, private" } });
}


const updateSchema = z.object({
  id: z.string().uuid(),
  localDate: calendarDateSchema,
  status: z.enum(["scheduled", "attended", "cancelled"]),
  creditMinutes: z.number().int().min(0).max(1440),
});

const idSchema = z.object({ id: z.string().uuid() });

export async function PATCH(request: Request) {
  if (!isTrustedRequestOrigin(request)) return NextResponse.json({ error: "Ungültiger Request-Ursprung." }, { status: 403 });
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json({ error: "Nicht angemeldet." }, { status: 401 });
  const parsed = updateSchema.safeParse(await readJson(request));
  if (!parsed.success) return NextResponse.json({ error: "Ungültiger Berufsschultag.", details: parsed.error.flatten() }, { status: 400 });
  const value = parsed.data;
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT id FROM app_users WHERE id=$1 FOR UPDATE", [session.user.id]);
    const day = await client.query("SELECT * FROM school_days WHERE id=$1 AND user_id=$2 FOR UPDATE", [value.id,session.user.id]);
    if (!day.rowCount) throw new Error("NOT_FOUND");
    const previousDate = String(day.rows[0].local_date).slice(0,10);
    for (const date of new Set([previousDate,value.localDate])) {
      const workday = await client.query("SELECT status FROM workdays WHERE user_id=$1 AND local_date=$2 FOR UPDATE", [session.user.id,date]);
      if (workday.rows[0]?.status === "closed") throw new Error("DAY_CLOSED");
    }
    const duplicate = await client.query("SELECT 1 FROM school_days WHERE user_id=$1 AND local_date=$2 AND id<>$3 LIMIT 1", [session.user.id,value.localDate,value.id]);
    if (duplicate.rowCount) throw new Error("DATE_EXISTS");
    if (value.status !== "cancelled") {
      const absence = await client.query("SELECT 1 FROM absences WHERE user_id=$1 AND status='confirmed' AND starts_on <= $2::date AND ends_on >= $2::date LIMIT 1", [session.user.id,value.localDate]);
      if (absence.rowCount) throw new Error("ABSENCE_CONFLICT");
    }
    const credit = value.status === "cancelled" ? 0 : value.creditMinutes;
    const updated = await client.query("UPDATE school_days SET local_date=$3,status=$4,credit_minutes=$5,updated_at=now() WHERE id=$1 AND user_id=$2 RETURNING *", [value.id,session.user.id,value.localDate,value.status,credit]);
    if (value.localDate !== previousDate) await ensureWorkday(client,session.user.id,value.localDate);
    await client.query("INSERT INTO audit_events(user_id,actor_user_id,action,entity_type,entity_id,details) VALUES($1,$1,'school_day.updated','school_day',$2,$3::jsonb)", [session.user.id,value.id,JSON.stringify({ previousDate,localDate:value.localDate,status:value.status,creditMinutes:credit })]);
    await client.query("COMMIT");
    return NextResponse.json(updated.rows[0]);
  } catch (error) {
    await client.query("ROLLBACK");
    const code=error instanceof Error?error.message:"";
    const messages:Record<string,string>={NOT_FOUND:"Berufsschultag nicht gefunden.",DAY_CLOSED:"Ein abgeschlossener Tag kann nicht verändert werden. Nutze eine Gleitzeitkorrektur.",ABSENCE_CONFLICT:"Für diesen Tag ist eine Abwesenheit eingetragen.",DATE_EXISTS:"Für das neue Datum existiert bereits ein Berufsschuleintrag."};
    return NextResponse.json({error:messages[code]||"Berufsschultag konnte nicht geändert werden."},{status:code==="NOT_FOUND"?404:409});
  } finally { client.release(); }
}

export async function DELETE(request: Request) {
  if (!isTrustedRequestOrigin(request)) return NextResponse.json({ error: "Ungültiger Request-Ursprung." }, { status: 403 });
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json({ error: "Nicht angemeldet." }, { status: 401 });
  const parsed=idSchema.safeParse(await readJson(request));
  if(!parsed.success) return NextResponse.json({error:"Ungültige Berufsschultag-ID."},{status:400});
  const client=await pool.connect();
  try{
    await client.query("BEGIN");
    await client.query("SELECT id FROM app_users WHERE id=$1 FOR UPDATE",[session.user.id]);
    const day=await client.query("SELECT * FROM school_days WHERE id=$1 AND user_id=$2 FOR UPDATE",[parsed.data.id,session.user.id]);
    if(!day.rowCount) throw new Error("NOT_FOUND");
    const date=String(day.rows[0].local_date).slice(0,10);
    await client.query("DELETE FROM school_days WHERE id=$1 AND user_id=$2",[parsed.data.id,session.user.id]);
    await client.query("WITH doomed AS (SELECT l.id FROM ledger_entries l JOIN workdays w ON w.id=l.workday_id WHERE l.user_id=$1 AND w.local_date=$2) UPDATE ledger_entries SET reverses_entry_id=NULL WHERE user_id=$1 AND (reverses_entry_id IN (SELECT id FROM doomed) OR workday_id IN (SELECT id FROM workdays WHERE user_id=$1 AND local_date=$2))",[session.user.id,date]);
    await client.query("DELETE FROM ledger_entries WHERE user_id=$1 AND workday_id IN (SELECT id FROM workdays WHERE user_id=$1 AND local_date=$2)",[session.user.id,date]);
    await client.query("UPDATE workdays SET status='open', closed_at=NULL, actual_minutes=0, balance_minutes=0, updated_at=now() WHERE user_id=$1 AND local_date=$2",[session.user.id,date]);
    await client.query("INSERT INTO audit_events(user_id,actor_user_id,action,entity_type,entity_id,details) VALUES($1,$1,'school_day.deleted','school_day',$2,$3::jsonb)",[session.user.id,parsed.data.id,JSON.stringify({localDate:date})]);
    await client.query("COMMIT");
    return NextResponse.json({success:true});
  }catch(error){
    await client.query("ROLLBACK");
    const code=error instanceof Error?error.message:"";
    return NextResponse.json({error:code==="NOT_FOUND"?"Berufsschultag nicht gefunden.":"Berufsschultag konnte nicht gelöscht werden."},{status:code==="NOT_FOUND"?404:400});
  }finally{client.release();}
}

export async function POST(request: Request) {
  if (!isTrustedRequestOrigin(request)) return NextResponse.json({ error: "Ungültiger Request-Ursprung." }, { status: 403 });
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json({ error: "Nicht angemeldet." }, { status: 401 });
  const parsed = schema.safeParse(await readJson(request));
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
    const workday = await client.query(
      "SELECT status FROM workdays WHERE user_id = $1 AND local_date = $2 FOR UPDATE",
      [session.user.id, value.localDate],
    );
    if (workday.rows[0]?.status === "closed") throw new Error("DAY_CLOSED");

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
      DAY_CLOSED: "Dieser Arbeitstag ist bereits abgeschlossen und kann nicht mehr geändert werden.",
      DATE_EXISTS: "Für diesen Tag existiert bereits ein Berufsschuleintrag.",
      IDEMPOTENCY_CONFLICT: "Der Buchungsschlüssel wurde bereits für einen anderen Berufsschultag verwendet.",
    };
    return NextResponse.json({ error: messages[code] || "Berufsschultag konnte nicht gespeichert werden." }, { status: code === "DATE_CONFLICT" || code === "DATE_EXISTS" || code === "IDEMPOTENCY_CONFLICT" || code === "DAY_CLOSED" ? 409 : 400 });
  } finally { client.release(); }
}
