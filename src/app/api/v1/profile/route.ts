import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { z } from "zod";
import { isTrustedRequestOrigin } from "@/server/security";
import { auth, pool } from "@/lib/auth";
import { assertTimezoneChangeAllowed } from "@/domain/profile/timezone";

export const runtime = "nodejs";
const schema = z.object({ timezone: z.string().min(1).max(100) });

export async function GET() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json({ error: "Nicht angemeldet." }, { status: 401 });
  const result = await pool.query("SELECT id, name, email, timezone, created_at FROM app_users WHERE id = $1", [session.user.id]);
  return NextResponse.json(result.rows[0] || null, { headers: { "Cache-Control": "no-store" } });
}

export async function PATCH(request: Request) {
  if (!isTrustedRequestOrigin(request)) return NextResponse.json({ error: "Ungültiger Request-Ursprung." }, { status: 403 });
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json({ error: "Nicht angemeldet." }, { status: 401 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Ungültige Zeitzone." }, { status: 400 });
  try {
    new Intl.DateTimeFormat("de-DE", { timeZone: parsed.data.timezone });
  } catch {
    return NextResponse.json({ error: "Diese IANA-Zeitzone ist nicht gültig." }, { status: 400 });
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
      parsed.data.timezone,
      Boolean(history.rows[0]?.has_workday_data),
    );

    await client.query("UPDATE app_users SET timezone = $2, updated_at = now() WHERE id = $1", [session.user.id, parsed.data.timezone]);
    await client.query("COMMIT");
    return NextResponse.json({ success: true, timezone: parsed.data.timezone });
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
