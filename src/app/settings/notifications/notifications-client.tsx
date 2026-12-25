"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ErrorBox } from "@/components/assistant";
import { apiFetch, errorText } from "@/lib/api-client";
import { currentPushSubscription, pushSupported, subscribeToPush } from "@/lib/push";
import { formatHours, parseHours, parseSignedHours, type TimeFormat } from "@/lib/format";
import type { NotificationSettings } from "@/server/notifications";
import { editLink, Field, Hint, primaryButton, secondaryButton, Section } from "../ui";

type Answer = { settings: NotificationSettings; timeFormat: TimeFormat; mailConfigured: boolean; pushKey: string | null; pushEndpoints: string[] };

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

function PushSection({ pushKey, pushEndpoints }: Answer) {
  const [endpoints, setEndpoints] = useState(pushEndpoints);
  // Undefined until the browser has answered.
  const [endpoint, setEndpoint] = useState<string | null>();
  const [supported, setSupported] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    void currentPushSubscription().catch(() => null).then((subscription) => { setSupported(pushSupported()); setEndpoint(subscription?.endpoint ?? null); });
  }, []);
  const active = Boolean(endpoint && endpoints.includes(endpoint));
  const others = endpoints.filter((item) => item !== endpoint).length;

  async function run(task: () => Promise<string>) {
    setBusy(true);
    setMessage("");
    setError("");
    try { setMessage(await task()); } catch (reason) { setError(errorText(reason)); } finally { setBusy(false); }
  }
  const enable = () => run(async () => {
    const subscription = await subscribeToPush(pushKey!);
    await apiFetch("/api/v1/notifications/push", { method: "POST", body: subscription });
    setEndpoint(subscription.endpoint);
    setEndpoints([...endpoints.filter((item) => item !== subscription.endpoint), subscription.endpoint]);
    return "Push-Nachrichten sind auf diesem Gerät eingeschaltet.";
  });
  const disable = () => run(async () => {
    await apiFetch("/api/v1/notifications/push", { method: "DELETE", body: { endpoint } });
    await (await currentPushSubscription())?.unsubscribe();
    setEndpoints(endpoints.filter((item) => item !== endpoint));
    setEndpoint(null);
    return "Push-Nachrichten sind auf diesem Gerät ausgeschaltet.";
  });
  const disableAll = () => run(async () => {
    await apiFetch("/api/v1/notifications/push", { method: "DELETE", body: {} });
    setEndpoints([]);
    return "Push-Nachrichten sind auf allen Geräten ausgeschaltet.";
  });
  const test = () => run(async () => {
    await apiFetch("/api/v1/notifications/push/test", { method: "POST", body: { endpoint } });
    return "Testnachricht gesendet. Sie sollte gleich erscheinen.";
  });

  return (
    <Section title="Push-Nachrichten">
      <Hint>{active ? "Auf diesem Gerät eingeschaltet." : "Erscheinen direkt auf dem Bildschirm, auch wenn Zeitlotse geschlossen ist."} Sie enthalten keine Zeiten, Tage oder Salden.</Hint>
      {!supported ? <Hint>Dieser Browser unterstützt das nicht. Auf dem iPhone geht es ab iOS 16.4, wenn du Zeitlotse über „Teilen“ zum Home-Bildschirm hinzufügst und dort öffnest.</Hint>
        : !pushKey ? <Hint>Push-Nachrichten sind auf diesem Server gerade nicht verfügbar.</Hint>
        : endpoint !== undefined && <div className="mt-4 flex flex-wrap gap-2">
          {active ? <>
            <button type="button" disabled={busy} onClick={() => void test()} className={secondaryButton}>Testnachricht senden</button>
            <button type="button" disabled={busy} onClick={() => void disable()} className={secondaryButton}>Ausschalten</button>
          </> : <button type="button" disabled={busy} onClick={() => void enable()} className={primaryButton}>{busy ? "Einen Moment …" : "Auf diesem Gerät einschalten"}</button>}
        </div>}
      {others > 0 && <p className="mt-3 text-sm text-[var(--muted)]">{others === 1 ? "Ein weiteres Gerät bekommt" : others + " weitere Geräte bekommen"} Push-Nachrichten. <button type="button" disabled={busy} onClick={() => void disableAll()} className={editLink}>Überall ausschalten</button></p>}
      {error && <ErrorBox>{error}</ErrorBox>}
      {message && <p role="status" className="mt-4 rounded-xl p-3 text-sm">{message}</p>}
    </Section>
  );
}

function NotificationsForm({ settings, timeFormat, email, mailConfigured }: Answer & { email: string }) {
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
      <Switch title="Feierabend" description="Sobald du beim Arbeiten deine Sollzeit für heute erreicht hast." checked={value.targetReached} onChange={(targetReached) => change({ targetReached })} />
      <Switch title="Tagesabschluss" description="Bestätigung, sobald der heutige oder gestrige Arbeitstag abgeschlossen wurde." checked={value.dayClosed} onChange={(dayClosed) => change({ dayClosed })} />
      <Switch title="Auch per E-Mail" description={"An " + email + ". Jede E-Mail hat einen Link zum Abbestellen."} checked={value.email} onChange={(checked) => change({ email: checked })}>
        {!mailConfigured && <p className="mt-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">Auf diesem Server ist der E-Mail-Versand noch nicht eingerichtet. E-Mails kommen erst danach.</p>}
      </Switch>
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
    <main className="zeit-settings-page mx-auto max-w-2xl">
      <Link href="/settings" className="text-sm font-semibold text-[var(--brand)] underline">← Einstellungen</Link>
      <h1 className="mt-8 text-3xl font-bold">Benachrichtigungen</h1>
      {answer && <PushSection {...answer} />}
      <Section title="Worüber du informiert wirst">
        <Hint>Gilt für Push-Nachrichten und E-Mails.</Hint>
        {error && <ErrorBox>{error}</ErrorBox>}
        {answer ? <NotificationsForm {...answer} email={email} /> : !error && <Hint>Wird geladen …</Hint>}
      </Section>
    </main>
  );
}
