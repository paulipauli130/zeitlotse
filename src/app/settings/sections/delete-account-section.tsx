import { useState } from "react";
import { apiFetch } from "@/lib/api-client";
import { clearDeletedAccount } from "@/lib/sign-out";
import type { SectionProps } from "../types";
import { Field, Hint, Section } from "../ui";

export function DeleteAccountSection({ busy, run }: SectionProps) {
  const [password, setPassword] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  return (
    <Section title="Konto löschen" id="delete-account">
      <Hint>Löscht dein Konto mit allen Zeiten, Kalendereinträgen, Notizen und Einstellungen sofort und endgültig. Lade vorher deinen Datenexport und die Nachweise herunter, die du noch brauchst.</Hint>
      <form onSubmit={(event) => {
        event.preventDefault();
        if (!window.confirm("Konto jetzt endgültig löschen? Das lässt sich nicht rückgängig machen.")) return;
        void run(async () => {
          const { id } = await apiFetch<{ id: string }>("/api/v1/profile");
          await apiFetch("/api/v1/account", { method: "DELETE", body: { currentPassword: password } });
          await clearDeletedAccount(id);
          window.location.replace("/login");
        });
      }}>
        <div className="mt-4 grid sm:max-w-sm"><Field label="Dein aktuelles Passwort zum Löschen" type="password" required autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} /></div>
        <label className="mt-3 flex items-start gap-3 text-sm"><input type="checkbox" required checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} className="mt-1" /><span>Ich möchte mein Konto und alle meine Daten endgültig löschen.</span></label>
        <button disabled={busy || !password || !confirmed} className="mt-4 rounded-xl border border-red-300 px-4 py-3 text-sm font-semibold text-red-700 disabled:opacity-50">Konto endgültig löschen</button>
      </form>
      <p className="mt-3 text-xs text-[var(--muted)]">In verschlüsselten Backups des Betreibers bleiben die Daten enthalten, bis diese gelöscht werden.</p>
    </Section>
  );
}
