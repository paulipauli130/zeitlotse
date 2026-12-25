import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { z } from "zod";
import { isTrustedRequestOrigin } from "@/server/security";
import { readJson } from "@/server/request-body";
import { auth } from "@/lib/auth";
import { applyClockAction, getClockSnapshot } from "@/server/clock";
import { recordServerDiagnostic } from "@/server/diagnostics";

export const runtime = "nodejs";
const bodySchema = z.object({
  action: z.enum(["clock_in", "clock_out", "break_start", "break_end"]),
  idempotencyKey: z.string().uuid(),
  occurredAt: z.string().datetime().optional(),
});

export async function GET() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json({ error: "Nicht angemeldet." }, { status: 401 });
  const snapshot = await getClockSnapshot(session.user.id);
  return NextResponse.json(snapshot, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  if (!isTrustedRequestOrigin(request)) return NextResponse.json({ error: "Ungültiger Request-Ursprung." }, { status: 403 });
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json({ error: "Nicht angemeldet." }, { status: 401 });
  const parsed = bodySchema.safeParse(await readJson(request));
  if (!parsed.success) return NextResponse.json({ error: "Ungültige Eingabe.", details: parsed.error.flatten() }, { status: 400 });
  try {
    const result = await applyClockAction(session.user.id, parsed.data.action, parsed.data.idempotencyKey, parsed.data.occurredAt);
    return NextResponse.json(result);
  } catch (error) {
    const code = error instanceof Error ? error.message : "UNKNOWN";
    const messages: Record<string, string> = {
      ALREADY_CLOCKED_IN: "Du bist bereits eingestempelt.",
      NOT_CLOCKED_IN: "Du bist aktuell nicht eingestempelt.",
      BREAK_STILL_OPEN: "Beende zuerst deine laufende Pause.",
      BREAK_ALREADY_OPEN: "Es läuft bereits eine Pause.",
      NO_OPEN_BREAK: "Es läuft keine Pause.",
      IDEMPOTENCY_CONFLICT: "Dieser Buchungsschlüssel wurde bereits für eine andere Aktion verwendet.",
      USER_NOT_FOUND: "Benutzerkonto nicht gefunden.",
      DAY_CLOSED: "Der betroffene Arbeitstag ist bereits abgeschlossen. Die Buchung wurde nicht übernommen.",
      INVALID_TIMESTAMP: "Zeitpunkt muss auf eine volle Minute fallen.",
      TIMESTAMP_OUT_OF_RANGE: "Offline-Buchungen dürfen höchstens sieben Tage zurückliegen und nicht in der Zukunft liegen.",
      WORK_INTERVAL_OVERLAP: "Der Zeitpunkt überschneidet sich mit einer bereits erfassten Arbeitszeit.",
      EVENT_OUT_OF_ORDER: "Offline-Buchungen müssen in zeitlicher Reihenfolge synchronisiert werden.",
      INVALID_INTERVAL_ORDER: "Der Buchungszeitpunkt muss nach dem Beginn des laufenden Intervalls liegen.",
    };
    if (messages[code]) {
      return NextResponse.json(
        { error: messages[code] },
        { status: code === "IDEMPOTENCY_CONFLICT" || code === "DAY_CLOSED" ? 409 : 400 },
      );
    }
    const requestId = recordServerDiagnostic(session.user.id, request, error);
    return NextResponse.json(
      { error: "Buchung konnte aufgrund eines Serverfehlers nicht verarbeitet werden.", requestId },
      { status: 500, headers: { "Cache-Control": "no-store, private", "X-Request-ID": requestId } },
    );
  }
}
