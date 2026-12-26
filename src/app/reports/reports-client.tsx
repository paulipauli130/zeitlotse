"use client";

import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { errorText, saveFile } from "@/lib/api-client";
import { addMonths } from "@/domain/calendar/entries";
import { addDays } from "@/domain/time/calendar";
import { formatCalendarDate, parseSignedHours, todayIn } from "@/lib/format";
import { AccountAdjustments } from "./account-adjustments";
import { buildCsv, statusLabels } from "./csv";
import { useAccount } from "@/components/account";
import { DayNote } from "@/components/day-note";
import { LabourHints } from "@/components/labour-hints";
import { useHours, useTimeFormat } from "@/components/time-format";
import type { Day, Summary } from "./types";

const MAX_BALANCE = 599_999;

const statusClasses: Record<Day["status"], string> = {
  closed: "bg-emerald-50 text-emerald-700",
  open: "bg-amber-50 text-amber-700",
  missing: "bg-rose-50 text-rose-700",
  note: "bg-slate-100 text-slate-500",
};

export function ReportsClient({ timezone }: { timezone: string }) {
  const { api, download, employer, managedBy } = useAccount();
  const hours = useHours();
  const timeFormat = useTimeFormat();
  const [to, setTo] = useState(() => todayIn(timezone));
  const [from, setFrom] = useState(() => to.slice(0, 7) + "-01");
  const [data, setData] = useState<Summary | null>(null);
  const [correctionDate, setCorrectionDate] = useState("");
  const [correctedBalance, setCorrectedBalance] = useState("");
  const [noteDate, setNoteDate] = useState("");
  const [reason, setReason] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const latestLoad = useRef(0);
  const correctedMinutes = parseSignedHours(correctedBalance, MAX_BALANCE);
  const correctionValid = correctedMinutes !== null && reason.trim().length >= 5;

  const load = useCallback(async () => {
    if (!from || !to || to < from) throw new Error("Bitte wähle einen gültigen Zeitraum.");
    const request = ++latestLoad.current;
    setLoading(true);
    try {
      const loaded = await api<Summary>("/api/v1/summary?from=" + from + "&to=" + to);
      // A slow answer for an earlier period must not replace the newer one.
      if (request === latestLoad.current) setData(loaded);
    } finally { if (request === latestLoad.current) setLoading(false); }
  }, [api, from, to]);

  const reload = useCallback(() => load().catch((error: unknown) => setMessage(errorText(error))), [load]);
  useEffect(() => { void Promise.resolve().then(reload); }, [reload]);

  async function run(task: () => Promise<string>) {
    setBusy(true);
    setMessage("");
    try {
      setMessage(await task());
      await load();
    } catch (error) {
      setMessage(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  function closeDay(day: Day) {
    const note = day.status === "missing" ? " Für diesen Tag ist nichts erfasst, die volle Sollzeit wird abgezogen." : "";
    if (!window.confirm("Arbeitstag " + formatCalendarDate(day.local_date) + " abschließen?" + note + " Danach sind normale Zeitbuchungen für diesen Tag gesperrt.")) return;
    void run(async () => {
      await api("/api/v1/workdays/close", { method: "POST", body: { localDate: day.local_date } });
      return "Arbeitstag " + formatCalendarDate(day.local_date) + " wurde abgeschlossen.";
    });
  }

  function deleteDay(day: Day) {
    if (!window.confirm("Arbeitstag " + formatCalendarDate(day.local_date) + " löschen? Zeitbuchungen" + (employer ? "" : ", Notiz") + " und ein Berufsschultag dieses Tages werden entfernt, eine mehrtägige Abwesenheit wird um diesen Tag gekürzt. Ein bereits gebuchter Saldo wird mit einer Gegenbuchung ausgeglichen.")) return;
    void run(async () => {
      const result = await api<{ reopenedDates: string[]; remainingWork: boolean }>("/api/v1/workdays", { method: "DELETE", body: { localDate: day.local_date } });
      if (correctionDate === day.local_date) setCorrectionDate("");
      return "Arbeitstag wurde gelöscht." + (result.remainingWork ? " Die Zeit nach Mitternacht aus einer Buchung vom Vortag bleibt stehen; lösche dafür den Vortag." : "") + (result.reopenedDates.length ? " Wieder geöffnet, weil eine Buchung bis dorthin reichte: " + result.reopenedDates.map(formatCalendarDate).join(", ") + "." : "");
    });
  }

  function correct() {
    void run(async () => {
      await api("/api/v1/corrections", { method: "POST", body: { localDate: correctionDate, correctedBalanceMinutes: correctedMinutes, reason: reason.trim() } });
      setReason("");
      setCorrectionDate("");
      return "Korrektur wurde unveränderlich im Gleitzeitjournal ergänzt.";
    });
  }

  function exportCsv() {
    if (!data) return;
    saveFile(new Blob([buildCsv(data, timeFormat)], { type: "text/csv;charset=utf-8" }), "zeitlotse-auswertung-" + data.from + "-bis-" + data.to + ".csv");
  }

  async function exportPdf() {
    if (!data) return;
    setBusy(true);
    setMessage("");
    try { await download("/api/v1/summary/pdf?from=" + data.from + "&to=" + data.to, "arbeitszeitnachweis.pdf"); }
    catch (error) { setMessage(errorText(error)); }
    finally { setBusy(false); }
  }

  function showMonth(offset: number) {
    const today = todayIn(timezone);
    const month = addMonths(today.slice(0, 7), offset);
    setFrom(month + "-01");
    setTo(offset ? addDays(addMonths(month, 1) + "-01", -1) : today);
  }

  return (
    <main>
      <div className="zeit-content">
        <header className="flex flex-wrap items-center justify-between gap-4 ">
          <div><h1>Auswertungen</h1><p className="mt-1 text-sm text-[var(--muted)]">{employer ? "Arbeitszeit" : "Deine Arbeitszeit"}, nachvollziehbar bis auf die Minute.</p></div>
          <div className="flex flex-wrap gap-2">{!employer && <><Link href="/reports/year" className="rounded-lg border border-[var(--line)] bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-sm transition hover:border-blue-200 hover:text-blue-700">Jahresübersicht</Link><Link href="/diagnostics" className="rounded-lg border border-[var(--line)] bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-sm transition hover:border-blue-200 hover:text-blue-700">Fehlerbericht</Link></>}<button onClick={exportCsv} disabled={!data || data.days.length === 0} className="rounded-lg border border-[var(--line)] bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-sm transition hover:border-blue-200 hover:text-blue-700 disabled:opacity-40">CSV exportieren ↓</button><button onClick={() => void exportPdf()} disabled={!data || busy} className="rounded-lg bg-[var(--action)] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[var(--action-hover)] disabled:opacity-40">PDF zum Ausdrucken ↓</button></div>
        </header>

        <section className="mt-6 rounded-2xl border border-[var(--line)] bg-white p-4 shadow-sm sm:p-5">
          <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
            <label className="text-xs font-semibold text-slate-600">Von<input type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} className="mt-1.5 w-full rounded-lg border border-[var(--line)] bg-white px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-50" /></label>
            <label className="text-xs font-semibold text-slate-600">Bis<input type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} className="mt-1.5 w-full rounded-lg border border-[var(--line)] bg-white px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-50" /></label>
            <button onClick={() => void reload()} disabled={loading || !from || !to || to < from} className="rounded-lg bg-[var(--action)] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[var(--action-hover)] disabled:opacity-50">{loading ? "Lädt …" : "Zeitraum anzeigen"}</button>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs font-semibold">
            <button onClick={() => showMonth(0)} className="rounded-full border border-[var(--line)] px-3 py-1.5">Dieser Monat</button>
            <button onClick={() => showMonth(-1)} className="rounded-full border border-[var(--line)] px-3 py-1.5">Letzter Monat</button>
            <span className="font-normal text-[var(--muted)]">Arbeitgeber, Personal- und Zeitausweisnummer für das PDF stehen {employer ? <>unter „Person und Arbeitszeit“</> : <>in den <Link href="/settings#report-details" className="underline">Einstellungen</Link></>}.</span>
          </div>
        </section>

        {data && <>
          <section className="mt-5 grid gap-3 sm:grid-cols-3">
            <article className="rounded-2xl border border-[var(--line)] bg-white p-5"><p className="text-xs font-medium text-slate-500">Erfasste Ist-Zeit</p><p className="mt-2 text-3xl font-bold tracking-tight tabular-nums">{hours(data.totals.actualMinutes)} <span className="text-sm font-medium text-slate-400">h</span></p><p className="mt-1 text-xs text-slate-400">Im ausgewählten Zeitraum</p></article>
            <article className="rounded-2xl border border-[var(--line)] bg-white p-5"><p className="text-xs font-medium text-slate-500">Vorgesehene Soll-Zeit</p><p className="mt-2 text-3xl font-bold tracking-tight tabular-nums">{hours(data.totals.targetMinutes)} <span className="text-sm font-medium text-slate-400">h</span></p><p className="mt-1 text-xs text-slate-400">Aus den gültigen Arbeitszeitmodellen</p></article>
            <article className="rounded-2xl border border-transparent bg-linear-135 from-[#0f2f57] to-[#1763ae] p-5 text-white"><p className="text-xs font-medium text-blue-200">{employer ? "Gleitzeitkonto seit Zuordnung" : "Gleitzeitkonto gesamt"}</p><p className="mt-2 text-3xl font-bold tracking-tight tabular-nums">{hours(data.lifetimeBalanceMinutes)} <span className="text-sm font-medium text-blue-200">h</span></p><p className="mt-1 text-xs text-blue-200">Fortlaufender Journal-Saldo</p></article>
          </section>

          <LabourHints hints={data.hints} />
          <AccountAdjustments timezone={timezone} onChanged={load} onMessage={setMessage} />
          <section className="mt-5 overflow-hidden rounded-2xl border border-[var(--line)] bg-white shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] px-5 py-4"><div><h2 className="font-bold text-slate-800">Tagesjournal</h2><p className="mt-1 text-xs text-slate-400">{data.days.length} Tage · {formatCalendarDate(data.from)} bis {formatCalendarDate(data.to)}</p></div><span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-500">{timeFormat === "decimal" ? "Alle Angaben in Dezimalstunden" : "Alle Angaben in hh:mm"}</span></div>
            {data.days.length ? <div className="overflow-x-auto"><table className="w-full min-w-[690px] text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wider text-slate-500"><tr>
                <th className="px-5 py-3 font-bold">Datum</th><th className="px-4 py-3 font-bold">Ist</th><th className="px-4 py-3 font-bold">Soll</th><th className="px-4 py-3 font-bold">Tagessaldo</th><th className="px-4 py-3 font-bold">Status</th><th className="px-5 py-3 text-right font-bold">Aktion</th>
              </tr></thead>
              <tbody>{data.days.map((day) => <Fragment key={day.local_date}><tr className="border-t border-slate-100 transition hover:bg-slate-50/70">
                <td className="px-5 py-3.5 font-semibold text-slate-700">{formatCalendarDate(day.local_date)}{day.note && <span className="block max-w-56 text-xs font-normal text-[var(--muted)]">{day.note}</span>}</td>
                <td className="px-4 py-3.5 font-medium tabular-nums text-slate-700">{hours(day.actualMinutes)}</td>
                <td className="px-4 py-3.5 tabular-nums text-slate-500">{day.status === "note" ? "–" : day.targetMinutes === null ? "Kein Modell" : hours(day.targetMinutes)}</td>
                <td className={"px-4 py-3.5 font-semibold tabular-nums " + (day.status !== "closed" ? "text-slate-400" : day.ledgerMinutes < 0 ? "text-rose-600" : "text-emerald-700")}>{day.status === "closed" ? hours(day.ledgerMinutes) : "–"}</td>
                <td className="px-4 py-3.5"><span className={"inline-flex rounded-full px-2.5 py-1 text-xs font-semibold " + statusClasses[day.status]}>{statusLabels[day.status]}</span></td>
                <td className="px-5 py-3.5 text-right"><span className="flex justify-end gap-4 text-xs font-semibold">
                  {!employer && <button aria-expanded={noteDate === day.local_date} onClick={() => setNoteDate(noteDate === day.local_date ? "" : day.local_date)} className="text-blue-700 hover:underline">Notiz</button>}
                  {!managedBy && <>{day.status === "closed"
                    ? <button onClick={() => { setCorrectionDate(day.local_date); setCorrectedBalance(hours(day.ledgerMinutes)); setReason(""); }} className="text-blue-700 hover:underline">Korrigieren</button>
                    : day.status !== "note" && day.local_date <= data.today && <button disabled={busy} onClick={() => closeDay(day)} className="text-blue-700 hover:underline disabled:opacity-40">Abschließen</button>}
                  {day.status !== "missing" && day.status !== "note" && <button disabled={busy} onClick={() => deleteDay(day)} className="text-rose-700 hover:underline disabled:opacity-40">Löschen</button>}</>}
                </span></td>
              </tr>
              {noteDate === day.local_date && <tr><td colSpan={6} className="px-5 pb-4"><div className="sticky left-5 w-[min(28rem,calc(100vw-5rem))]"><DayNote key={day.local_date} localDate={day.local_date} note={day.note} onSaved={() => void reload()} /></div></td></tr>}
              </Fragment>)}</tbody>
            </table></div> : <div className="px-5 py-12 text-center"><p className="font-semibold text-slate-700">Keine Buchungen in diesem Zeitraum</p><p className="mt-1 text-xs text-slate-400">Passe den Zeitraum an oder erfasse zuerst Arbeitszeiten.</p></div>}
          </section>

          {correctionDate && <section className="mt-5 rounded-2xl border border-blue-100 bg-white p-5 shadow-sm"><div className="flex items-start justify-between gap-4"><div><p className="text-xs font-extrabold tracking-[.15em] text-blue-600">JOURNAL-KORREKTUR</p><h2 className="mt-1 text-lg font-bold text-slate-800">{formatCalendarDate(correctionDate)}</h2></div><button onClick={() => setCorrectionDate("")} className="text-sm text-slate-400 hover:text-slate-700">Schließen ×</button></div><p className="mt-2 max-w-2xl text-xs leading-5 text-slate-500">Der gewünschte endgültige Tagessaldo wird als neue Journalbuchung angefügt. Bereits vorhandene Buchungen bleiben unverändert und nachvollziehbar.</p><div className="mt-4 grid gap-3 sm:grid-cols-2"><label className="text-xs font-semibold text-slate-600">Neuer Saldo in Stunden, z. B. -1:30<input value={correctedBalance} onChange={(e) => setCorrectedBalance(e.target.value)} className="mt-1.5 w-full rounded-lg border border-[var(--line)] px-3 py-2.5 text-sm" /></label><label className="text-xs font-semibold text-slate-600">Begründung<input value={reason} onChange={(e) => setReason(e.target.value)} minLength={5} maxLength={500} placeholder="Warum ist die Korrektur erforderlich?" className="mt-1.5 w-full rounded-lg border border-[var(--line)] px-3 py-2.5 text-sm" /></label></div><button onClick={correct} disabled={busy || !correctionValid} className="mt-4 rounded-lg bg-[var(--action)] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-40">{busy ? "Wird gespeichert …" : "Korrektur verbindlich speichern"}</button></section>}
        </>}

        {message && <p role="status" className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">{message}</p>}
        <footer className="mt-8 border-t border-[var(--line)] pt-4 text-xs text-slate-400">Zeitlotse · Das Journal bleibt nachvollziehbar: Korrekturen und gelöschte Tage erscheinen als zusätzliche Buchungen.</footer>
      </div>
    </main>
  );
}
