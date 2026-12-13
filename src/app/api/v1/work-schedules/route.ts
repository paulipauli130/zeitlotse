import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { z } from "zod";
import { calendarDateSchema } from "@/lib/date-validation";
import { isTrustedRequestOrigin } from "@/server/security";
import { auth, pool } from "@/lib/auth";

export const runtime = "nodejs";
const schema = z.object({
  name: z.string().trim().min(2).max(100),
  validFrom: calendarDateSchema,
  validUntil: calendarDateSchema.nullable().optional(),
  mondayMinutes: z.number().int().min(0).max(1440),
  tuesdayMinutes: z.number().int().min(0).max(1440),
  wednesdayMinutes: z.number().int().min(0).max(1440),
  thursdayMinutes: z.number().int().min(0).max(1440),
  fridayMinutes: z.number().int().min(0).max(1440),
  saturdayMinutes: z.number().int().min(0).max(1440),
  sundayMinutes: z.number().int().min(0).max(1440),
});
const idSchema = z.object({ id: z.string().uuid() });
const updateSchema = schema.extend({ id: z.string().uuid() });

export async function GET() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json({ error: "Nicht angemeldet." }, { status: 401 });
  const result = await pool.query("SELECT * FROM work_schedules WHERE user_id = $1 ORDER BY valid_from DESC", [session.user.id]);
  return NextResponse.json(result.rows, { headers: { "Cache-Control": "no-store, private" } });
}

