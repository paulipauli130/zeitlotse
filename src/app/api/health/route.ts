import { NextResponse } from "next/server";
import { pool } from "@/lib/db-pool";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    // Uses the same pool as every business route, so an exhausted pool is reported as well.
    await pool.query("SELECT 1");
    return NextResponse.json({ status: "ok", service: "zeitlotse", database: "ok", timestamp: new Date().toISOString() }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ status: "degraded", service: "zeitlotse", database: "unavailable" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
