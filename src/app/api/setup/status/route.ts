import { NextResponse } from "next/server";
import { pool } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const result = await pool.query("SELECT EXISTS (SELECT 1 FROM app_users) AS initialized");
    return NextResponse.json(
      { setupAvailable: !result.rows[0]?.initialized, smtpConfigured: Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASSWORD) },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return NextResponse.json({ error: "Datenbank nicht bereit." }, { status: 503 });
  }
}
