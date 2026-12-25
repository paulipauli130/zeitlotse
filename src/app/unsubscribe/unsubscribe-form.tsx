"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Hint, primaryButton, secondaryButton, Section } from "@/app/settings/ui";
import { ErrorBox } from "@/components/assistant";
import { apiFetch, errorText } from "@/lib/api-client";

export function UnsubscribeForm() {
  // Null until the browser has read the part after "#", which the server never sees.
  const [token, setToken] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState("");
  const [error, setError] = useState("");

  useEffect(() => { void Promise.resolve().then(() => setToken(window.location.hash.slice(1))); }, []);

  async function unsubscribe(all: boolean) {
    setBusy(true);
    setError("");
    try {
      const { name } = await apiFetch<{ name: string | null }>("/api/v1/notifications/unsubscribe", { method: "POST", body: { token, all } });
      setDone(name ? "Du bekommst keine Nachrichten mehr zu „" + name + "“." : "Alle Benachrichtigungen sind ausgeschaltet.");
    } catch (reason) { setError(errorText(reason)); } finally { setBusy(false); }
  }

  return (
    <main className="zeit-app zeit-settings-page mx-auto min-h-screen max-w-xl px-4 py-8 sm:px-8">
      <p className="text-sm font-semibold text-[var(--brand)]">ZEITLOTSE</p>
      <h1 className="mt-2 text-3xl font-bold">E-Mails abbestellen</h1>
      <Section title="Benachrichtigungen">
        {done ? <p role="status" className="mt-3 rounded-xl p-3 text-sm">{done}</p> : token === "" ? <ErrorBox>Dieser Abmeldelink ist unvollständig. Öffne ihn noch einmal aus der E-Mail.</ErrorBox> : (
          <>
            <Hint>Du kannst nur diese Art von Nachricht abbestellen oder alle Benachrichtigungen. Das gilt auch für Push-Nachrichten. E-Mails zu Anmeldung und Passwort bekommst du weiterhin.</Hint>
            {error && <ErrorBox>{error}</ErrorBox>}
            <div className="mt-4 flex flex-wrap gap-2">
              <button type="button" disabled={busy || !token} onClick={() => void unsubscribe(false)} className={primaryButton}>Diese E-Mails abbestellen</button>
              <button type="button" disabled={busy || !token} onClick={() => void unsubscribe(true)} className={secondaryButton}>Alle abbestellen</button>
            </div>
          </>
        )}
        <p className="mt-4 text-sm"><Link href="/settings/notifications" className="text-[var(--brand)] underline">Zu den Einstellungen</Link></p>
      </Section>
    </main>
  );
}
