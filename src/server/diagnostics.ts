import { randomUUID } from "node:crypto";
import { sanitizeDiagnosticText } from "@/lib/diagnostics";

export type ServerDiagnosticEvent = {
  timestamp: string;
  requestId: string;
  method: string;
  path: string;
  status: number;
  errorName: string;
  errorCode: string | null;
  message: string;
  stack: string | null;
};

/** Where the app is installed is nobody's business; the path inside the app is enough. */
const clean = (text: string) => sanitizeDiagnosticText(text.replaceAll(process.cwd() + "/", ""));

type StoredEvent = ServerDiagnosticEvent & { userId: string };
type DiagnosticGlobal = typeof globalThis & { __zeitlotseDiagnosticEvents?: StoredEvent[] };

const MAX_EVENTS = 200;

function store(): StoredEvent[] {
  const root = globalThis as DiagnosticGlobal;
  root.__zeitlotseDiagnosticEvents ??= [];
  return root.__zeitlotseDiagnosticEvents;
}

export function recordServerDiagnostic(userId: string, request: Request, error: unknown, status = 500): string {
  const requestId = randomUUID();
  const candidate = error && typeof error === "object" ? error as { name?: unknown; message?: unknown; stack?: unknown; code?: unknown } : {};
  const errorName = typeof candidate.name === "string" ? candidate.name : "Error";
  const message = clean(typeof candidate.message === "string" ? candidate.message : String(error));
  const stack = typeof candidate.stack === "string" ? clean(candidate.stack) : null;
  const errorCode = typeof candidate.code === "string" ? candidate.code.slice(0, 80) : null;
  const url = new URL(request.url);
  const event: StoredEvent = {
    userId,
    timestamp: new Date().toISOString(),
    requestId,
    method: request.method,
    path: url.pathname,
    status,
    errorName: sanitizeDiagnosticText(errorName).slice(0, 100),
    errorCode,
    message,
    stack,
  };
  const events = store();
  events.push(event);
  if (events.length > MAX_EVENTS) events.splice(0, events.length - MAX_EVENTS);

  console.error(JSON.stringify({
    level: "error",
    source: "zeitlotse",
    timestamp: event.timestamp,
    requestId,
    method: event.method,
    path: event.path,
    status,
    errorName: event.errorName,
    errorCode,
    message,
    stack,
  }));
  return requestId;
}

export function getServerDiagnostics(userId: string, limit = 50): ServerDiagnosticEvent[] {
  return store()
    .filter((event) => event.userId === userId)
    .slice(-Math.max(1, Math.min(limit, 100)))
    .reverse()
    .map((event) => ({
      timestamp: event.timestamp,
      requestId: event.requestId,
      method: event.method,
      path: event.path,
      status: event.status,
      errorName: event.errorName,
      errorCode: event.errorCode,
      message: event.message,
      stack: event.stack,
    }));
}
