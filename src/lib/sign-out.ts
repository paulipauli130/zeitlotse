import { authClient } from "@/lib/auth-client";
import { currentPushSubscription } from "@/lib/push";
import { clearClientDiagnostics } from "@/lib/diagnostics";

/** Ends the session and removes what belongs to this account locally: error reports and push messages. */
export async function signOutAndClear(): Promise<void> {
  const result = await authClient.signOut();
  if (result.error) throw new Error("Abmeldung fehlgeschlagen. Bitte Verbindung prüfen und erneut versuchen.");
  clearClientDiagnostics();
  // The next person at this browser must not get messages for this account. The server notices it when sending.
  await currentPushSubscription().then((subscription) => subscription?.unsubscribe()).catch(() => undefined);
}
