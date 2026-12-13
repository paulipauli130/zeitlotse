import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { z } from "zod";
import { randomUUID } from "node:crypto";
import { auth, pool } from "@/lib/auth";
import { isTrustedRequestOrigin } from "@/server/security";
import { ensureWorkday } from "@/server/workdays";
import { calendarDateSchema } from "@/lib/date-validation";

export const runtime = "nodejs";
const states = ["BW","BY","BE","BB","HB","HH","HE","MV","NI","NW","RP","SL","SN","ST","SH","TH"] as const;
const schema = z.object({ federalState: z.enum(states), year: z.number().int().min(2000).max(2100) });
type Holiday = { date: string; localName?: string; name?: string; nationalHoliday: boolean; subdivisionCodes?: string[] | null; holidayTypes?: string[] | null };

export async function POST(request: Request) {
  if (!isTrustedRequestOrigin(request)) return NextResponse.json({ error: "Ungültiger Request-Ursprung." }, { status: 403 });
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json({ error: "Nicht angemeldet." }, { status: 401 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Ungültiges Bundesland oder Zieljahr." }, { status: 400 });

  let holidays: Holiday[];
  try {
    const response = await fetch(`https://nagerholidays.com/api/v4/Holidays/DE/${parsed.data.year}`, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(12_000),
      cache: "no-store",
    });
    if (!response.ok) throw new Error("HOLIDAY_SOURCE_UNAVAILABLE");
    const payload: unknown = await response.json();
    if (!Array.isArray(payload)) throw new Error("HOLIDAY_SOURCE_INVALID");
    holidays = (payload as Holiday[]).filter((holiday) =>
      typeof holiday.date === "string" &&
      (holiday.nationalHoliday || holiday.subdivisionCodes?.includes(`DE-${parsed.data.federalState}`)) &&
      holiday.holidayTypes?.includes("Public"),
    );
  } catch {
    return NextResponse.json({ error: "Die Feiertagsdaten konnten gerade nicht vom Feiertagsdienst geladen werden. Es wurden keine Einträge angelegt." }, { status: 502 });
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT id FROM app_users WHERE id=$1 FOR UPDATE", [session.user.id]);
    const created: string[] = [];
    let skipped = 0;
    for (const holiday of holidays) {
      const date = calendarDateSchema.safeParse(holiday.date);
      if (!date.success) continue;
      const conflict = await client.query(
        "SELECT 1 FROM absences WHERE user_id=$1 AND status='confirmed' AND starts_on <= $2::date AND ends_on >= $2::date UNION ALL SELECT 1 FROM school_days WHERE user_id=$1 AND local_date=$2::date UNION ALL SELECT 1 FROM workdays WHERE user_id=$1 AND local_date=$2::date AND status='closed' LIMIT 1",
        [session.user.id, holiday.date],
      );
      if (conflict.rowCount) { skipped++; continue; }
      const inserted = await client.query(
        "INSERT INTO absences(user_id,absence_type,starts_on,ends_on,description,status,idempotency_key) VALUES($1,'public_holiday',$2,$2,$3,'confirmed',$4) ON CONFLICT(user_id,idempotency_key) DO NOTHING RETURNING starts_on",
        [session.user.id, holiday.date, holiday.localName || holiday.name || "Gesetzlicher Feiertag", randomUUID()],
      );
      if (inserted.rowCount) {
        created.push(holiday.date);
        await ensureWorkday(client, session.user.id, holiday.date);
      } else skipped++;
    }
    await client.query(
      "UPDATE app_users SET federal_state=$2, updated_at=now() WHERE id=$1",
      [session.user.id, parsed.data.federalState],
    );
    await client.query(
      "INSERT INTO audit_events(user_id,actor_user_id,action,entity_type,details) VALUES($1,$1,'public_holidays.imported','public_holiday',$2::jsonb)",
      [session.user.id, JSON.stringify({ federalState: parsed.data.federalState, year: parsed.data.year, created: created.length, skipped })],
    );
    await client.query("COMMIT");
    return NextResponse.json({ year: parsed.data.year, federalState: parsed.data.federalState, created: created.length, skipped, dates: created });
  } catch {
    await client.query("ROLLBACK");
    return NextResponse.json({ error: "Feiertage konnten nicht gespeichert werden. Es wurden keine Änderungen übernommen." }, { status: 500 });
  } finally { client.release(); }
}
