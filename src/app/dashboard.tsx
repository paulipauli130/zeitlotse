"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useHours, useTimeFormat } from "@/components/time-format";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { signOutAndClear } from "@/lib/sign-out";
import { applyPendingClockActions, discardClockAction, enqueueClockAction, listPendingClockActions, syncPendingClockActions, type PendingClockAction } from "@/lib/offline-queue";
import { useOnline } from "@/lib/use-online";
import { BrandLogo } from "@/components/brand";

type Summary = {
  totals: { targetMinutes: number; actualMinutes: number; balanceMinutes: number };
  lifetimeBalanceMinutes: number;
};
type Snapshot = {
  open_work: { id: string; starts_at: string } | null;
  open_break: { id: string; starts_at: string } | null;
  timezone: string;
  balance_minutes: number;
  live_work_minutes: number;
  recent_entries: Array<{ id: string; entry_type: string; starts_at: string; ends_at: string | null; note: string | null }> | null;
};

const actionLabels = { clock_in: "Kommen", clock_out: "Gehen", break_start: "Pause starten", break_end: "Pause beenden" };

function Icon({ name, size = 18 }: { name: "clock" | "chart" | "settings" | "shield" | "logout" | "arrow" | "calendar" | "refresh" | "sun" | "check"; size?: number }) {
  const paths: Record<string, React.ReactNode> = {
    clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
    chart: <><path d="M4 19V5M4 19h16" /><path d="m7 15 3-4 3 2 5-7" /></>,
    settings: <><circle cx="12" cy="12" r="3" /><path d="m19.4 15 .1.1 1.4 1.1-1.4 2.4-1.7-.7a8 8 0 0 1-1.6.9l-.3 1.8h-2.8l-.3-1.8a8 8 0 0 1-1.6-.9l-1.7.7-1.4-2.4 1.4-1.1a7 7 0 0 1 0-1.9l-1.4-1.1 1.4-2.4 1.7.7a8 8 0 0 1 1.6-.9l.3-1.8h2.8l.3 1.8a8 8 0 0 1 1.6.9l1.7-.7 1.4 2.4-1.4 1.1a7 7 0 0 1 0 1.9Z" /></>,
    shield: <><path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z" /><path d="m9 12 2 2 4-4" /></>,
    logout: <><path d="M10 17l5-5-5-5M15 12H3" /><path d="M12 3h6a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-6" /></>,
    arrow: <><path d="M5 12h14M13 6l6 6-6 6" /></>,
    calendar: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M16 3v4M8 3v4M3 10h18" /></>,
    refresh: <><path d="M20 7v5h-5M4 17v-5h5" /><path d="M5.6 9a7 7 0 0 1 11.6-2L20 12M4 12l2.8 5a7 7 0 0 0 11.6-2" /></>,
    sun: <><circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42" /></>,
    check: <><path d="m5 12 4 4L19 6" /></>,
  };
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>;
}

function formatDay(value: string, timezone?: string) {
  return new Intl.DateTimeFormat("de-DE", { weekday: "short", day: "2-digit", month: "2-digit", timeZone: timezone || "Europe/Berlin" }).format(new Date(value));
}

function formatTime(value: string, timezone?: string) {
  return new Intl.DateTimeFormat("de-DE", { hour: "2-digit", minute: "2-digit", timeZone: timezone || "Europe/Berlin" }).format(new Date(value));
}

