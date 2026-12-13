"use client";

import { useEffect } from "react";
import { recordClientDiagnostic } from "@/lib/diagnostics";

export function DiagnosticsCapture() {
  useEffect(() => {
    const originalFetch = window.fetch.bind(window);
    const wrappedFetch: typeof window.fetch = async (input, init) => {
      const rawUrl = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      const requestUrl = new URL(rawUrl, window.location.origin);
      const isAppApi = requestUrl.origin === window.location.origin && requestUrl.pathname.startsWith("/api/");
      if (!isAppApi) return originalFetch(input, init);

      const method = (init?.method || (input instanceof Request ? input.method : "GET")).toUpperCase();
      const startedAt = performance.now();
      try {
        const response = await originalFetch(input, init);
        if (!response.ok) {
          recordClientDiagnostic({
            type: "api_failure",
            message: "HTTP " + response.status + " bei " + method + " " + requestUrl.pathname,
            path: requestUrl.pathname,
            method,
            status: response.status,
            durationMs: Math.round(performance.now() - startedAt),
            requestId: response.headers.get("x-request-id") || undefined,
          });
        }
        return response;
      } catch (error) {
        recordClientDiagnostic({
          type: "api_failure",
          message: error instanceof Error ? error.message : "Netzwerkfehler bei " + method + " " + requestUrl.pathname,
          path: requestUrl.pathname,
          method,
          durationMs: Math.round(performance.now() - startedAt),
          errorName: error instanceof Error ? error.name : "NetworkError",
        });
        throw error;
      }
    };

    window.fetch = wrappedFetch;
    const onError = (event: ErrorEvent) => {
      recordClientDiagnostic({
        type: "runtime_error",
        message: event.message || "Unbekannter JavaScript-Fehler",
        path: window.location.pathname,
        errorName: event.error instanceof Error ? event.error.name : "Error",
        stack: event.error instanceof Error ? event.error.stack : undefined,
      });
    };
    const onUnhandledRejection = (event: PromiseRejectionEvent) => {
      const reason = event.reason;
      recordClientDiagnostic({
        type: "unhandled_rejection",
        message: reason instanceof Error ? reason.message : typeof reason === "string" ? reason : "Unbehandelte Promise-Rejection",
        path: window.location.pathname,
        errorName: reason instanceof Error ? reason.name : "UnhandledRejection",
        stack: reason instanceof Error ? reason.stack : undefined,
      });
    };

    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onUnhandledRejection);
    return () => {
      if (window.fetch === wrappedFetch) window.fetch = originalFetch;
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onUnhandledRejection);
    };
  }, []);

  return null;
}
