"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useHours, useTimeFormat } from "@/components/time-format";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { applyPendingClockActions, discardClockAction, enqueueClockAction, listPendingClockActions, syncPendingClockActions, type PendingClockAction, readClockAnswer } from "@/lib/offline-queue";
import { useAccount } from "@/components/account";
import { DayNote } from "@/components/day-note";
import { LabourHints } from "@/components/labour-hints";
import type { DayForecast } from "@/domain/workday/forecast";
import type { LabourHint } from "@/domain/workday/labour-law";
import { addDays } from "@/domain/time/calendar";
import { primaryButton, secondaryButton } from "@/app/settings/ui";
import { Icon } from "@/components/icon";
import { readShortcut, shortcutAction, withShortcut, type Shortcut } from "@/lib/shortcut";

type Summary = {
  totals: { targetMinutes: number; actualMinutes: number; balanceMinutes: number };
  lifetimeBalanceMinutes: number;
  hints: LabourHint[];
};
type Snapshot = {
  open_work: { id: string; starts_at: string } | null;
  open_break: { id: string; starts_at: string } | null;
  timezone: string;
  balance_minutes: number;
  live_work_minutes: number;
  account_id: string;
  server_time: string;
  today: string;
  note: string | null;
  missing_minutes: number | null;
  forecast: DayForecast | null;
  recent_entries: Array<{ id: string; entry_type: string; starts_at: string; ends_at: string | null; note: string | null }> | null;
};

const actionLabels = { clock_in: "Kommen", clock_out: "Gehen", break_start: "Pause starten", break_end: "Pause beenden" };

function formatDay(value: string, timezone?: string) {
  return new Intl.DateTimeFormat("de-DE", { weekday: "short", day: "2-digit", month: "2-digit", timeZone: timezone || "Europe/Berlin" }).format(new Date(value));
}

function formatTime(value: string, timezone?: string) {
  return new Intl.DateTimeFormat("de-DE", { hour: "2-digit", minute: "2-digit", timeZone: timezone || "Europe/Berlin" }).format(new Date(value));
}

