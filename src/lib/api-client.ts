/** Calls the own API and throws the server's German message, so callers never work with an error body. */
export async function apiFetch<T>(path: string, options: { method?: "GET" | "POST" | "PATCH" | "DELETE"; body?: unknown } = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      method: options.method ?? "GET",
      cache: "no-store",
      ...(options.body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(options.body) }),
    });
  } catch {
    throw new Error("Keine Verbindung zum Server.");
  }
  const data = await response.json().catch(() => null) as (T & { error?: string; requestId?: string }) | null;
  if (response.status === 401) throw new Error("Deine Anmeldung ist abgelaufen. Bitte melde dich erneut an.");
  if (!response.ok || data === null) {
    throw new Error((data?.error || "Der Server hat unerwartet geantwortet (HTTP " + response.status + ").") + (data?.requestId ? " Fehler-ID: " + data.requestId : ""));
  }
  return data;
}

export const errorText = (error: unknown, fallback = "Unbekannter Fehler.") => error instanceof Error ? error.message : fallback;
