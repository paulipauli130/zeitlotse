"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { CalendarClient } from "@/app/calendar/calendar-client";
import { ReportsClient } from "@/app/reports/reports-client";
import { YearClient } from "@/app/reports/year/year-client";
import { ScheduleSection } from "@/app/settings/sections/schedule-section";
import { TimeEntrySection } from "@/app/settings/sections/time-entry-section";
import type { Profile, Run } from "@/app/settings/types";
import { EmployeeAccount, useAccount } from "@/components/account";
import { ErrorBox } from "@/components/assistant";
import { entryKinds } from "@/domain/calendar/entries";
import { errorText } from "@/lib/api-client";
import { todayIn } from "@/lib/format";
import { PersonSection } from "./person-section";

const tabs = { reports: "Auswertung", year: "Jahr", calendar: "Kalender", times: "Buchungen", person: "Person und Arbeitszeit" };
type Tab = keyof typeof tabs;

export const EmployeeClient = ({ id }: { id: string }) => <EmployeeAccount id={id}><Employee /></EmployeeAccount>;

function Employee() {
  const { api } = useAccount();
  const [person, setPerson] = useState<Profile | null>(null);
  // Only the open tab loads its data, so the log names what was really looked at.
  const [tab, setTab] = useState<Tab | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => setPerson(await api<Profile>("/api/v1/profile")), [api]);
  useEffect(() => { void Promise.resolve().then(load).catch((error: unknown) => setMessage(errorText(error))); }, [load]);

  const run: Run = async (task) => {
    setBusy(true);
    setMessage("");
    try { setMessage(await task() || "Änderung gespeichert."); }
    catch (error) { setMessage(errorText(error)); }
    finally { setBusy(false); }
  };
  if (!person) return <main className="zeit-settings-page mx-auto max-w-4xl">{message ? <ErrorBox>{message}</ErrorBox> : <p role="status" className="text-sm text-[var(--muted)]">Wird geladen …</p>}</main>;
  const { timezone } = person;
  const props = { timezone, busy, run };

  return (
    <>
      <header className="zeit-settings-page mx-auto max-w-4xl" style={{ paddingBottom: 0 }}>
        <p className="text-sm"><Link href="/employer" className="text-[var(--brand)] underline">← Alle Mitarbeitenden</Link></p>
        <p className="mt-2 text-2xl font-bold">{person.name}</p>
        <div role="group" aria-label="Bereich wählen" className="mt-3 flex flex-wrap gap-2">
          {(Object.keys(tabs) as Tab[]).map((key) => <button key={key} aria-pressed={tab === key} onClick={() => { setTab(key); setMessage(""); }} className={"rounded-lg border px-3 py-2 text-sm font-semibold " + (tab === key ? "border-[var(--brand)] text-[var(--brand)]" : "border-[var(--line)]")}>{tabs[key]}</button>)}
        </div>
        {!tab && <p className="mt-6 text-sm text-[var(--muted)]">Wähle einen Bereich. Erst dann werden die Daten geladen und der Zugriff protokolliert.</p>}
      </header>
      {message && <p role="status" className="sticky top-2 z-10 mx-10 mt-4 rounded-xl border border-[var(--line)] bg-slate-50 p-3 text-sm shadow-sm">{message}</p>}
      {tab === "reports" && <ReportsClient timezone={timezone} />}
      {tab === "year" && <YearClient currentYear={Number(todayIn(timezone).slice(0, 4))} />}
      {tab === "calendar" && <CalendarClient timezone={timezone} federalState={person.federal_state} offered={[...entryKinds]} />}
      {tab === "times" && <main className="zeit-settings-page mx-auto max-w-4xl"><TimeEntrySection {...props} /></main>}
      {tab === "person" && <main className="zeit-settings-page mx-auto max-w-4xl"><PersonSection {...props} person={person} onSaved={load} /><ScheduleSection {...props} /></main>}
    </>
  );
}
