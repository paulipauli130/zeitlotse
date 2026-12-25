"use client";

import { useCallback, useEffect, useState } from "react";
import { authErrorText } from "@/lib/auth-request";
import { authClient } from "@/lib/auth-client";

type SessionInfo = { id: string; created_at: string; user_agent: string | null; current: boolean };
type Outcome = { error: { code?: string; message?: string } | null };

async function revoke(target: { id: string } | { allOthers: true }): Promise<Outcome> {
  const response = await fetch("/api/v1/sessions", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify(target) });
  if (response.ok) return { error: null };
  const body = await response.json().catch(() => ({})) as { error?: string };
  return { error: { message: body.error } };
}

function deviceLabel(userAgent?: string | null): string {
  if (!userAgent) return "Unbekanntes Gerät";
  const system = /iPhone|iPad/.test(userAgent) ? "iPhone/iPad" : /Android/.test(userAgent) ? "Android" : /Windows/.test(userAgent) ? "Windows" : /Mac OS/.test(userAgent) ? "macOS" : /Linux/.test(userAgent) ? "Linux" : "Unbekanntes System";
  const browser = /Edg\//.test(userAgent) ? "Edge" : /Firefox|FxiOS/.test(userAgent) ? "Firefox" : /Chrome|CriOS/.test(userAgent) ? "Chrome" : /Safari/.test(userAgent) ? "Safari" : "Browser";
  return browser + " auf " + system;
}

/** Signed-in devices and password change. */
export function AccountAccess({ timezone, onMessage }: { timezone: string; onMessage: (message: string) => void }) {
  const [sessions, setSessions] = useState<SessionInfo[]>([]);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [repeated, setRepeated] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const response = await fetch("/api/v1/sessions", { cache: "no-store" });
    if (response.ok) setSessions(await response.json() as SessionInfo[]);
  }, []);
  useEffect(() => { void Promise.resolve().then(load).catch(() => undefined); }, [load]);

  async function run(action: () => Promise<Outcome>, success: string, failure: string): Promise<boolean> {
    setBusy(true);
    onMessage("");
    try {
      const { error } = await action();
      onMessage(error ? authErrorText(error, failure) : success);
      if (!error) await load();
      return !error;
    } catch {
      onMessage("Keine Verbindung zum Server. " + failure);
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function changePassword(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (newPassword !== repeated) { onMessage("Die neuen Passwörter stimmen nicht überein."); return; }
    const changed = await run(
      () => authClient.changePassword({ currentPassword, newPassword, revokeOtherSessions: true }),
      "Passwort geändert. Alle anderen Geräte wurden abgemeldet.",
      "Passwort konnte nicht geändert werden.",
    );
    if (changed) { setCurrentPassword(""); setNewPassword(""); setRepeated(""); }
  }

  const input = "mt-1 w-full rounded-xl border border-[var(--line)] bg-white px-3 py-3";
  return <>
    <section className="mt-4 rounded-2xl border border-[var(--line)] bg-white p-5">
      <h2 className="text-lg font-bold">Angemeldete Geräte</h2>
      <p className="mt-2 text-sm text-[var(--muted)]">Kennst du ein Gerät nicht, melde es ab und ändere dein Passwort.</p>
      <ul className="mt-3 divide-y divide-[var(--line)]">{sessions.map((item) => <li key={item.id} className="flex items-center justify-between gap-3 py-3 text-sm">
        <span>{deviceLabel(item.user_agent)}<small className="block text-[var(--muted)]">Angemeldet seit {new Date(item.created_at).toLocaleString("de-DE", { timeZone: timezone })}</small></span>
        {item.current ? <span className="text-[var(--muted)]">Dieses Gerät</span> : <button disabled={busy} onClick={() => void run(() => revoke({ id: item.id }), "Gerät abgemeldet.", "Gerät konnte nicht abgemeldet werden.")} className="text-red-700 underline">Abmelden</button>}
      </li>)}</ul>
      {sessions.length > 1 && <button disabled={busy} onClick={() => void run(() => revoke({ allOthers: true }), "Alle anderen Geräte wurden abgemeldet.", "Geräte konnten nicht abgemeldet werden.")} className="mt-3 rounded-xl border border-[var(--line)] px-4 py-3 font-semibold disabled:opacity-50">Alle anderen Geräte abmelden</button>}
    </section>
    <form onSubmit={changePassword} className="mt-4 rounded-2xl border border-[var(--line)] bg-white p-5">
      <h2 className="text-lg font-bold">Passwort ändern</h2>
      <label className="mt-3 block text-sm font-medium">Bisheriges Passwort<input type="password" required autoComplete="current-password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} className={input}/></label>
      <label className="mt-3 block text-sm font-medium">Neues Passwort (mindestens 12 Zeichen)<input type="password" required minLength={12} maxLength={128} autoComplete="new-password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className={input}/></label>
      <label className="mt-3 block text-sm font-medium">Neues Passwort wiederholen<input type="password" required minLength={12} maxLength={128} autoComplete="new-password" value={repeated} onChange={(e) => setRepeated(e.target.value)} className={input}/></label>
      <button disabled={busy} className="mt-4 rounded-xl border border-[var(--line)] px-4 py-3 font-semibold disabled:opacity-50">Passwort ändern</button>
    </form>
  </>;
}