export function Dashboard({ userId, shortcut: opened }: { userId: string; shortcut: Shortcut | null }) {
  const { managedBy } = useAccount();
  const hours = useHours();
  const timeFormat = useTimeFormat();
  const router = useRouter();
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  /** The app shortcut this page was opened with, until it is confirmed or dismissed. */
  const [shortcut, setShortcut] = useState(opened);
  /** Minutes the clock of this device is ahead of the server. */
  const [clockOffset, setClockOffset] = useState(0);
  const [now, setNow] = useState(() => new Date());
  const [loading, setLoading] = useState(true);
  const [closing, setClosing] = useState(false);
  const [queue, setQueue] = useState<PendingClockAction[]>([]);

  const refresh = useCallback(async () => {
    // Offline, the last known state plus the local queue is all there is; that is not an error.
    if (!navigator.onLine) { setLoading(false); return; }
    try {
      const response = await fetch("/api/v1/clock", { cache: "no-store" });
      if (response.status === 401) { router.replace(withShortcut("/login", readShortcut(new URLSearchParams(window.location.search).get("stempeln")))); return; }
      if (!response.ok) throw new Error("Dein Überblick konnte nicht geladen werden.");
      const data = (await response.json()) as Snapshot;
      // Someone else signed in in another tab: this page would show and book for the wrong person.
      if (data.account_id !== userId) { window.location.reload(); return; }
      setClockOffset(Math.round((Date.now() - new Date(data.server_time).getTime()) / 60_000));
      setSnapshot(data);
      const today = new Intl.DateTimeFormat("en-CA", { timeZone: data.timezone || "Europe/Berlin" }).format(new Date());
      const from = today.slice(0, 7) + "-01";
      const overview = await fetch("/api/v1/summary?from=" + from + "&to=" + today, { cache: "no-store" });
      if (overview.ok) setSummary((await overview.json()) as Summary);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Verbindung fehlgeschlagen.");
    } finally {
      setLoading(false);
    }
  }, [router, userId]);

  const synchronize = useCallback(async () => {
    const result = await syncPendingClockActions(userId);
    setQueue(await listPendingClockActions(userId));
    if (result.synced > 0) setMessage(result.synced + " Offline-Buchung(en) synchronisiert.");
    if (result.error) setMessage(result.error);
    if (result.synced > 0) await refresh();
  }, [refresh, userId]);

  useEffect(() => {
    const retry = () => { if (navigator.onLine) void synchronize().catch(() => setMessage("Offline-Buchungen konnten nicht gelesen werden.")); };
    void Promise.resolve().then(async () => { await refresh(); setQueue(await listPendingClockActions(userId)); retry(); }).catch(() => undefined);
    const onServiceWorkerMessage = (event: MessageEvent<{ type?: string; synced?: number }>) => {
      if (event.data?.type !== "ZEITLOTSE_SYNC_COMPLETE") return;
      if (event.data.synced) setMessage(event.data.synced + " Offline-Buchung(en) im Hintergrund synchronisiert.");
      void listPendingClockActions(userId).then(setQueue).catch(() => undefined);
      void refresh();
    };
    const refreshInterval = window.setInterval(() => { void refresh(); retry(); }, 60_000);
    const clockInterval = window.setInterval(() => setNow(new Date()), 1_000);
    window.addEventListener("online", retry);
    navigator.serviceWorker?.addEventListener("message", onServiceWorkerMessage);
    return () => {
      window.clearInterval(refreshInterval);
      window.clearInterval(clockInterval);
      window.removeEventListener("online", retry);
      navigator.serviceWorker?.removeEventListener("message", onServiceWorkerMessage);
    };
  }, [refresh, synchronize, userId]);

  async function act(action: "clock_in" | "clock_out" | "break_start" | "break_end") {
    setBusy(true);
    setMessage("");
    const event = {
      action,
      idempotencyKey: crypto.randomUUID(),
      occurredAt: new Date(Math.floor(Date.now() / 60_000) * 60_000).toISOString(),
    };
    const keepLocally = async (text: string) => {
      await enqueueClockAction(event, userId);
      setQueue(await listPendingClockActions(userId));
      setMessage(text);
    };
    try {
      if (!navigator.onLine) {
        await keepLocally("Offline gespeichert. Die Buchung wird bei bestehender Verbindung synchronisiert.");
        return;
      }
      // Earlier actions have to arrive first, so this one joins the end of the queue.
      if (queue.some((item) => !item.rejection)) {
        await keepLocally("");
        await synchronize();
        return;
      }
      let response: Response;
      try {
        response = await fetch("/api/v1/clock", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
          // Online the server's clock counts, so a wrong clock on the device does no harm.
          action, idempotencyKey: event.idempotencyKey, accountId: userId,
        }) });
      } catch {
        await keepLocally("Verbindung unterbrochen. Buchung wurde lokal gespeichert.");
        return;
      }
      const { outcome, error } = await readClockAnswer(response);
      if (outcome === "booked") { await refresh(); return; }
      if (!error) { await keepLocally("Zeitlotse antwortet gerade nicht. Buchung wurde lokal gespeichert."); return; }
      setMessage(error);
      if (response.status === 403) await refresh();
    } catch {
      setMessage("Buchung konnte nicht gespeichert werden. Bitte Verbindung prüfen und erneut versuchen.");
    } finally {
      setBusy(false);
    }
  }

  function closeShortcut() {
    setShortcut(null);
    // Reloading the page must not ask again.
    window.history.replaceState(null, "", "/");
  }

  async function discard(item: PendingClockAction) {
    if (!window.confirm("Diese nicht übertragene Buchung verwerfen?")) return;
    await discardClockAction(item.idempotencyKey);
    setQueue(await listPendingClockActions(userId));
  }

  async function closeDay() {
    const timezone = snapshot?.timezone || "Europe/Berlin";
    const localDate = new Intl.DateTimeFormat("en-CA", { timeZone: timezone }).format(new Date());
    if (!window.confirm("Möchtest du den heutigen Arbeitstag wirklich abschließen? Danach sind normale Zeitbuchungen für diesen Tag gesperrt.")) return;
    setClosing(true);
    setMessage("");
    try {
      const response = await fetch("/api/v1/workdays/close", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ localDate }),
      });
      const result = await response.json() as { error?: string; balanceMinutes?: number };
      if (!response.ok) setMessage(result.error || "Tagesabschluss fehlgeschlagen.");
      else { setMessage("Tag abgeschlossen. Tagesbilanz: " + hours(result.balanceMinutes || 0) + " h"); await refresh(); }
    } catch {
      setMessage("Der Tagesabschluss konnte nicht übertragen werden.");
    } finally {
      setClosing(false);
    }
  }

  const { working: clockedIn, onBreak } = applyPendingClockActions({ working: Boolean(snapshot?.open_work), onBreak: Boolean(snapshot?.open_break) }, queue);
  const shortcutObstacle = shortcut === "kommen" ? (clockedIn ? "Du bist bereits eingestempelt." : "")
    : !clockedIn ? "Du bist aktuell nicht eingestempelt." : onBreak ? "Beende zuerst deine laufende Pause." : "";
  const startedAt = queue.findLast((item) => item.action === "clock_in" && !item.rejection)?.occurredAt ?? snapshot?.open_work?.starts_at;
  const waiting = queue.filter((item) => !item.rejection);
  const refused = queue.filter((item) => item.rejection);
  // Bookings that still wait here are unknown to the server, so its forecast would be wrong.
  const missing = clockedIn && snapshot?.open_work && !waiting.length ? snapshot.missing_minutes : null;
  const forecast = missing === null ? null : snapshot?.forecast;
  const clock = (value: string) => formatTime(value, snapshot?.timezone) + " Uhr";
  const endOfWork = missing === null ? [] : missing <= 0 ? ["Dein Soll für heute ist erreicht."]
    : !forecast ? ["Bis zum Soll fehlen noch " + hours(missing) + " h."]
    : [
      onBreak ? "Arbeitest du jetzt weiter, hast du um " + clock(forecast.targetAt) + " dein Soll erreicht." : "Um " + clock(forecast.targetAt) + " hast du dein Soll erreicht, ohne weitere Pausen.",
      ...(!forecast.breakMinutes ? [] : [forecast.withBreakAt
        ? "Mit den noch fehlenden " + forecast.breakMinutes + " Minuten Pause ist um " + clock(forecast.withBreakAt) + " Feierabend."
        : "Es fehlen noch " + forecast.breakMinutes + " Minuten Pause. Damit erreichst du dein Soll heute nicht mehr."]),
    ];
  const limitWarning = !forecast?.warning ? ""
    : forecast.warning === "daily" ? "Bis dahin wären es mehr als " + hours(forecast.limitMinutes) + " h. Erlaubt sind in der Regel höchstens " + hours(forecast.limitMinutes) + " h am Tag."
    : "Bis dahin sind es mehr als " + hours(forecast.limitMinutes) + " h. Das ist nur erlaubt, wenn du es später ausgleichst, sodass es im Durchschnitt höchstens " + hours(forecast.limitMinutes) + " h am Werktag sind.";
  const monthProgress = useMemo(() => {
    if (!summary?.totals.targetMinutes) return 0;
    return Math.min(100, Math.max(0, Math.round(summary.totals.actualMinutes / summary.totals.targetMinutes * 100)));
  }, [summary]);
  const dateLabel = new Intl.DateTimeFormat("de-DE", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: snapshot?.timezone || "Europe/Berlin" }).format(now);
  const timeLabel = new Intl.DateTimeFormat("de-DE", { hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: snapshot?.timezone || "Europe/Berlin" }).format(now);
  const localHour = Number(new Intl.DateTimeFormat("en-US", { hour: "2-digit", hourCycle: "h23", timeZone: snapshot?.timezone || "Europe/Berlin" }).format(now));
  const greeting = localHour < 11 ? "Guten Morgen" : localHour < 18 ? "Guten Tag" : "Guten Abend";

  return (
    <main className="zeit-content zeit-dashboard">
      <section className="zeit-welcome">
        <div><p className="zeit-eyebrow" suppressHydrationWarning>{dateLabel}</p><h1 suppressHydrationWarning>{greeting}.</h1><p className="zeit-subtitle">Hier ist dein Tag. Und alles, was du daraus machst.</p></div>
        <div className="zeit-current-time"><span>Lokale Uhrzeit</span><strong suppressHydrationWarning>{timeLabel}</strong><small>{snapshot?.timezone || "Europe/Berlin"}</small></div>
      </section>
      {managedBy && <p className="mb-4 text-sm text-[var(--muted)]">{managedBy.name} verwaltet dieses Konto. <Link href="/settings#access-log" className="underline">Zugriffe auf meine Daten</Link></p>}

      <section className="zeit-stat-grid" aria-label="Kennzahlen">
        <article className="zeit-stat-card zeit-stat-primary"><div className="zeit-stat-top"><span>Arbeitszeit heute</span><span className="zeit-stat-icon"><Icon name="clock" size={17} /></span></div><strong>{hours(snapshot?.live_work_minutes || 0)}<small> h</small></strong><p>{onBreak ? "Pause läuft gerade" : clockedIn ? "Deine Zeit läuft" : "Noch nicht eingestempelt"}</p><div className="zeit-stat-foot"><span className={"zeit-pill " + (onBreak ? "pause" : clockedIn ? "working" : "idle")}><i />{onBreak ? "In der Pause" : clockedIn ? "Eingestempelt" : "Nicht aktiv"}</span></div></article>
        <article className="zeit-stat-card"><div className="zeit-stat-top"><span>Gleitzeitkonto</span><span className="zeit-stat-icon"><Icon name="chart" size={17} /></span></div><strong className={(summary?.lifetimeBalanceMinutes ?? snapshot?.balance_minutes ?? 0) < 0 ? "negative" : ""}>{hours(summary?.lifetimeBalanceMinutes ?? snapshot?.balance_minutes ?? 0)}<small> h</small></strong><p>Dein gesamter Saldo</p><div className="zeit-stat-foot"><span className="zeit-stat-detail">Fortlaufend berechnet</span></div></article>
        <article className="zeit-stat-card"><div className="zeit-stat-top"><span>Monat bisher</span><span className="zeit-stat-icon"><Icon name="calendar" size={17} /></span></div><strong>{hours(summary?.totals.actualMinutes || 0)}<small> h</small></strong><p>Ist-Zeit im laufenden Monat</p><div className="zeit-stat-foot"><span className="zeit-stat-detail">Soll {hours(summary?.totals.targetMinutes || 0)} h</span><span className="zeit-stat-detail">{monthProgress}%</span></div><div className="zeit-progress"><span style={{ width: monthProgress + "%" }} /></div></article>
      </section>

      <div className="zeit-workspace-grid">
        <section id="stempeln" className="zeit-panel zeit-clock-panel scroll-mt-24">
          <div className="zeit-panel-heading"><div><h2>Dein Arbeitstag</h2></div><span className="zeit-panel-date"><Icon name="sun" size={15} /> Heute</span></div>
          <div className="zeit-clock-state">
            <div className={"zeit-state-mark " + (onBreak ? "is-break" : clockedIn ? "is-running" : "")}><Icon name={onBreak ? "sun" : "clock"} size={21} /></div>
            <div><strong>{onBreak ? "Zeit für eine Pause." : clockedIn ? "Du bist auf der Uhr." : "Bereit, wenn du es bist."}</strong><p>{clockedIn && startedAt ? "Gestartet um " + formatTime(startedAt, snapshot?.timezone) + " Uhr" : "Starte deine Erfassung mit einem Klick."}</p>{endOfWork.map((line) => <p key={line}>{line}</p>)}</div>
          </div>
          {shortcut && !loading && <div role="group" aria-label="App-Shortcut" className="mb-3"><div className="zeit-feedback">
            <p>{shortcutObstacle || (shortcut === "kommen" ? "Jetzt einstempeln?" : "Jetzt ausstempeln?")}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {!shortcutObstacle && <button disabled={busy} onClick={() => { closeShortcut(); void act(shortcutAction(shortcut)); }} className={primaryButton}>{shortcut === "kommen" ? "Ja, einstempeln" : "Ja, ausstempeln"}</button>}
              <button disabled={busy} onClick={closeShortcut} className={secondaryButton}>{shortcutObstacle ? "Schließen" : "Nicht buchen"}</button>
            </div>
          </div></div>}
          <div className="zeit-action-grid">
            {!clockedIn ? <button disabled={busy || loading} onClick={() => void act("clock_in")} className="zeit-action zeit-action-in"><span>Kommen</span><small>Arbeitszeit starten <Icon name="arrow" size={15} /></small></button> : <button disabled={busy || onBreak} onClick={() => void act("clock_out")} className="zeit-action zeit-action-out"><span>Gehen</span><small>Arbeitszeit beenden <Icon name="arrow" size={15} /></small></button>}
            {clockedIn && (onBreak ? <button disabled={busy} onClick={() => void act("break_end")} className="zeit-action zeit-action-secondary"><span>Pause beenden</span><small>Zurück an die Arbeit <Icon name="arrow" size={15} /></small></button> : <button disabled={busy} onClick={() => void act("break_start")} className="zeit-action zeit-action-secondary"><span>Pause starten</span><small>Erholung gehört dazu <Icon name="arrow" size={15} /></small></button>)}
          </div>
          {!managedBy && !clockedIn && !waiting.length && <button disabled={busy || closing || loading} onClick={() => void closeDay()} className="zeit-close-day">{closing ? "Wird abgeschlossen …" : "Arbeitstag abschließen"} <Icon name="arrow" size={14} /></button>}
          <Link href="/calendar" className="zeit-close-day">{managedBy ? "Urlaub und Abwesenheiten ansehen" : "Urlaub, Krankheit oder freien Tag eintragen"} <Icon name="arrow" size={14} /></Link>
          {snapshot && <div className="mt-4"><DayNote localDate={snapshot.today} note={snapshot.note} onSaved={(date, note) => setSnapshot((current) => current?.today === date ? { ...current, note } : current)} /></div>}
          {limitWarning && <p role="status" className="zeit-feedback">{limitWarning}</p>}
          {message && <p role="status" className="zeit-feedback">{message}</p>}
          {Math.abs(clockOffset) >= 3 && <p role="status" className="zeit-feedback">Die Uhr dieses Geräts geht {Math.abs(clockOffset)} Minuten {clockOffset > 0 ? "vor" : "nach"}. Buchungen ohne Verbindung hätten dadurch eine falsche Zeit. Stelle die Uhr bitte richtig.</p>}
          {waiting.length > 0 && <p role="status" className="zeit-feedback">{waiting.length} Buchung(en) warten auf die Übertragung.</p>}
          {refused.length > 0 && <div role="alert" className="zeit-feedback">
            <strong>Nicht übernommene Buchungen</strong>
            {managedBy ? <p>Melde fehlende Zeiten deinem Arbeitgeber ({managedBy.contact}) und verwirf danach den Eintrag.</p> : <p>Trage fehlende Zeiten in den <Link href="/settings#manual-entry" className="underline">Einstellungen</Link> nach und verwirf danach den Eintrag.</p>}
            <ul>{refused.map((item) => <li key={item.idempotencyKey} className="mt-2 flex flex-wrap items-center justify-between gap-2"><span>{actionLabels[item.action]} · {formatDay(item.occurredAt, snapshot?.timezone)} {formatTime(item.occurredAt, snapshot?.timezone)} · {item.rejection}</span><button onClick={() => void discard(item)} className="underline">Verwerfen</button></li>)}</ul>
          </div>}
        </section>

        <section className="zeit-panel zeit-entries-panel">
          <div className="zeit-panel-heading"><div><h2>Letzte Buchungen</h2></div><button onClick={() => void refresh()} className="zeit-icon-button" aria-label="Buchungen aktualisieren"><Icon name="refresh" /></button></div>
          <div className="zeit-entry-list">
            {snapshot?.recent_entries?.length ? snapshot.recent_entries.slice(0, 6).map((entry) => <div key={entry.id} className="zeit-entry"><span className={"zeit-entry-marker " + (entry.entry_type === "work" ? "work" : "break")} /><div className="zeit-entry-main"><strong>{entry.entry_type === "work" ? "Arbeitszeit" : "Pause"}</strong><small>{formatDay(entry.starts_at, snapshot.timezone)}</small></div><div className="zeit-entry-time"><strong>{formatTime(entry.starts_at, snapshot.timezone)} – {entry.ends_at ? formatTime(entry.ends_at, snapshot.timezone) : "läuft"}</strong><small>{entry.ends_at ? "Erfasst" : "Offener Eintrag"}</small></div></div>) : <div className="zeit-empty"><span><Icon name="calendar" size={22} /></span><strong>Noch ist es ruhig.</strong><p>Deine Buchungen erscheinen hier, sobald du startest.</p></div>}
          </div>
          <a href="/reports" className="zeit-text-link">Zum vollständigen Journal <Icon name="arrow" size={15} /></a>
        </section>
      </div>

      {summary && snapshot && <LabourHints hints={summary.hints.filter((hint) => hint.date >= addDays(snapshot.today, -1))} />}

      <footer className="zeit-footer"><span>ZEITLOTSE {process.env.APP_VERSION} <b>·</b> Deine Zeit. Dein Überblick.</span><span>{timeFormat === "decimal" ? "Dauern in Dezimalstunden · 7,50 h sind 7 Stunden und 30 Minuten" : "Alle Zeiten in Stunden und Minuten · Keine Rundung auf Dezimalstunden"}</span></footer>
    </main>
  );
}