export async function POST(request: Request) {
  if (!isTrustedRequestOrigin(request)) return NextResponse.json({ error: "Ungültiger Request-Ursprung." }, { status: 403 });
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json({ error: "Nicht angemeldet." }, { status: 401 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Ungültige Sollzeitangaben.", details: parsed.error.flatten() }, { status: 400 });
  const value = parsed.data;
  if (value.validUntil && value.validUntil <= value.validFrom) return NextResponse.json({ error: "Das Enddatum muss nach dem Startdatum liegen." }, { status: 400 });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT id FROM app_users WHERE id = $1 FOR UPDATE", [session.user.id]);
    const futureConflict = await client.query(
      "SELECT id FROM work_schedules WHERE user_id=$1 AND valid_from >= $2::date AND valid_from < COALESCE($3::date,'infinity'::date) LIMIT 1",
      [session.user.id, value.validFrom, value.validUntil || null],
    );
    if (futureConflict.rowCount) throw new Error("SCHEDULE_OVERLAP");
    await client.query(
      "UPDATE work_schedules SET valid_until=$2 WHERE user_id=$1 AND valid_from < $2::date AND (valid_until IS NULL OR valid_until > $2::date)",
      [session.user.id, value.validFrom],
    );
    const result = await client.query(
      `INSERT INTO work_schedules (user_id,name,valid_from,valid_until,monday_minutes,tuesday_minutes,wednesday_minutes,thursday_minutes,friday_minutes,saturday_minutes,sunday_minutes)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
      [session.user.id,value.name,value.validFrom,value.validUntil || null,value.mondayMinutes,value.tuesdayMinutes,value.wednesdayMinutes,value.thursdayMinutes,value.fridayMinutes,value.saturdayMinutes,value.sundayMinutes],
    );
    await client.query("COMMIT");
    return NextResponse.json(result.rows[0], { status: 201 });
  } catch (error) {
    await client.query("ROLLBACK");
    const code = error instanceof Error ? error.message : "";
    return NextResponse.json({ error: code === "SCHEDULE_OVERLAP" ? "Der Gültigkeitszeitraum überschneidet sich mit einem vorhandenen Arbeitszeitmodell." : "Arbeitszeitmodell konnte nicht gespeichert werden." }, { status: code === "SCHEDULE_OVERLAP" ? 409 : 400 });
  } finally { client.release(); }
}

export async function PATCH(request: Request) {
  if (!isTrustedRequestOrigin(request)) return NextResponse.json({ error: "Ungültiger Request-Ursprung." }, { status: 403 });
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json({ error: "Nicht angemeldet." }, { status: 401 });
  const parsed = updateSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Ungültige Modelldaten.", details: parsed.error.flatten() }, { status: 400 });
  const { id, ...value } = parsed.data;
  if (value.validUntil && value.validUntil <= value.validFrom) return NextResponse.json({ error: "Das Enddatum muss nach dem Startdatum liegen." }, { status: 400 });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT id FROM app_users WHERE id=$1 FOR UPDATE", [session.user.id]);
    const current = await client.query("SELECT id FROM work_schedules WHERE id=$1 AND user_id=$2 FOR UPDATE", [id,session.user.id]);
    if (!current.rowCount) throw new Error("NOT_FOUND");
    const overlap = await client.query("SELECT id FROM work_schedules WHERE user_id=$1 AND id<>$2 AND valid_from < COALESCE($4::date,'infinity'::date) AND COALESCE(valid_until,'infinity'::date) > $3::date LIMIT 1", [session.user.id,id,value.validFrom,value.validUntil || null]);
    if (overlap.rowCount) throw new Error("SCHEDULE_OVERLAP");
    const result = await client.query(
      `UPDATE work_schedules SET name=$3,valid_from=$4,valid_until=$5,monday_minutes=$6,tuesday_minutes=$7,wednesday_minutes=$8,thursday_minutes=$9,friday_minutes=$10,saturday_minutes=$11,sunday_minutes=$12
       WHERE id=$1 AND user_id=$2 RETURNING *`,
      [id,session.user.id,value.name,value.validFrom,value.validUntil || null,value.mondayMinutes,value.tuesdayMinutes,value.wednesdayMinutes,value.thursdayMinutes,value.fridayMinutes,value.saturdayMinutes,value.sundayMinutes],
    );
    await client.query("INSERT INTO audit_events(user_id,actor_user_id,action,entity_type,entity_id,details) VALUES($1,$1,'work_schedule.updated','work_schedule',$2,$3::jsonb)",[session.user.id,id,JSON.stringify({name:value.name,validFrom:value.validFrom,validUntil:value.validUntil})]);
    await client.query("COMMIT");
    return NextResponse.json(result.rows[0]);
  } catch (error) {
    await client.query("ROLLBACK");
    const code=error instanceof Error?error.message:"";
    return NextResponse.json({error:code==="NOT_FOUND"?"Arbeitszeitmodell nicht gefunden.":code==="SCHEDULE_OVERLAP"?"Der Gültigkeitszeitraum überschneidet sich mit einem anderen Modell.":"Arbeitszeitmodell konnte nicht geändert werden."},{status:code==="NOT_FOUND"?404:code==="SCHEDULE_OVERLAP"?409:400});
  } finally { client.release(); }
}

export async function DELETE(request: Request) {
  if (!isTrustedRequestOrigin(request)) return NextResponse.json({ error: "Ungültiger Request-Ursprung." }, { status: 403 });
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json({ error: "Nicht angemeldet." }, { status: 401 });
  const parsed=idSchema.safeParse(await request.json().catch(()=>null));
  if(!parsed.success) return NextResponse.json({error:"Ungültige Modell-ID."},{status:400});
  const client=await pool.connect();
  try{
    await client.query("BEGIN");
    await client.query("SELECT id FROM app_users WHERE id=$1 FOR UPDATE",[session.user.id]);
    const item=await client.query("SELECT id FROM work_schedules WHERE id=$1 AND user_id=$2 FOR UPDATE",[parsed.data.id,session.user.id]);
    if(!item.rowCount) throw new Error("NOT_FOUND");
    const used=await client.query("SELECT 1 FROM workdays WHERE user_id=$1 AND schedule_id=$2 LIMIT 1",[session.user.id,parsed.data.id]);
    if(used.rowCount) throw new Error("IN_USE");
    await client.query("DELETE FROM work_schedules WHERE id=$1 AND user_id=$2",[parsed.data.id,session.user.id]);
    await client.query("INSERT INTO audit_events(user_id,actor_user_id,action,entity_type,entity_id) VALUES($1,$1,'work_schedule.deleted','work_schedule',$2)",[session.user.id,parsed.data.id]);
    await client.query("COMMIT");
    return NextResponse.json({success:true});
  }catch(error){
    await client.query("ROLLBACK");
    const code=error instanceof Error?error.message:"";
    return NextResponse.json({error:code==="NOT_FOUND"?"Arbeitszeitmodell nicht gefunden.":code==="IN_USE"?"Das Modell wird von bestehenden Arbeitstagen verwendet und kann deshalb nicht gelöscht werden.":"Arbeitszeitmodell konnte nicht gelöscht werden."},{status:code==="NOT_FOUND"?404:code==="IN_USE"?409:400});
  }finally{client.release();}
}
