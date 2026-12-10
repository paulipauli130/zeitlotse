"use client";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";
import { enqueueClockAction, syncPendingClockActions } from "@/lib/offline-queue";
import { BrandLogo } from "@/components/brand";

type Summary = { totals: { targetMinutes: number; actualMinutes: number; balanceMinutes: number }; lifetimeBalanceMinutes: number };
type Snapshot = {
  open_work: { id: string; starts_at: string } | null;
  open_break: { id: string; starts_at: string } | null;
  timezone: string;
  balance_minutes: number;
  live_work_minutes: number;
  recent_entries: Array<{ id: string; entry_type: string; starts_at: string; ends_at: string | null; note: string | null }> | null;
};

function durationLabel(minutes: number) {
  const sign = minutes < 0 ? "−" : "";
  const absolute = Math.abs(minutes);
  return sign + Math.floor(absolute / 60) + ":" + String(absolute % 60).padStart(2, "0") + " h";
}

export function Dashboard() {
  const router = useRouter();
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const refresh = useCallback(async () => {
    const response = await fetch("/api/v1/clock", { cache: "no-store" });
    if (response.status === 401) { router.replace("/login"); return; }
    if (response.ok) {
      const data = (await response.json()) as Snapshot;
      setSnapshot(data);
      const today = new Intl.DateTimeFormat("en-CA", { timeZone: data.timezone || "Europe/Berlin" }).format(new Date());
      const from = today.slice(0, 7) + "-01";
      const overview = await fetch("/api/v1/summary?from=" + from + "&to=" + today, { cache: "no-store" });
      if (overview.ok) setSummary((await overview.json()) as Summary);
    }
  }, [router]);
  useEffect(() => {
    const synchronize = async () => {
      const result = await syncPendingClockActions();
      if (result.synced > 0) { setMessage(result.synced + " Offline-Buchung(en) synchronisiert."); await refresh(); }
      if (result.error) setMessage(result.error);
    };
    void Promise.resolve().then(async () => { await refresh(); await synchronize(); });
    const onServiceWorkerMessage = (event: MessageEvent<{ type?: string; synced?: number }>) => {
      if (event.data?.type === "ZEITLOTSE_SYNC_COMPLETE") {
        setMessage((event.data.synced || 0) + " Offline-Buchung(en) im Hintergrund synchronisiert.");
        void refresh();
      }
    };
    const refreshInterval = window.setInterval(() => { void refresh(); }, 60_000);
    window.addEventListener("online", synchronize);
    navigator.serviceWorker?.addEventListener("message", onServiceWorkerMessage);
    return () => {
      window.clearInterval(refreshInterval);
      window.removeEventListener("online", synchronize);
      navigator.serviceWorker?.removeEventListener("message", onServiceWorkerMessage);
    };
  }, [refresh]);

  async function act(action: "clock_in" | "clock_out" | "break_start" | "break_end") {
    setBusy(true); setMessage("");
    const event = {
      action,
      idempotencyKey: crypto.randomUUID(),
      occurredAt: new Date(Math.floor(Date.now() / 60_000) * 60_000).toISOString(),
    };
    if (!navigator.onLine) {
      await enqueueClockAction(event);
      setBusy(false);
      setMessage("Offline gespeichert. Die Buchung wird bei bestehender Verbindung synchronisiert.");
      return;
    }
    try {
      const response = await fetch("/api/v1/clock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(event),
      });
      const data = (await response.json()) as { error?: string };
      setBusy(false);
      if (!response.ok) setMessage(data.error || "Buchung fehlgeschlagen.");
      else await refresh();
    } catch {
      await enqueueClockAction(event);
      setBusy(false);
      setMessage("Verbindung unterbrochen. Buchung wurde lokal gespeichert und wird später synchronisiert.");
    }
  }
  async function signOut() {
    await authClient.signOut();
    router.replace("/login");
    router.refresh();
  }
  const clockedIn = Boolean(snapshot?.open_work);
  const onBreak = Boolean(snapshot?.open_break);

  return (
    <main className="min-h-screen px-4 py-6 sm:px-8 sm:py-10">
      <div className="mx-auto max-w-5xl">
        <header className="flex items-center justify-between gap-4 rounded-2xl border border-[var(--line)] bg-white px-4 py-3 shadow-sm sm:px-5">
          <BrandLogo variant="full" />
          <div className="flex flex-wrap items-center justify-end gap-x-4 gap-y-2 text-sm"><a href="/reports" className="font-semibold text-[var(--brand-dark)] hover:underline">Auswertungen</a><a href="/settings" className="font-semibold text-[var(--brand-dark)] hover:underline">Einstellungen</a><a href="/security" className="font-semibold text-[var(--brand-dark)] hover:underline">Sicherheit</a><button onClick={signOut} className="text-[var(--muted)] hover:underline">Abmelden</button></div>
        </header>
        <section className="mt-10"><p className="text-sm font-bold tracking-[0.16em] text-[var(--brand-dark)]">DEIN ÜBERBLICK</p><h1 className="mt-2 text-3xl font-extrabold tracking-tight sm:text-4xl">Arbeitszeit</h1><p className="mt-2 text-sm text-[var(--muted)]">Erfasse deine Arbeitszeit und Pausen.</p></section>
        <section className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <article className="rounded-2xl border border-[var(--line)] bg-white p-5 shadow-sm"><p className="text-sm text-[var(--muted)]">Status</p><p className="mt-2 text-2xl font-bold">{onBreak ? "Pause" : clockedIn ? "Eingestempelt" : "Nicht eingestempelt"}</p><p className="mt-1 text-xs text-[var(--muted)]">{snapshot?.open_work ? "Seit " + new Date(snapshot.open_work.starts_at).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" }) : "Keine laufende Arbeitszeit"}</p><p className="mt-2 text-sm font-semibold tabular-nums">Netto heute: {durationLabel(snapshot?.live_work_minutes || 0)}</p></article>
          <article className="rounded-2xl border border-[var(--line)] bg-white p-5 shadow-sm"><p className="text-sm text-[var(--muted)]">Gleitzeitkonto</p><p className="mt-2 text-2xl font-bold tabular-nums">{durationLabel(summary?.lifetimeBalanceMinutes ?? snapshot?.balance_minutes ?? 0)}</p><p className="mt-1 text-xs text-[var(--muted)]">Gesamter Saldo</p></article>
          <article className="rounded-2xl border border-[var(--line)] bg-white p-5 shadow-sm"><p className="text-sm text-[var(--muted)]">Dieser Monat</p><p className="mt-2 text-2xl font-bold tabular-nums">{durationLabel(summary?.totals.actualMinutes || 0)}</p><p className="mt-1 text-xs text-[var(--muted)]">Ist-Zeit · Soll {durationLabel(summary?.totals.targetMinutes || 0)}</p></article>
          <article className="rounded-2xl border border-[var(--line)] bg-white p-5 shadow-sm"><p className="text-sm text-[var(--muted)]">Zeitzone</p><p className="mt-2 text-2xl font-bold">{snapshot?.timezone || "Europe/Berlin"}</p><p className="mt-1 text-xs text-[var(--muted)]">Persönliche Zeitzone</p></article>
        </section>
        <section className="mt-6 rounded-3xl border border-[var(--line)] bg-white p-5 shadow-sm sm:p-8">
          <h2 className="text-xl font-bold">Zeiterfassung</h2>
          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            {!clockedIn ? <button disabled={busy} onClick={() => void act("clock_in")} className="min-h-16 rounded-2xl bg-[var(--brand)] px-6 py-4 text-lg font-bold text-white shadow-sm transition hover:bg-[var(--brand-dark)] disabled:opacity-50">KOMMEN</button> : <button disabled={busy || onBreak} onClick={() => void act("clock_out")} className="min-h-16 rounded-2xl bg-[var(--brand)] px-6 py-4 text-lg font-bold text-white shadow-sm transition hover:bg-[var(--brand-dark)] disabled:opacity-50">GEHEN</button>}
            {clockedIn && (onBreak ? <button disabled={busy} onClick={() => void act("break_end")} className="min-h-16 rounded-2xl border border-[var(--line)] bg-slate-50 px-6 py-4 text-lg font-bold hover:bg-slate-100 disabled:opacity-50">PAUSE BEENDEN</button> : <button disabled={busy} onClick={() => void act("break_start")} className="min-h-16 rounded-2xl border border-[var(--line)] bg-slate-50 px-6 py-4 text-lg font-bold hover:bg-slate-100 disabled:opacity-50">PAUSE STARTEN</button>)}
          </div>
          {!clockedIn && <button disabled={busy} onClick={async () => { const timezone = snapshot?.timezone || "Europe/Berlin"; const localDate = new Intl.DateTimeFormat("en-CA", { timeZone: timezone }).format(new Date()); setBusy(true); setMessage(""); const response = await fetch("/api/v1/workdays/close", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ localDate }) }); const result = await response.json() as { error?: string; balanceMinutes?: number }; setBusy(false); if (!response.ok) setMessage(result.error || "Tagesabschluss fehlgeschlagen."); else { setMessage("Tag abgeschlossen. Tagesbilanz: " + durationLabel(result.balanceMinutes || 0)); await refresh(); } }} className="mt-4 rounded-xl border border-[var(--line)] px-4 py-3 text-sm font-semibold disabled:opacity-50">Heutigen Arbeitstag abschließen</button>}{message && <p role="alert" className="mt-4 text-sm text-red-700">{message}</p>}
        </section>
        <section className="mt-6 rounded-2xl border border-[var(--line)] bg-white p-5 shadow-sm"><div className="flex items-center justify-between gap-3"><h2 className="font-bold">Letzte Buchungen</h2><button onClick={() => void refresh()} className="text-sm font-semibold text-[var(--brand-dark)] hover:underline">Aktualisieren</button></div>
          <div className="mt-4 divide-y divide-[var(--line)]">{snapshot?.recent_entries?.length ? snapshot.recent_entries.map((entry) => <div key={entry.id} className="flex justify-between gap-4 py-3 text-sm"><span>{entry.entry_type === "work" ? "Arbeitszeit" : "Pause"}</span><span className="text-[var(--muted)]">{new Date(entry.starts_at).toLocaleString("de-DE")} – {entry.ends_at ? new Date(entry.ends_at).toLocaleTimeString("de-DE") : "läuft"}</span></div>) : <p className="py-3 text-sm text-[var(--muted)]">Noch keine Buchungen vorhanden.</p>}</div>
        </section>
      </div>
    </main>
  );
}
