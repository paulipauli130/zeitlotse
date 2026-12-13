import { NextResponse } from "next/server";
import { pool } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const [users, setup] = await Promise.all([
      pool.query("SELECT EXISTS (SELECT 1 FROM app_users) AS initialized"),
      pool.query("SELECT EXISTS (SELECT 1 FROM installation_bootstrap WHERE id = 1 AND consumed_at IS NULL) AS key_available"),
    ]);
    const initialized = Boolean(users.rows[0]?.initialized);
    return NextResponse.json(
      {
        setupAvailable: !initialized && Boolean(setup.rows[0]?.key_available),
        smtpConfigured: Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASSWORD),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return NextResponse.json({ error: "Datenbank nicht bereit." }, { status: 503 });
  }
}