export function Dashboard({ userId, isAdmin }: { userId: string; isAdmin: boolean }) {
  const hours = useHours();
  const timeFormat = useTimeFormat();
  const router = useRouter();
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const [loading, setLoading] = useState(true);
  const [closing, setClosing] = useState(false);
  const [queue, setQueue] = useState<PendingClockAction[]>([]);
  const online = useOnline();

  const refresh = useCallback(async () => {
    // Offline, the last known state plus the local queue is all there is; that is not an error.
    if (!navigator.onLine) { setLoading(false); return; }
    try {
      const response = await fetch("/api/v1/clock", { cache: "no-store" });
      if (response.status === 401) { router.replace("/login"); return; }
      if (!response.ok) throw new Error("Dein Überblick konnte nicht geladen werden.");
      const data = (await response.json()) as Snapshot;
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
  }, [router]);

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
        response = await fetch("/api/v1/clock", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(event) });
      } catch {
        await keepLocally("Verbindung unterbrochen. Buchung wurde lokal gespeichert.");
        return;
      }
      if (response.ok) { await refresh(); return; }
      const data = await response.json().catch(() => ({})) as { error?: string };
      setMessage(data.error || "Buchung fehlgeschlagen.");
    } catch {
      setMessage("Buchung konnte nicht gespeichert werden. Bitte Verbindung prüfen und erneut versuchen.");
    } finally {
      setBusy(false);
    }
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

  async function signOut() {
    try { await signOutAndClear(); } catch (error) {
      setMessage(error instanceof Error ? error.message : "Abmeldung fehlgeschlagen.");
      return;
    }
    router.replace("/login");
    router.refresh();
  }

  const { working: clockedIn, onBreak } = applyPendingClockActions({ working: Boolean(snapshot?.open_work), onBreak: Boolean(snapshot?.open_break) }, queue);
  const startedAt = queue.findLast((item) => item.action === "clock_in" && !item.rejection)?.occurredAt ?? snapshot?.open_work?.starts_at;
  const waiting = queue.filter((item) => !item.rejection);
  const refused = queue.filter((item) => item.rejection);
  const monthProgress = useMemo(() => {
    if (!summary?.totals.targetMinutes) return 0;
    return Math.min(100, Math.max(0, Math.round(summary.totals.actualMinutes / summary.totals.targetMinutes * 100)));
  }, [summary]);
  const dateLabel = new Intl.DateTimeFormat("de-DE", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: snapshot?.timezone || "Europe/Berlin" }).format(now);
  const timeLabel = new Intl.DateTimeFormat("de-DE", { hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: snapshot?.timezone || "Europe/Berlin" }).format(now);
  const localHour = Number(new Intl.DateTimeFormat("en-US", { hour: "2-digit", hourCycle: "h23", timeZone: snapshot?.timezone || "Europe/Berlin" }).format(now));
  const greeting = localHour < 11 ? "Guten Morgen" : localHour < 18 ? "Guten Tag" : "Guten Abend";

  return (
    <main className="zeit-app min-h-screen">
      <div className="zeit-shell">
        <aside className="zeit-sidebar">
          <div className="zeit-sidebar-brand"><BrandLogo variant="full" /></div>
          <div className="zeit-sidebar-label">ARBEITSPLATZ</div>
          <nav className="zeit-nav" aria-label="Hauptnavigation">
            <Link href="/" className="zeit-nav-link active"><Icon name="clock" /> <span>Übersicht</span></Link>
            <Link href="/calendar" className="zeit-nav-link"><Icon name="calendar" /> <span>Kalender</span></Link>
            <Link href="/reports" className="zeit-nav-link"><Icon name="chart" /> <span>Auswertungen</span></Link>
            <Link href="/settings" className="zeit-nav-link"><Icon name="settings" /> <span>Einstellungen</span></Link>
            <Link href="/security" className="zeit-nav-link"><Icon name="shield" /> <span>Sicherheit</span></Link>
            <Link href="/diagnostics" className="zeit-nav-link"><Icon name="shield" /> <span>Fehlerbericht</span></Link>
            {isAdmin && <Link href="/admin" className="zeit-nav-link"><Icon name="settings" /> <span>Administration</span></Link>}
          </nav>
          <div className="zeit-sidebar-bottom">
            <div className="zeit-sidebar-note"><span className="zeit-status-dot" /> Alles an einem Ort. Jede Minute im Blick.</div>
            <button onClick={signOut} className="zeit-nav-link zeit-signout"><Icon name="logout" /> <span>Abmelden</span></button>
          </div>
        </aside>

        <div className="zeit-main">
          <header className="zeit-topbar">
            <div className="zeit-mobile-brand"><BrandLogo variant="full" /></div>
            <div className="zeit-breadcrumb">Mein Arbeitsplatz <span>/</span> Übersicht</div>
            <div className="zeit-topbar-right"><span className="zeit-live-indicator"><i /> {online ? "Verbunden" : "Offline"}</span><span className="zeit-avatar">P</span><button onClick={signOut} className="zeit-mobile-signout"><Icon name="logout" size={15} /> Abmelden</button></div>
          </header>

          <nav className="zeit-mobile-nav" aria-label="Hauptnavigation"><Link href="/" className="active">Übersicht</Link><Link href="/calendar">Kalender</Link><Link href="/reports">Auswertungen</Link><Link href="/settings">Einstellungen</Link><Link href="/security">Sicherheit</Link><Link href="/diagnostics">Fehlerbericht</Link>{isAdmin && <Link href="/admin">Administration</Link>}</nav>

          <div className="zeit-content">
            <section className="zeit-welcome">
              <div><p className="zeit-eyebrow" suppressHydrationWarning>{dateLabel}</p><h1 suppressHydrationWarning>{greeting}.</h1><p className="zeit-subtitle">Hier ist dein Tag. Und alles, was du daraus machst.</p></div>
              <div className="zeit-current-time"><span>LOKALE UHRZEIT</span><strong suppressHydrationWarning>{timeLabel}</strong><small>{snapshot?.timezone || "Europe/Berlin"}</small></div>
            </section>

            <section className="zeit-stat-grid" aria-label="Kennzahlen">
              <article className="zeit-stat-card zeit-stat-primary"><div className="zeit-stat-top"><span>Arbeitszeit heute</span><span className="zeit-stat-icon"><Icon name="clock" size={17} /></span></div><strong>{hours(snapshot?.live_work_minutes || 0)}<small> h</small></strong><p>{onBreak ? "Pause läuft gerade" : clockedIn ? "Deine Zeit läuft" : "Noch nicht eingestempelt"}</p><div className="zeit-stat-foot"><span className={"zeit-pill " + (onBreak ? "pause" : clockedIn ? "working" : "idle")}><i />{onBreak ? "In der Pause" : clockedIn ? "Eingestempelt" : "Nicht aktiv"}</span></div></article>
              <article className="zeit-stat-card"><div className="zeit-stat-top"><span>Gleitzeitkonto</span><span className="zeit-stat-icon"><Icon name="chart" size={17} /></span></div><strong className={(summary?.lifetimeBalanceMinutes ?? snapshot?.balance_minutes ?? 0) < 0 ? "negative" : ""}>{hours(summary?.lifetimeBalanceMinutes ?? snapshot?.balance_minutes ?? 0)}<small> h</small></strong><p>Dein gesamter Saldo</p><div className="zeit-stat-foot"><span className="zeit-stat-detail">Fortlaufend berechnet</span></div></article>
              <article className="zeit-stat-card"><div className="zeit-stat-top"><span>Monat bisher</span><span className="zeit-stat-icon"><Icon name="calendar" size={17} /></span></div><strong>{hours(summary?.totals.actualMinutes || 0)}<small> h</small></strong><p>Ist-Zeit im laufenden Monat</p><div className="zeit-stat-foot"><span className="zeit-stat-detail">Soll {hours(summary?.totals.targetMinutes || 0)} h</span><span className="zeit-stat-detail">{monthProgress}%</span></div><div className="zeit-progress"><span style={{ width: monthProgress + "%" }} /></div></article>
            </section>

            <div className="zeit-workspace-grid">
              <section className="zeit-panel zeit-clock-panel">
                <div className="zeit-panel-heading"><div><p className="zeit-section-kicker">ZEITERFASSUNG</p><h2>Dein Arbeitstag</h2></div><span className="zeit-panel-date"><Icon name="sun" size={15} /> Heute</span></div>
                <div className="zeit-clock-state">
                  <div className={"zeit-state-mark " + (onBreak ? "is-break" : clockedIn ? "is-running" : "")}><Icon name={onBreak ? "sun" : "clock"} size={21} /></div>
                  <div><strong>{onBreak ? "Zeit für eine Pause." : clockedIn ? "Du bist auf der Uhr." : "Bereit, wenn du es bist."}</strong><p>{clockedIn && startedAt ? "Gestartet um " + formatTime(startedAt, snapshot?.timezone) + " Uhr" : "Starte deine Erfassung mit einem Klick."}</p></div>
                </div>
                <div className="zeit-action-grid">
                  {!clockedIn ? <button disabled={busy || loading} onClick={() => void act("clock_in")} className="zeit-action zeit-action-in"><span>KOMMEN</span><small>Arbeitszeit starten <Icon name="arrow" size={15} /></small></button> : <button disabled={busy || onBreak} onClick={() => void act("clock_out")} className="zeit-action zeit-action-out"><span>GEHEN</span><small>Arbeitszeit beenden <Icon name="arrow" size={15} /></small></button>}
                  {clockedIn && (onBreak ? <button disabled={busy} onClick={() => void act("break_end")} className="zeit-action zeit-action-secondary"><span>PAUSE BEENDEN</span><small>Zurück an die Arbeit <Icon name="arrow" size={15} /></small></button> : <button disabled={busy} onClick={() => void act("break_start")} className="zeit-action zeit-action-secondary"><span>PAUSE STARTEN</span><small>Erholung gehört dazu <Icon name="arrow" size={15} /></small></button>)}
                </div>
                {!clockedIn && !waiting.length && <button disabled={busy || closing || loading} onClick={() => void closeDay()} className="zeit-close-day">{closing ? "Wird abgeschlossen …" : "Arbeitstag abschließen"} <Icon name="arrow" size={14} /></button>}
                <Link href="/calendar" className="zeit-close-day">Urlaub, Krankheit oder freien Tag eintragen <Icon name="arrow" size={14} /></Link>
                {message && <p role="status" className="zeit-feedback">{message}</p>}
                {waiting.length > 0 && <p role="status" className="zeit-feedback">{waiting.length} Buchung(en) warten auf die Übertragung.</p>}
                {refused.length > 0 && <div role="alert" className="zeit-feedback">
                  <strong>Nicht übernommene Buchungen</strong>
                  <p>Trage fehlende Zeiten in den <Link href="/settings#manual-entry" className="underline">Einstellungen</Link> nach und verwirf danach den Eintrag.</p>
                  <ul>{refused.map((item) => <li key={item.idempotencyKey} className="mt-2 flex flex-wrap items-center justify-between gap-2"><span>{actionLabels[item.action]} · {formatDay(item.occurredAt, snapshot?.timezone)} {formatTime(item.occurredAt, snapshot?.timezone)} · {item.rejection}</span><button onClick={() => void discard(item)} className="underline">Verwerfen</button></li>)}</ul>
                </div>}
              </section>

              <section className="zeit-panel zeit-entries-panel">
                <div className="zeit-panel-heading"><div><p className="zeit-section-kicker">DEIN VERLAUF</p><h2>Letzte Buchungen</h2></div><button onClick={() => void refresh()} className="zeit-icon-button" aria-label="Buchungen aktualisieren"><Icon name="refresh" /></button></div>
                <div className="zeit-entry-list">
                  {snapshot?.recent_entries?.length ? snapshot.recent_entries.slice(0, 6).map((entry) => <div key={entry.id} className="zeit-entry"><span className={"zeit-entry-marker " + (entry.entry_type === "work" ? "work" : "break")} /><div className="zeit-entry-main"><strong>{entry.entry_type === "work" ? "Arbeitszeit" : "Pause"}</strong><small>{formatDay(entry.starts_at, snapshot.timezone)}</small></div><div className="zeit-entry-time"><strong>{formatTime(entry.starts_at, snapshot.timezone)} – {entry.ends_at ? formatTime(entry.ends_at, snapshot.timezone) : "läuft"}</strong><small>{entry.ends_at ? "Erfasst" : "Offener Eintrag"}</small></div></div>) : <div className="zeit-empty"><span><Icon name="calendar" size={22} /></span><strong>Noch ist es ruhig.</strong><p>Deine Buchungen erscheinen hier, sobald du startest.</p></div>}
                </div>
                <a href="/reports" className="zeit-text-link">Zum vollständigen Journal <Icon name="arrow" size={15} /></a>
              </section>
            </div>

            <footer className="zeit-footer"><span>ZEITLOTSE {process.env.APP_VERSION} <b>·</b> Deine Zeit. Dein Überblick.</span><span>{timeFormat === "decimal" ? "Dauern in Dezimalstunden · 7,50 h sind 7 Stunden und 30 Minuten" : "Alle Zeiten in Stunden und Minuten · Keine Rundung auf Dezimalstunden"}</span></footer>
          </div>
        </div>
      </div>
    </main>
  );
}
