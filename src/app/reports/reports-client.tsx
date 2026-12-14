"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";

type Day = { local_date: string; targetMinutes: number; actualMinutes: number; balanceMinutes: number; ledgerMinutes: number; status: string };
type Summary = { from: string; to: string; days: Day[]; totals: { targetMinutes: number; actualMinutes: number; balanceMinutes: number }; lifetimeBalanceMinutes: number };

function hours(minutes: number) {
  const sign = minutes < 0 ? "−" : "";
  const n = Math.abs(Math.trunc(minutes));
  return sign + Math.floor(n / 60) + ":" + String(n % 60).padStart(2, "0");
}

function localDate(date: Date) {
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");
}

function displayDate(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  return new Intl.DateTimeFormat("de-DE", { weekday: "short", day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date(year, month - 1, day));
}

function csvCell(value: string | number) {
  const text = String(value);
  return '"' + text.replaceAll('"', '""') + '"';
}

export function ReportsClient() {
  const now = new Date();
  const [from, setFrom] = useState(localDate(new Date(now.getFullYear(), now.getMonth(), 1)));
  const [to, setTo] = useState(localDate(now));
  const [data, setData] = useState<Summary | null>(null);
  const [selectedDate, setSelectedDate] = useState("");
  const [correctedBalance, setCorrectedBalance] = useState(0);
  const [reason, setReason] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [accountMinutes, setAccountMinutes] = useState(0);
  const [accountReason, setAccountReason] = useState("");

  const load = useCallback(async () => {
    if (!from || !to || to < from) throw new Error("Bitte wähle einen gültigen Zeitraum.");
    setLoading(true);
    try {
      const response = await fetch("/api/v1/summary?from=" + from + "&to=" + to, { cache: "no-store" });
      const body = await response.json() as Summary & { error?: string };
      if (!response.ok) throw new Error(body.error || "Auswertung konnte nicht geladen werden.");
      setData(body);
    } finally {
      setLoading(false);
    }
  }, [from, to]);

  useEffect(() => {
    void Promise.resolve().then(() => load()).catch((e: unknown) => setMessage(e instanceof Error ? e.message : "Fehler beim Laden."));
  }, [load]);

  async function closeDay(date: string) {
    if (!window.confirm("Arbeitstag " + displayDate(date) + " abschließen? Danach sind normale Zeitbuchungen für diesen Tag gesperrt.")) return;
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/v1/workdays/close", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ localDate: date }) });
      const body = await response.json() as { error?: string };
      if (!response.ok) throw new Error(body.error || "Tagesabschluss fehlgeschlagen.");
      setMessage("Arbeitstag " + displayDate(date) + " wurde abgeschlossen.");
      await load();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Tagesabschluss fehlgeschlagen.");
    } finally {
      setBusy(false);
    }
  }

  async function correct() {
    if (!selectedDate || !Number.isSafeInteger(correctedBalance) || reason.trim().length < 5) {
      setMessage("Bitte gib einen ganzzahligen Minutensaldo und eine Begründung mit mindestens fünf Zeichen an.");
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/v1/corrections", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ localDate: selectedDate, correctedBalanceMinutes: correctedBalance, reason: reason.trim() }),
      });
      const body = await response.json() as { error?: string };
      if (!response.ok) throw new Error(body.error || "Korrektur fehlgeschlagen.");
      setMessage("Korrektur wurde unveränderlich im Gleitzeitjournal ergänzt.");
      setReason("");
      setSelectedDate("");
      await load();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Korrektur fehlgeschlagen.");
    } finally {
      setBusy(false);
    }
  }

  async function adjustAccount() {
    if (!Number.isSafeInteger(accountMinutes) || accountMinutes === 0 || accountReason.trim().length < 5) { setMessage("Bitte ganze Minuten ungleich null und eine Begründung mit mindestens fünf Zeichen angeben."); return; }
    setBusy(true); setMessage("");
    try { const response = await fetch("/api/v1/balance-adjustments", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ amountMinutes: accountMinutes, reason: accountReason.trim() }) }); const body = await response.json() as { error?: string }; if (!response.ok) throw new Error(body.error || "Gleitzeitkonto konnte nicht geändert werden."); setAccountMinutes(0); setAccountReason(""); setMessage("Gleitzeitkonto wurde geändert."); await load(); } catch (error) { setMessage(error instanceof Error ? error.message : "Gleitzeitkonto konnte nicht geändert werden."); } finally { setBusy(false); }
  }

  async function deleteDay(date: string) {
    if (!window.confirm("Arbeitstag " + displayDate(date) + " mit allen Buchungen und Journaleinträgen endgültig löschen?")) return;
    setBusy(true); setMessage("");
    try { const response = await fetch("/api/v1/workdays", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ localDate: date }) }); const body = await response.json() as { error?: string }; if (!response.ok) throw new Error(body.error || "Arbeitstag konnte nicht gelöscht werden."); setMessage("Arbeitstag wurde gelöscht."); await load(); } catch (error) { setMessage(error instanceof Error ? error.message : "Arbeitstag konnte nicht gelöscht werden."); } finally { setBusy(false); }
  }

  function exportCsv() {
    if (!data) return;
    const rows = [
      ["Datum", "Ist (hh:mm)", "Soll (hh:mm)", "Tagessaldo (hh:mm)", "Journal-Saldo (Minuten)", "Status"],
      ...data.days.map((day) => [
        day.local_date,
        hours(day.actualMinutes),
        hours(day.targetMinutes),
        hours(day.balanceMinutes),
        day.ledgerMinutes,
        day.status === "closed" ? "Abgeschlossen" : "Offen",
      ]),
      [],
      ["Summe", hours(data.totals.actualMinutes), hours(data.totals.targetMinutes), hours(data.totals.balanceMinutes), "", ""],
      ["Gleitzeitkonto gesamt", "", "", hours(data.lifetimeBalanceMinutes), data.lifetimeBalanceMinutes, ""],
    ];
    const csv = "\uFEFF" + rows.map((row) => row.map((cell) => csvCell(cell ?? "")).join(";")).join("\r\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "zeitlotse-auswertung-" + from + "-bis-" + to + ".csv";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <main className="zeit-app min-h-screen">
      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-8 sm:py-9">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--line)] pb-5">
          <div><Link href="/" className="text-xs font-semibold text-[var(--brand-dark)] hover:underline">← Zur Übersicht</Link><p className="mt-4 text-[10px] font-extrabold tracking-[.18em] text-slate-400">ZEITLOTSE / JOURNAL</p><h1 className="mt-1 text-3xl font-bold tracking-tight text-[var(--foreground)]">Auswertungen</h1><p className="mt-1 text-sm text-[var(--muted)]">Deine Arbeitszeit, nachvollziehbar bis auf die Minute.</p></div>
          <div className="flex flex-wrap gap-2"><Link href="/diagnostics" className="rounded-lg border border-[var(--line)] bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-sm transition hover:border-blue-200 hover:text-blue-700">Fehlerbericht</Link><button onClick={exportCsv} disabled={!data || data.days.length === 0} className="rounded-lg border border-[var(--line)] bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-sm transition hover:border-blue-200 hover:text-blue-700 disabled:opacity-40">CSV exportieren ↓</button></div>
        </header>

        <section className="mt-6 rounded-xl border border-[var(--line)] bg-white p-4 shadow-sm sm:p-5">
          <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
            <label className="text-xs font-semibold text-slate-600">Von<input type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} className="mt-1.5 w-full rounded-lg border border-[var(--line)] bg-white px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-50" /></label>
            <label className="text-xs font-semibold text-slate-600">Bis<input type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} className="mt-1.5 w-full rounded-lg border border-[var(--line)] bg-white px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-50" /></label>
            <button onClick={() => void load().catch((e: unknown) => setMessage(e instanceof Error ? e.message : "Fehler"))} disabled={loading || !from || !to || to < from} className="rounded-lg bg-[#102b4b] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#17436f] disabled:opacity-50">{loading ? "Lädt …" : "Zeitraum anzeigen"}</button>
          </div>
        </section>

        {data && <>
          <section className="mt-5 grid gap-3 sm:grid-cols-3">
            <article className="rounded-xl border border-[var(--line)] bg-white p-5"><p className="text-xs font-medium text-slate-500">Erfasste Ist-Zeit</p><p className="mt-2 text-3xl font-bold tracking-tight tabular-nums">{hours(data.totals.actualMinutes)} <span className="text-sm font-medium text-slate-400">h</span></p><p className="mt-1 text-[11px] text-slate-400">Im ausgewählten Zeitraum</p></article>
            <article className="rounded-xl border border-[var(--line)] bg-white p-5"><p className="text-xs font-medium text-slate-500">Vorgesehene Soll-Zeit</p><p className="mt-2 text-3xl font-bold tracking-tight tabular-nums">{hours(data.totals.targetMinutes)} <span className="text-sm font-medium text-slate-400">h</span></p><p className="mt-1 text-[11px] text-slate-400">Aus deinen gültigen Arbeitszeitmodellen</p></article>
            <article className="rounded-xl border border-[#dce7f2] bg-[#102b4b] p-5 text-white"><p className="text-xs font-medium text-blue-200">Gleitzeitkonto gesamt</p><p className="mt-2 text-3xl font-bold tracking-tight tabular-nums">{hours(data.lifetimeBalanceMinutes)} <span className="text-sm font-medium text-blue-200">h</span></p><p className="mt-1 text-[11px] text-blue-200">Fortlaufender Journal-Saldo</p></article>
          </section>

          <section className="mt-5 rounded-xl border border-[var(--line)] bg-white p-5 shadow-sm"><h2 className="font-bold text-slate-800">Gleitzeitkonto bearbeiten</h2><p className="mt-1 text-xs text-slate-500">Positive Minuten fügen Zeit hinzu, negative Minuten ziehen Zeit ab.</p><div className="mt-3 grid gap-3 sm:grid-cols-[180px_1fr_auto] sm:items-end"><label className="text-xs font-semibold text-slate-600">Minuten<input type="number" step="1" value={accountMinutes} onChange={(e)=>setAccountMinutes(Number(e.target.value))} className="mt-1.5 w-full rounded-lg border border-[var(--line)] px-3 py-2.5 text-sm" /></label><label className="text-xs font-semibold text-slate-600">Begründung<input value={accountReason} onChange={(e)=>setAccountReason(e.target.value)} minLength={5} maxLength={500} className="mt-1.5 w-full rounded-lg border border-[var(--line)] px-3 py-2.5 text-sm" /></label><button onClick={()=>void adjustAccount()} disabled={busy || !Number.isSafeInteger(accountMinutes) || accountMinutes===0 || accountReason.trim().length<5} className="rounded-lg bg-[#102b4b] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-40">Saldo speichern</button></div></section>
          <section className="mt-5 overflow-hidden rounded-xl border border-[var(--line)] bg-white shadow-sm">
            <div className="border-b border-[var(--line)] px-5 py-3"><label className="text-xs font-semibold text-slate-600">Arbeitstag löschen<input type="date" value={selectedDate} onChange={(e)=>setSelectedDate(e.target.value)} className="ml-3 rounded-lg border border-[var(--line)] px-2 py-1 text-sm" /></label>{selectedDate && <button disabled={busy} onClick={()=>void deleteDay(selectedDate)} className="ml-3 text-xs font-semibold text-rose-700 underline">Diesen Tag endgültig löschen</button>}</div>
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] px-5 py-4"><div><h2 className="font-bold text-slate-800">Tagesjournal</h2><p className="mt-1 text-xs text-slate-400">{data.days.length} erfasste Tage · {displayDate(data.from)} bis {displayDate(data.to)}</p></div><span className="rounded-full bg-slate-100 px-3 py-1 text-[10px] font-semibold text-slate-500">Alle Angaben in hh:mm</span></div>
            {data.days.length ? <div className="overflow-x-auto"><table className="w-full min-w-[690px] text-left text-sm"><thead className="bg-[#f7f9fb] text-[10px] uppercase tracking-wider text-slate-500"><tr><th className="px-5 py-3 font-bold">Datum</th><th className="px-4 py-3 font-bold">Ist</th><th className="px-4 py-3 font-bold">Soll</th><th className="px-4 py-3 font-bold">Tagessaldo</th><th className="px-4 py-3 font-bold">Status</th><th className="px-5 py-3 text-right font-bold">Aktion</th></tr></thead><tbody>{data.days.map((day) => <tr key={day.local_date} className="border-t border-slate-100 transition hover:bg-slate-50/70"><td className="px-5 py-3.5 font-semibold text-slate-700">{displayDate(day.local_date)}</td><td className="px-4 py-3.5 font-medium tabular-nums text-slate-700">{hours(day.actualMinutes)}</td><td className="px-4 py-3.5 tabular-nums text-slate-500">{hours(day.targetMinutes)}</td><td className={"px-4 py-3.5 font-semibold tabular-nums " + (day.ledgerMinutes < 0 ? "text-rose-600" : "text-emerald-700")}>{hours(day.ledgerMinutes)}</td><td className="px-4 py-3.5"><span className={"inline-flex rounded-full px-2.5 py-1 text-[10px] font-semibold " + (day.status === "closed" ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700")}>{day.status === "closed" ? "Abgeschlossen" : "Offen"}</span></td><td className="px-5 py-3.5 text-right">{day.status === "closed" ? <button onClick={() => { setSelectedDate(day.local_date); setCorrectedBalance(day.ledgerMinutes); setReason(""); }} className="text-xs font-semibold text-blue-700 hover:underline">Korrigieren</button> : <button disabled={busy} onClick={() => void closeDay(day.local_date)} className="text-xs font-semibold text-blue-700 hover:underline disabled:opacity-40">Abschließen</button>}</td></tr>)}</tbody></table></div> : <div className="px-5 py-12 text-center"><p className="font-semibold text-slate-700">Keine Buchungen in diesem Zeitraum</p><p className="mt-1 text-xs text-slate-400">Passe den Zeitraum an oder erfasse zuerst Arbeitszeiten.</p></div>}
          </section>

          {selectedDate && <section className="mt-5 rounded-xl border border-blue-100 bg-white p-5 shadow-sm"><div className="flex items-start justify-between gap-4"><div><p className="text-[10px] font-extrabold tracking-[.15em] text-blue-600">JOURNAL-KORREKTUR</p><h2 className="mt-1 text-lg font-bold text-slate-800">{displayDate(selectedDate)}</h2></div><button onClick={() => setSelectedDate("")} className="text-sm text-slate-400 hover:text-slate-700">Schließen ×</button></div><p className="mt-2 max-w-2xl text-xs leading-5 text-slate-500">Der gewünschte endgültige Tagessaldo wird als neue Journalbuchung angefügt. Bereits vorhandene Buchungen bleiben unverändert und nachvollziehbar.</p><div className="mt-4 grid gap-3 sm:grid-cols-2"><label className="text-xs font-semibold text-slate-600">Neuer Saldo in Minuten<input type="number" step="1" value={correctedBalance} onChange={(e) => setCorrectedBalance(Number(e.target.value))} className="mt-1.5 w-full rounded-lg border border-[var(--line)] px-3 py-2.5 text-sm" /></label><label className="text-xs font-semibold text-slate-600">Begründung<input value={reason} onChange={(e) => setReason(e.target.value)} minLength={5} maxLength={500} placeholder="Warum ist die Korrektur erforderlich?" className="mt-1.5 w-full rounded-lg border border-[var(--line)] px-3 py-2.5 text-sm" /></label></div><button onClick={() => void correct()} disabled={busy || reason.trim().length < 5 || !Number.isSafeInteger(correctedBalance)} className="mt-4 rounded-lg bg-[#102b4b] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-40">{busy ? "Wird gespeichert …" : "Korrektur verbindlich speichern"}</button></section>}
        </>}

        {message && <p role="status" className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">{message}</p>}
        <footer className="mt-8 border-t border-[var(--line)] pt-4 text-[10px] text-slate-400">Zeitlotse · Das Journal bleibt nachvollziehbar. Korrekturen überschreiben keine historischen Einträge.</footer>
      </div>
    </main>
  );
}
