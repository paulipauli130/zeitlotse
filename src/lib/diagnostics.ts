export type ClientDiagnosticEvent = {
  timestamp: string;
  type: "runtime_error" | "unhandled_rejection" | "api_failure";
  message: string;
  path?: string;
  method?: string;
  status?: number;
  durationMs?: number;
  requestId?: string;
  errorName?: string;
  stack?: string;
};

const STORAGE_KEY = "zeitlotse-diagnostics-v1";
const MAX_EVENTS = 150;
const MAX_TEXT_LENGTH = 8_000;

export function sanitizeDiagnosticText(value: string): string {
  return value
    .slice(0, MAX_TEXT_LENGTH)
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, "[redacted-email]")
    .replace(/\bBearer\s+[A-Za-z0-9._~+/-]+=*/gi, "Bearer [redacted]")
    .replace(/\b(?:eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,})\b/g, "[redacted-token]")
    .replace(/((?:password|passwd|secret|token|authorization|cookie|api[_-]?key)\s*[:=]\s*)[^\s,;]+/gi, "$1[redacted]")
    .replace(/(https?:\/\/[^\s?#]+)[?#][^\s]*/gi, "$1?[redacted]");
}

function safePath(value: string): string {
  try {
    const url = new URL(value, typeof window === "undefined" ? "http://localhost" : window.location.origin);
    return url.pathname.slice(0, 300);
  } catch {
    return value.split(/[?#]/, 1)[0].slice(0, 300);
  }
}

export function recordClientDiagnostic(event: Omit<ClientDiagnosticEvent, "timestamp">): void {
  if (typeof window === "undefined") return;
  const safeEvent: ClientDiagnosticEvent = {
    ...event,
    timestamp: new Date().toISOString(),
    message: sanitizeDiagnosticText(event.message),
    ...(event.path ? { path: safePath(event.path) } : {}),
    ...(event.errorName ? { errorName: sanitizeDiagnosticText(event.errorName).slice(0, 100) } : {}),
    ...(event.stack ? { stack: sanitizeDiagnosticText(event.stack) } : {}),
    ...(event.requestId ? { requestId: event.requestId.slice(0, 100) } : {}),
  };
  try {
    const current = readClientDiagnostics();
    current.push(safeEvent);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(current.slice(-MAX_EVENTS)));
  } catch {
    // Diagnostics must never interfere with normal app behavior.
  }
}

export function readClientDiagnostics(): ClientDiagnosticEvent[] {
  if (typeof window === "undefined") return [];
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(STORAGE_KEY) || "[]");
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is ClientDiagnosticEvent =>
      Boolean(item && typeof item === "object" &&
        typeof item.timestamp === "string" &&
        typeof item.message === "string" &&
        ["runtime_error", "unhandled_rejection", "api_failure"].includes(item.type)),
    ).slice(-MAX_EVENTS);
  } catch {
    return [];
  }
}

export function clearClientDiagnostics(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore unavailable browser storage.
  }
}
