"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ErrorBox } from "@/components/assistant";
import { apiFetch, errorText } from "@/lib/api-client";
import { formatHours, parseHours, parseSignedHours, type TimeFormat } from "@/lib/format";
import type { NotificationSettings } from "@/server/notifications";
import { Field, Hint, primaryButton, Section } from "../ui";

type Answer = { settings: NotificationSettings; timeFormat: TimeFormat; mailConfigured: boolean };

const LIMIT = 60_000;

function Switch({ title, description, checked, onChange, children }: { title: string; description: string; checked: boolean; onChange: (checked: boolean) => void; children?: React.ReactNode }) {
  return (
    <div className="border-t border-[var(--line)] py-4 first:border-t-0">
      <label className="flex min-h-11 cursor-pointer items-start justify-between gap-4">
        <span><strong className="block text-sm">{title}</strong><span className="mt-1 block font-normal">{description}</span></span>
        <input type="checkbox" role="switch" aria-label={title} checked={checked} onChange={(event) => onChange(event.target.checked)} className="zeit-switch" />
      </label>
      {checked && children}
    </div>
  );
}

function NotificationsForm({ settings, timeFormat }: Answer) {
  const show = (minutes: number | null) => minutes === null ? "" : formatHours(minutes, timeFormat);
  const [value, setValue] = useState(settings);
  const [openInterval, setOpenInterval] = useState(show(settings.openIntervalMinutes));
  const [above, setAbove] = useState(show(settings.balanceAboveMinutes));
  const [below, setBelow] = useState(show(settings.balanceBelowMinutes));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const change = (next: Partial<NotificationSettings>) => setValue({ ...value, ...next });

  function read(): NotificationSettings {
    const next = { ...value };
    // Fields of a switched-off event are hidden, so their stored values stay as they are.
    if (value.openInterval) {
      const minutes = parseHours(openInterval, 2880);
      if (minutes === null || minutes < 60) throw new Error("Bitte gib für die laufende Arbeitszeit 1 bis 48 Stunden an, zum Beispiel 10 oder 9:30.");
      next.openIntervalMinutes = minutes;
    }
    if (value.balance) {
      const limit = (text: string) => {
        if (!text.trim()) return null;
        const minutes = parseSignedHours(text, LIMIT);
        if (minutes === null) throw new Error("Bitte gib die Grenzwerte in Stunden an, zum Beispiel 20 oder -10.");
        return minutes;
      };
      next.balanceAboveMinutes = limit(above);
      next.balanceBelowMinutes = limit(below);
      if (next.balanceAboveMinutes === null && next.balanceBelowMinutes === null) throw new Error("Bitte gib für das Gleitzeitkonto mindestens einen Grenzwert an.");
      if (next.balanceAboveMinutes !== null && next.balanceBelowMinutes !== null && next.balanceBelowMinutes >= next.balanceAboveMinutes) throw new Error("Der untere Grenzwert muss kleiner sein als der obere.");
    }
    return next;
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    setError("");
    try {
      await apiFetch("/api/v1/notifications", { method: "PATCH", body: read() });
      setMessage("Benachrichtigungen gespeichert.");
    } catch (reason) { setError(errorText(reason)); } finally { setBusy(false); }
  }

  return (
    <form onSubmit={(event) => void save(event)} onChange={() => { setError(""); setMessage(""); }} noValidate className="mt-2">
      <Switch title="Fehlende Erfassung" description="Am Morgen, wenn für einen vergangenen Arbeitstag weder Arbeitszeit noch Abwesenheit eingetragen ist." checked={value.missingDay} onChange={(missingDay) => change({ missingDay })} />
      <Switch title="Laufende Arbeitszeit" description="Wenn du sehr lange eingestempelt bist und das Ausstempeln vergessen haben könntest." checked={value.openInterval} onChange={(checked) => change({ openInterval: checked })}>
        <div className="mt-3 grid sm:max-w-xs"><Field label="Erinnern nach (Stunden, Pausen zählen mit)" value={openInterval} onChange={(event) => setOpenInterval(event.target.value)} /></div>
      </Switch>
      <Switch title="Gleitzeitkonto" description="Einmal, wenn dein Saldo einen Grenzwert überschreitet oder unterschreitet." checked={value.balance} onChange={(balance) => change({ balance })}>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <Field label="Über (Stunden, leer für aus)" value={above} onChange={(event) => setAbove(event.target.value)} />
          <Field label="Unter (Stunden, leer für aus)" value={below} onChange={(event) => setBelow(event.target.value)} />
        </div>
      </Switch>
      <Switch title="Tagesabschluss" description="Bestätigung, sobald der heutige oder gestrige Arbeitstag abgeschlossen wurde." checked={value.dayClosed} onChange={(dayClosed) => change({ dayClosed })} />
      {error && <ErrorBox>{error}</ErrorBox>}
      {message && <p role="status" className="mt-4 rounded-xl p-3 text-sm">{message}</p>}
      <button disabled={busy} className={"mt-4 w-full sm:w-auto " + primaryButton}>{busy ? "Wird gespeichert …" : "Speichern"}</button>
    </form>
  );
}

export function NotificationsClient({ email }: { email: string }) {
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [error, setError] = useState("");
  useEffect(() => { void apiFetch<Answer>("/api/v1/notifications").then(setAnswer).catch((reason: unknown) => setError(errorText(reason))); }, []);

  return (
    <main className="zeit-app zeit-settings-page mx-auto min-h-screen max-w-2xl px-4 py-8 sm:px-8">
      <Link href="/settings" className="text-sm font-semibold text-[var(--brand)] underline">← Einstellungen</Link>
      <h1 className="mt-8 text-3xl font-bold">Benachrichtigungen</h1>
      <Section title="E-Mails von Zeitlotse">
        <Hint>Gehen an {email}. Sie enthalten keine Zeiten, Tage oder Salden, und jede hat einen Link zum Abbestellen.</Hint>
        {answer && !answer.mailConfigured && <p className="mt-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">Auf diesem Server ist der E-Mail-Versand noch nicht eingerichtet. Du kannst schon auswählen, E-Mails kommen erst danach.</p>}
        {error && <ErrorBox>{error}</ErrorBox>}
        {answer ? <NotificationsForm {...answer} /> : !error && <Hint>Wird geladen …</Hint>}
      </Section>
    </main>
  );
}
