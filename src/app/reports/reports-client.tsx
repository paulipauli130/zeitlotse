"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";

type Day = { local_date: string; targetMinutes: number; actualMinutes: number; balanceMinutes: number; ledgerMinutes: number; status: string };
type Summary = { from: string; to: string; days: Day[]; totals: { targetMinutes: number; actualMinutes: number; balanceMinutes: number }; lifetimeBalanceMinutes: number };

function hours(minutes: number) {
  const sign = minutes < 0 ? "−" : "";
  const n = Math.abs(minutes);
  return sign + Math.floor(n / 60) + ":" + String(n % 60).padStart(2, "0");
}

export function ReportsClient() {
  const now = new Date();
  const [from, setFrom] = useState(new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0,10));
  const [to, setTo] = useState(now.toISOString().slice(0,10));
  const [data, setData] = useState<Summary | null>(null);
  const [selectedDate, setSelectedDate] = useState("");
  const [correctedBalance, setCorrectedBalance] = useState(0);
  const [reason, setReason] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    const response = await fetch("/api/v1/summary?from=" + from + "&to=" + to, { cache: "no-store" });
    const body = await response.json() as Summary & { error?: string };
    if (!response.ok) throw new Error(body.error || "Auswertung konnte nicht geladen werden.");
    setData(body);
  }, [from, to]);
  useEffect(() => { void Promise.resolve().then(() => load()).catch((e: unknown) => setMessage(e instanceof Error ? e.message : "Fehler")); }, [load]);

  async function closeDay(localDate: string) {
    setMessage("");
    const response = await fetch("/api/v1/workdays/close", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ localDate }) });
    const body = await response.json() as { error?: string };
    if (!response.ok) { setMessage(body.error || "Tagesabschluss fehlgeschlagen."); return; }
    setMessage("Arbeitstag " + localDate + " abgeschlossen.");
    await load();
  }

  async function correct() {
    setMessage("");
    const response = await fetch("/api/v1/corrections", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ localDate: selectedDate, correctedBalanceMinutes: correctedBalance, reason }),
    });
    const body = await response.json() as { error?: string };
    if (!response.ok) { setMessage(body.error || "Korrektur fehlgeschlagen."); return; }
    setMessage("Korrektur wurde unveränderlich im Gleitzeitjournal ergänzt.");
    setReason("");
    await load();
  }

  return (
    <main className="mx-auto min-h-screen max-w-5xl px-4 py-8 sm:px-8">
      <Link href="/" className="text-sm font-semibold text-[var(--brand)] underline">← Dashboard</Link>
      <h1 className="mt-8 text-3xl font-bold">Auswertungen</h1>
      <div className="mt-5 grid gap-3 sm:grid-cols-3">
        <label className="text-sm">Von<input type="date" value={from} onChange={(e)=>setFrom(e.target.value)} className="mt-1 w-full rounded-xl border border-[var(--line)] bg-white px-3 py-2"/></label>
        <label className="text-sm">Bis<input type="date" value={to} onChange={(e)=>setTo(e.target.value)} className="mt-1 w-full rounded-xl border border-[var(--line)] bg-white px-3 py-2"/></label>
        <button onClick={()=>void load().catch((e:unknown)=>setMessage(e instanceof Error?e.message:"Fehler"))} className="self-end rounded-xl bg-[var(--brand)] px-4 py-3 font-semibold text-white">Zeitraum laden</button>
      </div>
      {data && <>
        <section className="mt-6 grid gap-3 sm:grid-cols-3">
          <article className="rounded-2xl border border-[var(--line)] bg-white p-5"><p className="text-sm text-[var(--muted)]">Ist-Zeit</p><p className="mt-2 text-2xl font-bold">{hours(data.totals.actualMinutes)} h</p></article>
          <article className="rounded-2xl border border-[var(--line)] bg-white p-5"><p className="text-sm text-[var(--muted)]">Soll-Zeit</p><p className="mt-2 text-2xl font-bold">{hours(data.totals.targetMinutes)} h</p></article>
          <article className="rounded-2xl border border-[var(--line)] bg-white p-5"><p className="text-sm text-[var(--muted)]">Gleitzeitsaldo gesamt</p><p className="mt-2 text-2xl font-bold">{hours(data.lifetimeBalanceMinutes)} h</p></article>
        </section>
        <section className="mt-6 overflow-hidden rounded-2xl border border-[var(--line)] bg-white">
          <h2 className="p-5 font-bold">Tagesübersicht</h2>
          <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead className="bg-slate-50"><tr><th className="px-4 py-3">Datum</th><th className="px-4 py-3">Ist</th><th className="px-4 py-3">Soll</th><th className="px-4 py-3">Saldo</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Aktion</th></tr></thead><tbody>{data.days.map((day)=><tr key={day.local_date} className="border-t border-[var(--line)]"><td className="px-4 py-3">{day.local_date}</td><td className="px-4 py-3 tabular-nums">{hours(day.actualMinutes)}</td><td className="px-4 py-3 tabular-nums">{hours(day.targetMinutes)}</td><td className="px-4 py-3 tabular-nums">{hours(day.ledgerMinutes)}</td><td className="px-4 py-3">{day.status === "closed" ? "Abgeschlossen" : "Offen"}</td><td className="px-4 py-3">{day.status === "closed" ? <button onClick={()=>{setSelectedDate(day.local_date);setCorrectedBalance(day.ledgerMinutes);}} className="text-[var(--brand)] underline">Korrigieren</button> : <button onClick={()=>void closeDay(day.local_date)} className="text-[var(--brand)] underline">Abschließen</button>}</td></tr>)}</tbody></table></div>
        </section>
        {selectedDate && <section className="mt-6 rounded-2xl border border-[var(--line)] bg-white p-5"><h2 className="font-bold">Gleitzeitkorrektur · {selectedDate}</h2><p className="mt-1 text-sm text-[var(--muted)]">Gib den gewünschten endgültigen Tagessaldo in Minuten an. Die Differenz wird als neue Journalbuchung angefügt; alte Buchungen bleiben erhalten.</p><label className="mt-4 block text-sm">Neuer Saldo (Minuten)<input type="number" value={correctedBalance} onChange={(e)=>setCorrectedBalance(Number(e.target.value))} className="mt-1 w-full rounded-xl border border-[var(--line)] px-3 py-3"/></label><label className="mt-3 block text-sm">Begründung<textarea value={reason} onChange={(e)=>setReason(e.target.value)} rows={3} className="mt-1 w-full rounded-xl border border-[var(--line)] px-3 py-3"/></label><div className="mt-3 flex gap-3"><button onClick={()=>void correct()} disabled={reason.trim().length<5} className="rounded-xl bg-[var(--brand)] px-4 py-3 font-semibold text-white disabled:opacity-50">Korrektur speichern</button><button onClick={()=>setSelectedDate("")} className="rounded-xl border border-[var(--line)] px-4 py-3">Abbrechen</button></div></section>}
      </>}
      {message && <p role="status" className="mt-4 rounded-xl bg-slate-50 p-4 text-sm">{message}</p>}
    </main>
  );
}
