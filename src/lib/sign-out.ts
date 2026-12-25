import { authClient } from "@/lib/auth-client";
import { clearClientDiagnostics } from "@/lib/diagnostics";

/** Ends the session and removes locally stored error reports, which may describe this account's usage. */
export async function signOutAndClear(): Promise<void> {
  const result = await authClient.signOut();
  if (result.error) throw new Error("Abmeldung fehlgeschlagen. Bitte Verbindung prüfen und erneut versuchen.");
  clearClientDiagnostics();
}
