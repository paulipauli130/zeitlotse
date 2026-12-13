"use client";

import { useState } from "react";
import Link from "next/link";
import type { AdminSettings } from "@/server/admin-settings";

export function AdminClient({ initialSettings }: { initialSettings: AdminSettings }) {
  const [settings, setSettings] = useState(initialSettings);
  const [smtpPassword, setSmtpPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [restartRequired, setRestartRequired] = useState(false);

  function update<K extends keyof AdminSettings>(key: K, value: AdminSettings[K]) {
    setSettings((current) => ({ ...current, [key]: value }));
  }

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/v1/admin/config", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...settings, smtpPassword }),
      });
      const result = await response.json() as { error?: string; message?: string; restartRequired?: boolean };
      if (!response.ok) throw new Error(result.error || "Einstellungen konnten nicht gespeichert werden.");
      setRestartRequired(Boolean(result.restartRequired));
      setSettings((current) => ({ ...current, smtpPasswordConfigured: current.smtpPasswordConfigured || Boolean(smtpPassword) }));
      setSmtpPassword("");
      setMessage(result.message || "Einstellungen gespeichert.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Speichern fehlgeschlagen.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="zeit-app mx-auto min-h-screen max-w-4xl px-4 py-8 sm:px-8">
      <Link href="/" className="text-sm font-semibold text-[var(--brand)] underline">← Zurück zum Dashboard</Link>
      <p className="mt-8 text-sm font-semibold text-[var(--brand)]">ZEITLOTSE · BETREIBERKONSOLE</p>
      <h1 className="mt-2 text-3xl font-bold">Administration</h1>
      <p className="mt-2 max-w-2xl text-sm text-[var(--muted)]">Hier konfigurierst du die Installation. Zugangsdaten werden serverseitig gespeichert und niemals erneut im Klartext angezeigt.</p>

      <form onSubmit={save} className="mt-8 space-y-6">
        <section className="rounded-2xl border border-[var(--line)] p-5">
          <h2 className="text-lg font-bold">E-Mail und SMTP</h2>
          <p className="mt-1 text-sm text-[var(--muted)]">SMTP wird für die E-Mail-Verifizierung, Passwort-Resets und E-Mail-MFA verwendet.</p>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <label className="text-sm">SMTP-Host<input value={settings.smtpHost} onChange={(e) => update("smtpHost", e.target.value)} className="mt-1 w-full rounded-xl border border-[var(--line)] px-3 py-2"/></label>
            <label className="text-sm">SMTP-Port<input type="number" min={1} max={65535} value={settings.smtpPort} onChange={(e) => update("smtpPort", Number(e.target.value))} className="mt-1 w-full rounded-xl border border-[var(--line)] px-3 py-2"/></label>
            <label className="text-sm">SMTP-Benutzername<input value={settings.smtpUser} onChange={(e) => update("smtpUser", e.target.value)} className="mt-1 w-full rounded-xl border border-[var(--line)] px-3 py-2"/></label>
            <label className="text-sm">SMTP-Absender<input value={settings.smtpFrom} onChange={(e) => update("smtpFrom", e.target.value)} className="mt-1 w-full rounded-xl border border-[var(--line)] px-3 py-2"/></label>
            <label className="text-sm sm:col-span-2">SMTP-Passwort
              <input type="password" autoComplete="new-password" value={smtpPassword} onChange={(e) => setSmtpPassword(e.target.value)} placeholder={settings.smtpPasswordConfigured ? "Passwort ist gespeichert – leer lassen, um es beizubehalten" : "SMTP-Passwort eingeben"} className="mt-1 w-full rounded-xl border border-[var(--line)] px-3 py-2"/>
              <span className="mt-1 block text-xs text-[var(--muted)]">{settings.smtpPasswordConfigured ? "Ein Passwort ist hinterlegt. Es wird aus Sicherheitsgründen nicht angezeigt." : "Noch kein Passwort gespeichert."}</span>
            </label>
            <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" checked={settings.smtpSecure} onChange={(e) => update("smtpSecure", e.target.checked)}/>Direktes TLS verwenden (üblich bei Port 465; bei STARTTLS/587 deaktiviert lassen)</label>
          </div>
        </section>

        <section className="rounded-2xl border border-[var(--line)] p-5">
          <h2 className="text-lg font-bold">Anwendung und Passkeys</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <label className="text-sm sm:col-span-2">Authentifizierungs-URL<input type="url" required value={settings.betterAuthUrl} onChange={(e) => update("betterAuthUrl", e.target.value)} className="mt-1 w-full rounded-xl border border-[var(--line)] px-3 py-2"/></label>
            <label className="text-sm">WebAuthn RP-ID<input required value={settings.webauthnRpId} onChange={(e) => update("webauthnRpId", e.target.value)} className="mt-1 w-full rounded-xl border border-[var(--line)] px-3 py-2"/></label>
            <label className="text-sm">Standard-Zeitzone<input required value={settings.defaultTimezone} onChange={(e) => update("defaultTimezone", e.target.value)} placeholder="Europe/Berlin" className="mt-1 w-full rounded-xl border border-[var(--line)] px-3 py-2"/></label>
            <label className="text-sm sm:col-span-2">Zusätzliche vertrauenswürdige Origins (kommagetrennt)<textarea value={settings.trustedOrigins} onChange={(e) => update("trustedOrigins", e.target.value)} rows={2} placeholder="https://app.example.com" className="mt-1 w-full rounded-xl border border-[var(--line)] px-3 py-2"/></label>
          </div>
        </section>

        <section className="rounded-2xl border border-[var(--line)] p-5">
          <h2 className="text-lg font-bold">Registrierung</h2>
          <label className="mt-3 flex items-start gap-3 text-sm">
            <input type="checkbox" checked={settings.allowRegistration} onChange={(e) => update("allowRegistration", e.target.checked)} className="mt-1"/>
            <span><strong>Neue Benutzerkonten zulassen</strong><span className="mt-1 block text-[var(--muted)]">Ist diese Option deaktiviert, können keine weiteren Benutzer registriert werden. Der Administrator kann sich weiterhin anmelden.</span></span>
          </label>
        </section>

        <button disabled={busy} className="rounded-xl bg-[var(--brand)] px-5 py-3 font-semibold text-white disabled:opacity-50">{busy ? "Speichere …" : "Konfiguration speichern"}</button>
      </form>

      {message && <p role="status" className="mt-5 rounded-xl border border-[var(--line)] p-4 text-sm">{message}</p>}
      {restartRequired && <section className="mt-4 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
        <strong>App-Neustart erforderlich</strong>
        <p className="mt-1">SMTP, Authentifizierungs-URL, Passkey-RP-ID und Trusted Origins werden nach einem Neustart des App-Containers aktiv. Führe im Projektverzeichnis auf dem Server aus:</p>
        <pre className="mt-2 overflow-x-auto rounded-lg bg-white p-3">docker compose up -d --force-recreate app</pre>
      </section>}
    </main>
  );
}
