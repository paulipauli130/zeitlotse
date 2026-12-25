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

export function saveFile(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  // Some browsers start the download only after the click handler has finished.
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Downloads a file from the own API; a failure throws the server's message instead of saving it as a file. */
export async function downloadFile(path: string, fallbackName: string) {
  const response = await fetch(path, { cache: "no-store" }).catch(() => { throw new Error("Keine Verbindung zum Server."); });
  if (response.status === 401) throw new Error("Deine Anmeldung ist abgelaufen. Bitte melde dich erneut an.");
  if (!response.ok) {
    const data = await response.json().catch(() => null) as { error?: string; requestId?: string } | null;
    throw new Error((data?.error || "Die Datei konnte nicht erstellt werden.") + (data?.requestId ? " Fehler-ID: " + data.requestId : ""));
  }
  saveFile(await response.blob(), /filename="([^"]+)"/.exec(response.headers.get("Content-Disposition") ?? "")?.[1] ?? fallbackName);
}
