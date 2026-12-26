"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useHours, useTimeFormat } from "@/components/time-format";
import { useAccount } from "@/components/account";
import { errorText } from "@/lib/api-client";
import { formatCalendarDate, formatDays } from "@/lib/format";
import type { YearFigures, YearSummary } from "../types";

const monthName = (month: string) => new Intl.DateTimeFormat("de-DE", { month: "long", timeZone: "UTC" }).format(new Date(month + "-01T00:00:00Z"));
const yearButton = "rounded-lg border border-[var(--line)] bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 disabled:opacity-40";

export function YearClient({ currentYear }: { currentYear: number }) {
  const { api, employer } = useAccount();
  const hours = useHours();
  const timeFormat = useTimeFormat();
  const [year, setYear] = useState(currentYear);
  const [data, setData] = useState<YearSummary | null>(null);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let current = true;
    api<YearSummary>("/api/v1/summary/year?year=" + year).then(
      (loaded) => { if (current) { setData(loaded); setMessage(""); } },
      (error: unknown) => { if (current) { setData(null); setMessage(errorText(error)); } },
    );
    // A slow answer for another year must not replace the chosen one.
    return () => { current = false; };
  }, [api, year]);

  const cells = (figures: YearFigures) => <>
    <td className="px-4 py-3 text-right tabular-nums">{hours(figures.actualMinutes)}</td>
    <td className="px-4 py-3 text-right tabular-nums">{hours(figures.targetMinutes)}</td>
    <td className={"px-4 py-3 text-right font-semibold tabular-nums " + (figures.balanceMinutes < 0 ? "text-rose-600" : "text-emerald-700")}>{hours(figures.balanceMinutes)}</td>
    {[figures.vacationDays, figures.sickDays, figures.schoolDays].map((days, index) => <td key={index} className="px-4 py-3 text-right tabular-nums">{days ? formatDays(days) : "–"}</td>)}
  </>;

  return (
    <main>
      <div className="zeit-content">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div><h1>Jahresübersicht {year}</h1>{!employer && <p className="mt-1 text-sm text-[var(--muted)]"><Link href="/reports" className="underline">← Zum Tagesjournal</Link></p>}</div>
          <div role="group" aria-label="Jahr wählen" className="flex gap-2">
            <button onClick={() => setYear(year - 1)} disabled={year <= 2000} className={yearButton}>← {year - 1}</button>
            <button onClick={() => setYear(year + 1)} disabled={year >= currentYear} className={yearButton}>{year + 1} →</button>
          </div>
        </header>
        {data?.year === year ? <>
          <section className="mt-6 overflow-hidden rounded-2xl border border-[var(--line)] bg-white shadow-sm">
            <div className="overflow-x-auto"><table className="w-full min-w-[690px] text-left text-sm">
              <caption className="px-5 py-4 text-left text-xs text-[var(--muted)]">Bis {formatCalendarDate(data.to)} · {timeFormat === "decimal" ? "Dauern in Dezimalstunden" : "Dauern in hh:mm"}</caption>
              <thead className="bg-slate-50 text-xs uppercase tracking-wider text-slate-500"><tr>
                <th scope="col" className="px-5 py-3 font-bold">Monat</th>{["Ist", "Soll", "Gleitzeitsaldo", "Urlaub", "Krank", "Schule"].map((name) => <th key={name} scope="col" className="px-4 py-3 text-right font-bold">{name}</th>)}
              </tr></thead>
              <tbody>{data.months.map((month) => <tr key={month.month} className="border-t border-slate-100"><th scope="row" className="px-5 py-3 font-semibold text-slate-700">{monthName(month.month)}</th>{cells(month)}</tr>)}</tbody>
              <tfoot><tr className="border-t-2 border-[var(--line)] font-bold"><th scope="row" className="px-5 py-3">Jahr {data.year}</th>{cells(data.totals)}</tr></tfoot>
            </table></div>
          </section>
          <section aria-label="Jahressumme" className="mt-5 grid gap-3 sm:grid-cols-3">
            {[["Überstundensaldo", hours(data.totals.balanceMinutes) + " h"], ["Verbrauchter Urlaub", formatDays(data.totals.vacationDays) + " Tage"], ["Krankheitstage", formatDays(data.totals.sickDays) + " Tage"]].map(([name, value]) =>
              <article key={name} className="rounded-2xl border border-[var(--line)] bg-white p-5"><p className="text-xs font-medium text-slate-500">{name} {data.year}</p><p className="mt-2 text-2xl font-bold tabular-nums">{value}</p></article>)}
          </section>
          <p className="mt-4 text-xs text-[var(--muted)]">Der Saldo enthält nur abgeschlossene Tage. Startsaldo und Anpassungen des Gleitzeitkontos gehören zu keinem Tag und fehlen hier. Gleitzeitkonto {employer ? "seit Zuordnung" : "gesamt"}: {hours(data.lifetimeBalanceMinutes)} h.</p>
        </> : !message && <p role="status" className="mt-6 text-sm text-[var(--muted)]">Wird geladen …</p>}
        {message && <p role="alert" className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">{message}</p>}
      </div>
    </main>
  );
}
