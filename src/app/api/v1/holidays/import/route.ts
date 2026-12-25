import { randomUUID } from "node:crypto";
import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { selectPublicHolidays, type PublicHoliday } from "@/domain/holiday/public-holidays";
import { auth } from "@/lib/auth";
import { audit, serverError, withUserTransaction } from "@/server/api";
import { readJson, readLimitedBody } from "@/server/request-body";
import { isTrustedRequestOrigin } from "@/server/security";
import { ensureWorkday } from "@/server/workdays";

export const runtime = "nodejs";
const states = ["BW","BY","BE","BB","HB","HH","HE","MV","NI","NW","RP","SL","SN","ST","SH","TH"] as const;
const schema = z.object({ federalState: z.enum(states), year: z.number().int().min(2000).max(2100) });

export async function POST(request: Request) {
  if (!isTrustedRequestOrigin(request)) return NextResponse.json({ error: "Ungültiger Request-Ursprung." }, { status: 403 });
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json({ error: "Nicht angemeldet." }, { status: 401 });
  const parsed = schema.safeParse(await readJson(request));
  if (!parsed.success) return NextResponse.json({ error: "Ungültiges Bundesland oder Zieljahr." }, { status: 400 });

  let holidays: PublicHoliday[];
  try {
    const response = await fetch(`https://nagerholidays.com/api/v4/Holidays/DE/${parsed.data.year}`, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(12_000),
      cache: "no-store",
      redirect: "error",
    });
    if (!response.ok) throw new Error("HOLIDAY_SOURCE_UNAVAILABLE");
    const body = await readLimitedBody(response, 256 * 1024);
    if (!body) throw new Error("HOLIDAY_SOURCE_INVALID");
    holidays = selectPublicHolidays(JSON.parse(new TextDecoder().decode(body)), parsed.data.year, parsed.data.federalState);
  } catch {
    return NextResponse.json({ error: "Die Feiertagsdaten konnten gerade nicht vom Feiertagsdienst geladen werden. Es wurden keine Einträge angelegt." }, { status: 502 });
  }

  const userId = session.user.id;
  const { federalState, year } = parsed.data;
  try {
    // Only now is a transaction opened: no database connection waits for the external service.
    const result = await withUserTransaction(userId, async (client) => {
      const dates: string[] = [];
      for (const holiday of holidays) {
        const inserted = await client.query(
          `INSERT INTO absences (user_id, absence_type, starts_on, ends_on, description, status, idempotency_key)
           SELECT $1, 'public_holiday', $2::date, $2::date, $3, 'confirmed', $4
           WHERE NOT EXISTS (SELECT 1 FROM absences WHERE user_id = $1 AND status = 'confirmed' AND starts_on <= $2::date AND ends_on >= $2::date)
             AND NOT EXISTS (SELECT 1 FROM school_days WHERE user_id = $1 AND local_date = $2::date AND status <> 'cancelled')
             AND NOT EXISTS (SELECT 1 FROM workdays WHERE user_id = $1 AND local_date = $2::date AND status = 'closed')`,
          [userId, holiday.date, holiday.name, randomUUID()],
        );
        if (!inserted.rowCount) continue;
        dates.push(holiday.date);
        await ensureWorkday(client, userId, holiday.date);
      }
      await client.query("UPDATE app_users SET federal_state = $2, updated_at = now() WHERE id = $1", [userId, federalState]);
      const counts = { created: dates.length, skipped: holidays.length - dates.length };
      await audit(client, userId, { action: "public_holidays.imported", entityType: "public_holiday", details: { federalState, year, ...counts } });
      return { year, federalState, ...counts, dates };
    });
    return NextResponse.json(result);
  } catch (error) {
    return serverError(userId, request, error, "Feiertage konnten nicht gespeichert werden. Es wurden keine Änderungen übernommen.");
  }
}
