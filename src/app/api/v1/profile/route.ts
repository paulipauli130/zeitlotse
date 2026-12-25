import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { z } from "zod";
import { isTrustedRequestOrigin } from "@/server/security";
import { readJson } from "@/server/request-body";
import { auth, pool } from "@/lib/auth";
import { assertTimezoneChangeAllowed } from "@/domain/profile/timezone";

export const runtime = "nodejs";
const states = ["BW","BY","BE","BB","HB","HH","HE","MV","NI","NW","RP","SL","SN","ST","SH","TH"] as const;
const schema = z.object({ timezone: z.string().min(1).max(100).optional(), federalState: z.enum(states).nullable().optional() });

export async function GET() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json({ error: "Nicht angemeldet." }, { status: 401 });
  const result = await pool.query("SELECT id, name, email, timezone, federal_state, created_at FROM app_users WHERE id = $1", [session.user.id]);
  return NextResponse.json(result.rows[0] || null, { headers: { "Cache-Control": "no-store" } });
}

export async function PATCH(request: Request) {
  if (!isTrustedRequestOrigin(request)) return NextResponse.json({ error: "Ungültiger Request-Ursprung." }, { status: 403 });
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json({ error: "Nicht angemeldet." }, { status: 401 });
  const parsed = schema.safeParse(await readJson(request));
  if (!parsed.success || (!parsed.data.timezone && parsed.data.federalState === undefined)) return NextResponse.json({ error: "Ungültige Profileinstellungen." }, { status: 400 });
  if (parsed.data.timezone) {
    try { new Intl.DateTimeFormat("de-DE", { timeZone: parsed.data.timezone }); }
    catch { return NextResponse.json({ error: "Diese IANA-Zeitzone ist nicht gültig." }, { status: 400 }); }
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const user = await client.query("SELECT timezone FROM app_users WHERE id = $1 FOR UPDATE", [session.user.id]);
    if (!user.rowCount) {
      await client.query("ROLLBACK");
      return NextResponse.json({ error: "Benutzerkonto nicht gefunden." }, { status: 404 });
    }

    const history = await client.query(
      "SELECT EXISTS (SELECT 1 FROM workdays WHERE user_id = $1) AS has_workday_data",
      [session.user.id],
    );
    assertTimezoneChangeAllowed(
      String(user.rows[0].timezone),
      parsed.data.timezone || String(user.rows[0].timezone),
      Boolean(history.rows[0]?.has_workday_data),
    );

    await client.query(
      "UPDATE app_users SET timezone = COALESCE($2, timezone), federal_state = CASE WHEN $3::boolean THEN $4 ELSE federal_state END, updated_at = now() WHERE id = $1",
      [session.user.id, parsed.data.timezone ?? null, parsed.data.federalState !== undefined, parsed.data.federalState ?? null],
    );
    await client.query("COMMIT");
    return NextResponse.json({ success: true, timezone: parsed.data.timezone ?? String(user.rows[0].timezone), federalState: parsed.data.federalState });
  } catch (error) {
    await client.query("ROLLBACK");
    if (error instanceof Error && error.message === "TIMEZONE_LOCKED") {
      return NextResponse.json(
        { error: "Die Zeitzone kann nach der ersten erfassten Zeit oder angelegten Abwesenheit bzw. Berufsschule nicht mehr geändert werden, weil dies historische Tageszuordnungen verändern würde." },
        { status: 409 },
      );
    }
    return NextResponse.json({ error: "Zeitzone konnte nicht gespeichert werden." }, { status: 500 });
  } finally {
    client.release();
  }
}
