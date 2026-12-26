"use client";

import { useState } from "react";
import Link from "next/link";
import { federalStates } from "@/app/calendar/holiday-import";
import { Field, inputClass, secondaryButton, Select } from "@/app/settings/ui";
import { apiFetch, errorText } from "@/lib/api-client";
import { formatPlainHours, parseHours, type TimeFormat } from "@/lib/format";
import { missingPrivacyDetails, privacyFields } from "@/lib/privacy-details";
import type { AdminSettings } from "@/server/admin-settings";
import { ModeSection } from "./mode-section";
import { UpdateSection } from "./update-section";
import { UserSection } from "./user-section";

export function AdminClient({ initialSettings }: { initialSettings: AdminSettings }) {
  const [settings, setSettings] = useState(initialSettings);
  const [smtpPassword, setSmtpPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [week, setWeek] = useState(() => formatPlainHours(initialSettings.defaultWeekMinutes));

  const employer = settings.operationMode === "employer";
  const missing = missingPrivacyDetails(settings.privacy);

  function update<K extends keyof AdminSettings>(key: K, value: AdminSettings[K]) {
    setSettings((current) => ({ ...current, [key]: value }));
  }

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      const defaultWeekMinutes = parseHours(week, 5 * 1440);
      if (!defaultWeekMinutes || defaultWeekMinutes < 60) throw new Error("Bitte gib die Wochenstunden zum Beispiel als 39 oder 38,5 ein.");
      const response = await fetch("/api/v1/admin/config", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          smtpHost: settings.smtpHost,
          smtpPort: settings.smtpPort,
          smtpSecure: settings.smtpSecure,
          smtpUser: settings.smtpUser,
          smtpFrom: settings.smtpFrom,
          allowRegistration: settings.allowRegistration,
          defaultTimezone: settings.defaultTimezone,
          defaultEmployer: settings.defaultEmployer,
          defaultFederalState: settings.defaultFederalState,
          defaultWeekMinutes,
          defaultTimeFormat: settings.defaultTimeFormat,
          privacy: settings.privacy,
          ...(smtpPassword ? { smtpPassword } : {}),
          currentPassword,
        }),
      });
      const result = await response.json() as { error?: string; message?: string };
      if (!response.ok) throw new Error(result.error || "Einstellungen konnten nicht gespeichert werden.");
      setSettings((current) => ({ ...current, smtpPasswordConfigured: current.smtpPasswordConfigured || Boolean(smtpPassword) }));
      setSmtpPassword("");
      setCurrentPassword("");
      setMessage(result.message || "Einstellungen gespeichert.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Speichern fehlgeschlagen.");
    } finally {
      setBusy(false);
    }
  }

  async function testMail() {
    setBusy(true);
    setMessage("");
    try {
      const { email } = await apiFetch<{ email: string }>("/api/v1/admin/test-mail", { method: "POST", body: { currentPassword } });
      setMessage("Testmail an " + email + " verschickt. Schau auch im Spam-Ordner nach.");
    } catch (error) {
      setMessage(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="zeit-settings-page mx-auto max-w-4xl">
      <h1 className="mt-2 text-3xl font-bold">Administration</h1>
      <p className="mt-2 max-w-2xl text-sm text-[var(--muted)]">Hier konfigurierst du die Installation. Zugangsdaten werden serverseitig gespeichert und niemals erneut im Klartext angezeigt.</p>
      <p className="mt-2 text-sm"><Link href="/admin/setup" className="text-[var(--brand)] underline">Einrichtungsassistent für die Installation öffnen</Link></p>

      <ModeSection mode={settings.operationMode} />
      <UpdateSection />
      <UserSection employer={employer} />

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
          <label className="mt-4 block text-sm sm:max-w-sm">Standard-Zeitzone für neue Konten<input required value={settings.defaultTimezone} onChange={(e) => update("defaultTimezone", e.target.value)} placeholder="Europe/Berlin" className="mt-1 w-full rounded-xl border border-[var(--line)] px-3 py-2"/></label>
          <dl className="mt-5 grid gap-3 text-sm sm:grid-cols-2">
            <div className="sm:col-span-2"><dt className="text-[var(--muted)]">Authentifizierungs-URL</dt><dd className="break-all font-medium">{settings.betterAuthUrl}</dd></div>
            <div><dt className="text-[var(--muted)]">WebAuthn RP-ID</dt><dd className="break-all font-medium">{settings.webauthnRpId}</dd></div>
            <div><dt className="text-[var(--muted)]">Zusätzliche Origins</dt><dd className="break-all font-medium">{settings.trustedOrigins || "keine"}</dd></div>
          </dl>
          <p className="mt-3 text-xs text-[var(--muted)]">Diese drei Werte entscheiden, ob die Anmeldung funktioniert. Ändere sie auf dem Server in der <code>.env</code> (BETTER_AUTH_URL, WEBAUTHN_RP_ID, TRUSTED_ORIGINS) und führe danach <code>docker compose up -d</code> aus.</p>
        </section>

        <section className="rounded-2xl border border-[var(--line)] p-5">
          <h2 className="text-lg font-bold">Vorgaben für neue Konten</h2>
          <p className="mt-1 text-sm text-[var(--muted)]">Neue Konten starten mit diesen Werten. Bestehende Konten bleiben unverändert{employer ? "." : ", jede Person kann die Werte für sich ändern."}</p>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <Field label="Stunden pro Woche (Montag bis Freitag)" value={week} onChange={(e) => setWeek(e.target.value)} />
            <Select label="Bundesland für Feiertage" value={settings.defaultFederalState} onChange={(e) => update("defaultFederalState", e.target.value)} options={[["", "Keine Vorgabe"], ...federalStates]} />
            <Field label="Arbeitgeber (optional, steht im PDF)" maxLength={120} value={settings.defaultEmployer} onChange={(e) => update("defaultEmployer", e.target.value)} />
            <Select label="Dauern anzeigen als" value={settings.defaultTimeFormat} onChange={(e) => update("defaultTimeFormat", e.target.value as TimeFormat)} options={[["clock", "Stunden und Minuten (7:30)"], ["decimal", "Dezimalstunden (7,50)"]]} />
          </div>
        </section>

        <section className="rounded-2xl border border-[var(--line)] p-5">
          <h2 className="text-lg font-bold">Angaben für die Datenschutzseite</h2>
          <p className="mt-1 text-sm text-[var(--muted)]">Diese Angaben stehen öffentlich auf der Seite <Link href="/privacy" className="text-[var(--brand)] underline">Datenschutzhinweise</Link>, auch ohne Anmeldung. Ob sie für deinen Einsatz ausreichen, musst du rechtlich selbst prüfen.</p>
          {missing.length > 0 && <p className="mt-3 text-sm"><strong>Es fehlt noch:</strong> {missing.join(", ")}</p>}
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {privacyFields.map((field) => {
              const props = {
                maxLength: field.max, value: settings.privacy[field.key], className: inputClass,
                onChange: (event: { target: { value: string } }) => update("privacy", { ...settings.privacy, [field.key]: event.target.value }),
              };
              return (
                <label key={field.key} className={"text-sm" + ("lines" in field ? " sm:col-span-2" : "")}>{field.label}{"required" in field ? "" : " (optional)"}
                  {"lines" in field ? <textarea rows={3} {...props} /> : <input type={field.key === "email" ? "email" : "text"} {...props} />}
                  {"hint" in field && <span className="mt-1 block text-xs text-[var(--muted)]">{field.hint}</span>}
                </label>
              );
            })}
          </div>
        </section>

        <section className="rounded-2xl border border-[var(--line)] p-5">
          <h2 className="text-lg font-bold">Registrierung</h2>
          {employer ? <p className="mt-3 text-sm">Im Arbeitgebermodus ist die Registrierung geschlossen. Konten legst du unter <Link href="/employer" className="text-[var(--brand)] underline">Mitarbeitende</Link> an.</p> : <label className="mt-3 flex items-start gap-3 text-sm">
            <input type="checkbox" checked={settings.allowRegistration} onChange={(e) => update("allowRegistration", e.target.checked)} className="mt-1"/>
            <span><strong>Neue Benutzerkonten zulassen</strong><span className="mt-1 block text-[var(--muted)]">Ist diese Option deaktiviert, können keine weiteren Benutzer registriert werden. Bestehende Konten können sich weiterhin anmelden.</span></span>
          </label>}
        </section>

        <label className="block text-sm sm:max-w-sm">Dein aktuelles Passwort zur Bestätigung<input type="password" required autoComplete="current-password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} className="mt-1 w-full rounded-xl border border-[var(--line)] px-3 py-2"/></label>
        <button disabled={busy || !currentPassword} className="rounded-xl bg-[var(--action)] px-5 py-3 font-semibold text-white disabled:opacity-50">{busy ? "Speichere …" : "Konfiguration speichern"}</button>
        <button type="button" disabled={busy || !currentPassword} onClick={() => void testMail()} className={"ml-2 " + secondaryButton}>Testmail an mich senden</button>
        <p className="text-xs text-[var(--muted)]">Die Testmail nutzt die gespeicherten Zugangsdaten. Speichere Änderungen vorher.</p>
      </form>

      {message && <p role="status" className="mt-5 rounded-xl border border-[var(--line)] p-4 text-sm">{message}</p>}
    </main>
  );
}
