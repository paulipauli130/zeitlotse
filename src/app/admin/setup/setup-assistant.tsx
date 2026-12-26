"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { federalStates } from "@/app/calendar/holiday-import";
import { Field, Hint, inputClass, primaryButton, secondaryButton, Select } from "@/app/settings/ui";
import { Choice, ErrorBox, Progress, Summary, type SummaryRow } from "@/components/assistant";
import { apiFetch, errorText } from "@/lib/api-client";
import { MODE_WORDS } from "@/domain/employer/access";
import { missingPrivacyDetails, privacyFields } from "@/lib/privacy-details";
import { formatPlainHours, parseHours, type TimeFormat } from "@/lib/format";
import type { AdminSettings } from "@/server/admin-settings";

const steps = ["Adresse und Zeitzone", "E-Mail-Versand", "Vorgaben für neue Konten", "Nutzung und Registrierung", "Prüfen"] as const;
const WEEK = 5 * 1440;

export function SetupAssistant({ settings, email, secured }: { settings: AdminSettings; email: string; secured: boolean }) {
  const router = useRouter();
  // 0 is the greeting, 1 to 5 are the steps, 6 is the result.
  const [step, setStep] = useState(0);
  const [timezone, setTimezone] = useState(settings.defaultTimezone);
  const [mail, setMail] = useState(true);
  const [smtp, setSmtp] = useState({ host: settings.smtpHost, port: String(settings.smtpPort), secure: settings.smtpSecure, user: settings.smtpUser, from: settings.smtpFrom.includes("example.invalid") ? "" : settings.smtpFrom });
  const [smtpPassword, setSmtpPassword] = useState("");
  const [passwordStored, setPasswordStored] = useState(settings.smtpPasswordConfigured);
  const [employer, setEmployer] = useState(settings.defaultEmployer);
  const [state, setState] = useState(settings.defaultFederalState);
  const [week, setWeek] = useState(formatPlainHours(settings.defaultWeekMinutes));
  const [timeFormat, setTimeFormat] = useState<TimeFormat>(settings.defaultTimeFormat);
  const [usage, setUsage] = useState(settings.operationMode);
  const [privacy, setPrivacy] = useState(settings.privacy);
  const [registration, setRegistration] = useState(settings.allowRegistration);
  const [currentPassword, setCurrentPassword] = useState("");
  const [origin, setOrigin] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [testResult, setTestResult] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  const shown = useRef(false);

  // Only the browser knows the address it used, so this must not take part in the server's rendering.
  useEffect(() => { void Promise.resolve().then(() => setOrigin(window.location.origin)); }, []);
  useEffect(() => {
    if (!shown.current) { shown.current = true; return; }
    window.scrollTo(0, 0);
    heading.current?.focus();
  }, [step]);

  const weekMinutes = parseHours(week, WEEK);
  const address = new URL(settings.betterAuthUrl);
  const local = ["localhost", "127.0.0.1"].includes(address.hostname);
  const managed = usage === "employer";
  const opens = registration && mail && !managed;
  const change = (value: Partial<typeof smtp>) => setSmtp({ ...smtp, ...value });

  function problem(): string {
    if (step === 1) { try { new Intl.DateTimeFormat("de-DE", { timeZone: timezone.trim() || "?" }); } catch { return "Diese Zeitzone gibt es nicht. Ein Beispiel ist Europe/Berlin."; } }
    if (step === 2 && mail) {
      if (!smtp.host.trim() || !smtp.user.trim()) return "Bitte gib Mailserver und Benutzername an oder wähle „Später“.";
      if (!/^\d+$/.test(smtp.port) || Number(smtp.port) < 1 || Number(smtp.port) > 65535) return "Bitte gib einen gültigen Port an, zum Beispiel 587.";
      if (!smtpPassword && !passwordStored) return "Bitte gib das Passwort für den Mailserver an.";
      if (!/^[^<>]*<?[^\s@<>]+@[^\s@<>]+>?$/.test(smtp.from.trim())) return "Bitte gib eine Absenderadresse an, zum Beispiel Zeitlotse <zeit@beispiel.de>.";
    }
    if (step === 3 && (!weekMinutes || weekMinutes < 60)) return "Bitte gib die Wochenstunden zum Beispiel als 39 oder 38,5 ein.";
    if (step === 4 && managed && !secured && settings.operationMode === "single") return "Der Arbeitgebermodus verlangt einen zweiten Faktor. Wähle hier zuerst die Einzelnutzung, richte ihn danach unter „Sicherheit“ ein und wechsle dann unter Administration → Nutzung.";
    if (step === 4 && managed && !mail) return "Für den Arbeitgebermodus ist der E-Mail-Versand nötig. Richte ihn in Schritt 2 ein.";
    if (step === 4 && managed && missingPrivacyDetails(privacy).length) return "Bitte ergänze: " + missingPrivacyDetails(privacy).join(", ") + ".";
    if (step === 5 && !currentPassword) return "Bitte bestätige mit deinem aktuellen Passwort.";
    return "";
  }

  async function run(task: () => Promise<void>) {
    setBusy(true);
    setError("");
    try { await task(); } catch (reason) { setError(errorText(reason)); } finally { setBusy(false); }
  }

  const skip = () => run(async () => { await apiFetch("/api/v1/admin/setup", { method: "POST", body: {} }); router.push("/"); });
  const save = () => run(async () => {
    await apiFetch("/api/v1/admin/config", { method: "PATCH", body: {
      // Without a decision about e-mail the stored values stay as they are.
      ...(mail
        ? { smtpHost: smtp.host.trim(), smtpPort: Number(smtp.port), smtpSecure: smtp.secure, smtpUser: smtp.user.trim(), smtpFrom: smtp.from.trim(), ...(smtpPassword ? { smtpPassword } : {}) }
        : { smtpHost: settings.smtpHost, smtpPort: settings.smtpPort, smtpSecure: settings.smtpSecure, smtpUser: settings.smtpUser, smtpFrom: settings.smtpFrom }),
      allowRegistration: opens, defaultTimezone: timezone.trim(),
      defaultEmployer: employer, defaultFederalState: state, defaultWeekMinutes: weekMinutes, defaultTimeFormat: timeFormat,
      ...(managed ? { privacy } : {}),
      completeSetup: true, currentPassword,
    } });
    // Choosing it here and confirming with the password is enough; a later change asks for a typed word as well.
    if (managed && settings.operationMode === "single") await apiFetch("/api/v1/admin/mode", { method: "POST", body: { mode: usage, confirmation: MODE_WORDS[usage], currentPassword } });
    if (mail) setPasswordStored(true);
    setTestResult("");
    setStep(6);
  });
  const test = () => run(async () => {
    setTestResult("");
    const sent = await apiFetch<{ email: string }>("/api/v1/admin/test-mail", { method: "POST", body: { currentPassword } });
    setTestResult("Testmail an " + sent.email + " verschickt. Schau auch im Spam-Ordner nach.");
  });

  function next(event: React.FormEvent) {
    event.preventDefault();
    const text = problem();
    setError(text);
    if (text) return;
    if (step === steps.length) void save();
    else setStep(step + 1);
  }
  const open = (target: number) => { setError(""); setStep(target); };

  const rows: SummaryRow[] = [
    { name: "Adresse und Zeitzone", text: settings.betterAuthUrl + " · " + timezone, step: 1 },
    { name: "E-Mail-Versand", text: mail ? smtp.host + ":" + smtp.port + " als " + smtp.from : "Später", step: 2 },
    { name: "Vorgaben für neue Konten", text: [week + " h pro Woche", federalStates.find(([code]) => code === state)?.[1] ?? "kein Bundesland", employer.trim() || "kein Arbeitgeber", timeFormat === "decimal" ? "Dezimalstunden" : "Stunden und Minuten"].join(" · "), step: 3 },
    { name: "Nutzung und Registrierung", text: managed ? "Arbeitgeber. Nur Administratoren legen Konten an" : opens ? "Neue Personen können sich selbst registrieren" : "Geschlossen", step: 4 },
  ];

  return (
    <main className="zeit-app zeit-settings-page mx-auto min-h-screen max-w-2xl px-4 py-8 sm:px-8">
      <p className="text-sm font-semibold text-[var(--brand)]">ZEITLOTSE · INSTALLATION</p>
      {step > 0 && step <= steps.length && <Progress step={step} count={steps.length} />}
      <section className="mt-4 rounded-2xl border border-[var(--line)] bg-white p-5">
        <h1 ref={heading} tabIndex={-1} className="text-2xl font-bold outline-none">{step === 0 ? "Zeitlotse für alle einrichten" : step === 6 ? "Installation eingerichtet" : steps[step - 1]}</h1>
        {step === 6 ? (
          <>
            <Hint>Die Einstellungen sind sofort aktiv. Du änderst sie jederzeit in der Administration.</Hint>
            {mail && (
              <div className="mt-4 rounded-xl border border-[var(--line)] p-4">
                <h2 className="font-bold">E-Mail-Versand testen</h2>
                <Hint>Zeitlotse schickt eine Nachricht an {email}.</Hint>
                {testResult && <p role="status" className="mt-3 rounded-xl p-3 text-sm">{testResult}</p>}
                {error && <ErrorBox>{error}</ErrorBox>}
                <div className="mt-3 flex flex-wrap gap-2">
                  <button type="button" disabled={busy} onClick={() => void test()} className={secondaryButton}>{busy ? "Wird verschickt …" : "Testmail senden"}</button>
                  {error && <button type="button" disabled={busy} onClick={() => open(2)} className={secondaryButton}>Angaben ändern</button>}
                </div>
              </div>
            )}
            <h2 className="mt-5 font-bold">Danach sinnvoll</h2>
            <ul className="mt-2 space-y-2 text-sm">
              {opens && <li>Neue Personen registrieren sich unter <strong className="select-all break-all">{settings.betterAuthUrl.replace(/\/$/, "")}/register</strong></li>}
              {managed && <li><Link href="/employer" className="text-[var(--brand)] underline">Konten für Mitarbeitende anlegen</Link> (dafür brauchst du zuerst einen zweiten Faktor)</li>}
              <li><Link href="/admin#updates" className="text-[var(--brand)] underline">Updates über die Weboberfläche</Link> (einmalig auf dem Server freischalten)</li>
              <li><Link href="/security" className="text-[var(--brand)] underline">Dein Administratorkonto mit einem zweiten Faktor schützen</Link></li>
            </ul>
            <button type="button" onClick={() => router.push("/")} className={"mt-5 " + primaryButton}>Weiter</button>
          </>
        ) : (
          <form onSubmit={next} onChange={() => setError("")} noValidate>
            {step === 0 && (
              <>
                <Hint>Als Administrator legst du hier einmal fest, was für die ganze Installation gilt: Zeitzone, E-Mail-Versand, Vorgaben für neue Konten und wer Zeitlotse nutzt.</Hint>
                <Hint>Danach richtest du deine eigene Arbeitszeit ein. Alles lässt sich später in der Administration ändern.</Hint>
              </>
            )}
            {step === 1 && (
              <>
                <Hint>Unter dieser Adresse melden sich alle an. Auch Passkeys und Links in E-Mails gehören zu ihr.</Hint>
                <p className="mt-3 break-all rounded-xl border border-[var(--line)] p-3 text-sm font-bold">{settings.betterAuthUrl}</p>
                {origin && origin !== address.origin
                  ? <ErrorBox>Du hast Zeitlotse gerade unter {origin} geöffnet. Passkeys und Links in E-Mails funktionieren nur unter der hinterlegten Adresse.</ErrorBox>
                  : address.protocol !== "https:" && !local ? <ErrorBox>Diese Adresse ist nicht verschlüsselt. Richte HTTPS ein, bevor andere Personen Zeitlotse nutzen.</ErrorBox>
                  : local && <p className="mt-3 text-sm text-[var(--muted)]">Das ist eine lokale Adresse. Andere Geräte erreichen Zeitlotse darüber nicht.</p>}
                <p className="mt-3 text-xs text-[var(--muted)]">Ändern lässt sie sich nur auf dem Server in der <code>.env</code> (BETTER_AUTH_URL, WEBAUTHN_RP_ID, TRUSTED_ORIGINS), danach <code>docker compose up -d</code>.</p>
                <div className="mt-4 grid"><Field label="Zeitzone für neue Konten" value={timezone} onChange={(event) => setTimezone(event.target.value)} placeholder="Europe/Berlin" /></div>
              </>
            )}
            {step === 2 && (
              <>
                <Hint>Für Registrierung, vergessene Passwörter und Anmeldecodes verschickt Zeitlotse E-Mails. Die Zugangsdaten bekommst du von deinem Mailanbieter.</Hint>
                <div className="mt-4 grid gap-2 sm:grid-cols-2">
                  <Choice name="mail" checked={mail} onChange={() => setMail(true)} title="Jetzt einrichten">Am Ende kannst du eine Testmail senden</Choice>
                  <Choice name="mail" checked={!mail} onChange={() => setMail(false)} title="Später">Ohne E-Mail ist keine Registrierung möglich</Choice>
                </div>
                {mail && (
                  <div className="mt-4 grid gap-3 sm:grid-cols-2">
                    <Field label="Mailserver (SMTP)" value={smtp.host} onChange={(event) => change({ host: event.target.value })} placeholder="smtp.beispiel.de" autoCapitalize="none" />
                    <Select label="Verschlüsselung" value={smtp.secure ? "tls" : "starttls"} onChange={(event) => { const secure = event.target.value === "tls"; change({ secure, port: ["465", "587"].includes(smtp.port) ? secure ? "465" : "587" : smtp.port }); }} options={[["starttls", "STARTTLS (meist Port 587)"], ["tls", "Direktes TLS (meist Port 465)"]]} />
                    <Field label="Port" inputMode="numeric" value={smtp.port} onChange={(event) => change({ port: event.target.value })} />
                    <Field label="Benutzername" value={smtp.user} onChange={(event) => change({ user: event.target.value })} autoCapitalize="none" autoComplete="off" />
                    <Field label="Passwort" type="password" autoComplete="new-password" value={smtpPassword} onChange={(event) => setSmtpPassword(event.target.value)} placeholder={passwordStored ? "Gespeichert, leer lassen zum Behalten" : ""} />
                    <Field label="Absender" value={smtp.from} onChange={(event) => change({ from: event.target.value })} placeholder="Zeitlotse <zeit@beispiel.de>" />
                  </div>
                )}
              </>
            )}
            {step === 3 && (
              <>
                <Hint>Neue Konten starten mit diesen Werten.</Hint>
                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  <Field label="Stunden pro Woche (Montag bis Freitag)" value={week} onChange={(event) => setWeek(event.target.value)} />
                  <Select label="Bundesland für Feiertage" value={state} onChange={(event) => setState(event.target.value)} options={[["", "Keine Vorgabe"], ...federalStates]} />
                  <Field label="Arbeitgeber (optional, steht im PDF)" maxLength={120} value={employer} onChange={(event) => setEmployer(event.target.value)} />
                  <Select label="Dauern anzeigen als" value={timeFormat} onChange={(event) => setTimeFormat(event.target.value as TimeFormat)} options={[["clock", "Stunden und Minuten (7:30)"], ["decimal", "Dezimalstunden (7,50)"]]} />
                </div>
              </>
            )}
            {step === 4 && (
              <>
                {settings.setupCompleted ? <Hint>Zeitlotse läuft als {managed ? "Arbeitgeber" : "Einzelnutzung"}. Das änderst du in der <Link href="/admin#mode" className="underline">Administration</Link>.</Hint> : <>
                  <Hint>Wer nutzt diese Installation?</Hint>
                  <div className="mt-4 grid gap-2">
                    <Choice name="usage" checked={!managed} onChange={() => setUsage("single")} title="Einzelnutzung">Jede Person verwaltet ihre Zeiten selbst. Niemand sonst sieht sie</Choice>
                    <Choice name="usage" checked={managed} disabled={!mail} onChange={() => setUsage("employer")} title="Arbeitgeber">Du legst Konten für Mitarbeitende an, siehst und verwaltest ihre Zeiten und Abwesenheiten</Choice>
                  </div>
                  {!mail && <Hint>Für den Arbeitgebermodus ist der E-Mail-Versand nötig.</Hint>}
                </>}
                {managed ? !settings.setupCompleted && <>
                  <Hint>Mitarbeitende stempeln selbst, alles andere legen Administratoren fest. Jeder Zugriff wird protokolliert und ist für die Person sichtbar. Ob du den Modus so einsetzen darfst, zum Beispiel wegen Mitbestimmung oder Datenschutz, musst du rechtlich prüfen lassen.</Hint>
                  <h2 className="mt-5 font-bold">Pflichtangaben für die Datenschutzseite</h2>
                  <Hint>Die Seite ist öffentlich. Weitere Angaben ergänzt du später in der Administration.</Hint>
                  <div className="mt-3 grid gap-3">
                    {privacyFields.filter((field) => "required" in field).map((field) => {
                      const input = { maxLength: field.max, value: privacy[field.key], className: inputClass, onChange: (event: { target: { value: string } }) => setPrivacy({ ...privacy, [field.key]: event.target.value }) };
                      return <label key={field.key} className="text-sm">{field.label}{"lines" in field ? <textarea rows={3} {...input} /> : <input type={field.key === "email" ? "email" : "text"} {...input} />}{"hint" in field && <span className="mt-1 block text-xs text-[var(--muted)]">{field.hint}</span>}</label>;
                    })}
                  </div>
                </> : <>
                <h2 className="mt-5 font-bold">Wer darf ein Konto anlegen?</h2>
                <div className="mt-4 grid gap-2">
                  <Choice name="registration" checked={!opens} onChange={() => setRegistration(false)} title="Niemand">Bestehende Konten melden sich weiter an</Choice>
                  <Choice name="registration" checked={opens} disabled={!mail} onChange={() => setRegistration(true)} title="Alle, die die Adresse kennen">Jede Person bestätigt ihre E-Mail-Adresse</Choice>
                </div>
                {mail ? <Hint>Tipp: Öffne die Registrierung nur, bis alle ein Konto haben, und schließe sie danach in der Administration.</Hint> : <Hint>Für die Registrierung ist der E-Mail-Versand nötig.</Hint>}
                </>}
              </>
            )}
            {step === 5 && (
              <>
                <Hint>Passt alles? Erst jetzt wird gespeichert.</Hint>
                <Summary rows={rows} onEdit={open} />
                <div className="mt-3 grid"><Field label="Dein aktuelles Passwort zur Bestätigung" type="password" autoComplete="current-password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} /></div>
              </>
            )}
            {error && <ErrorBox>{error}</ErrorBox>}
            <div className="mt-6 flex flex-wrap justify-between gap-2">
              {step === 0
                ? <button type="button" disabled={busy} onClick={() => void skip()} className={secondaryButton}>Später einrichten</button>
                : <button type="button" disabled={busy} onClick={() => open(step - 1)} className={secondaryButton}>Zurück</button>}
              <button disabled={busy} className={primaryButton}>{step === 0 ? "Los geht’s" : step < steps.length ? "Weiter" : busy ? "Wird gespeichert …" : "Speichern"}</button>
            </div>
          </form>
        )}
      </section>
      {step === 0 && <p className="mt-3 text-xs text-[var(--muted)]">Du findest den Assistenten auch später in der Administration.</p>}
    </main>
  );
}
