import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { auth, pool } from "@/lib/auth";
import { isAdmin } from "@/server/admin";
import packageJson from "../../../../../package.json";
import { getServerDiagnostics, recordServerDiagnostic } from "@/server/diagnostics";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json({ error: "Nicht angemeldet." }, { status: 401 });

  try {
    const result = await pool.query<{ version: string }>("SELECT current_setting('server_version') AS version");
    const version = result.rows[0]?.version || "unknown";
    const versionMajor = Number.parseInt(version.split(".")[0], 10);
    return NextResponse.json({
      app: { name: "Zeitlotse", version: packageJson.version },
      server: { runtime: "nodejs", ...(await isAdmin(session.user.id) ? { nodeVersion: process.version } : {}) },
      database: { status: "ok", versionMajor: Number.isFinite(versionMajor) ? versionMajor : null },
      recentErrors: getServerDiagnostics(session.user.id, 50),
      generatedAt: new Date().toISOString(),
    }, { headers: { "Cache-Control": "no-store, private" } });
  } catch (error) {
    const requestId = recordServerDiagnostic(session.user.id, request, error);
    return NextResponse.json(
      { error: "Diagnoseinformationen konnten nicht vollständig geladen werden.", requestId },
      { status: 503, headers: { "Cache-Control": "no-store, private", "X-Request-ID": requestId } },
    );
  }
}
