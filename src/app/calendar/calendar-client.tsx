"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useHours } from "@/components/time-format";
import type { Run } from "@/app/settings/types";
import { deleteLink, Disclosure, editLink, Hint, listClass, reopenedText, rowClass, Section } from "@/app/settings/ui";
import { countsAsWorkday } from "@/domain/calendar/count";
import { addMonths, eachDay, entryKinds, kindLabels, type EntryKind } from "@/domain/calendar/entries";
import { addDays } from "@/domain/time/calendar";
import { useAccount } from "@/components/account";
import { errorText } from "@/lib/api-client";
import { formatCalendarDate, formatDays, parseDuration, todayIn } from "@/lib/format";
import { CalendarImport } from "./calendar-import";
import { emptyForm, EntryForm, isHalfDay, type FormValues } from "./entry-form";
import { HolidayImport } from "./holiday-import";
import { MonthGrid } from "./month-grid";
import { SchoolTemplates } from "./school-templates";
import { VacationAccount } from "./vacation-account";
import type { CalendarData, CalendarEntry, Period } from "./types";

const monthTitle = (month: string) => new Intl.DateTimeFormat("de-DE", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(month + "-01T00:00:00Z"));
const periodText = ({ startsOn, endsOn }: Period) => formatCalendarDate(startsOn) + (endsOn === startsOn ? "" : " – " + formatCalendarDate(endsOn));
const statusText: Record<string, string> = { cancelled: "ausgefallen", scheduled: "geplant", attended: "besucht" };
const navButton = "rounded-lg border border-[var(--line)] px-3 py-2 font-semibold";

export function CalendarClient({ timezone, federalState, offered }: { timezone: string; federalState: string | null; offered: EntryKind[] }) {
  const hours = useHours();
  const { api, employer, managedBy } = useAccount();
  const [today] = useState(() => todayIn(timezone));
  const [month, setMonth] = useState(today.slice(0, 7));
  const [data, setData] = useState<CalendarData>({ entries: [], days: [] });
  const [period, setPeriod] = useState<Period>({ startsOn: today, endsOn: today });
  // Set after the first tap, so that a second tap on a later day completes the period.
  const [firstTap, setFirstTap] = useState<string | null>(null);
  const [values, setValues] = useState<FormValues>(() => ({ ...emptyForm, kind: offered[0], credit: hours(480), counted: hours(0) }));
  const [editing, setEditing] = useState<CalendarEntry | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const formRef = useRef<HTMLDivElement>(null);
  // One key per set of values: pressing the button again after a lost response does not book twice.
  const requestRef = useRef({ content: "", key: "" });
  const latestLoad = useRef(0);
  const year = month.slice(0, 4);

  const load = useCallback(async () => {
    // A week on either side covers the neighbouring days shown in January and December.
    const request = ++latestLoad.current;
    const loaded = await api<CalendarData>("/api/v1/calendar?from=" + addDays(year + "-01-01", -7) + "&to=" + addDays(year + "-12-31", 7));
    // A slow answer for a year that is no longer shown must not replace the newer one.
    if (request === latestLoad.current) setData(loaded);
  }, [api, year]);
  useEffect(() => { void Promise.resolve().then(load).catch((error: unknown) => setMessage(errorText(error))); }, [load]);

  const run: Run = async (task) => {
    setBusy(true);
    setMessage("");
    try { setMessage(await task() || "Änderung gespeichert."); }
    catch (error) { setMessage(errorText(error)); }
    finally { setBusy(false); }
  };

  const days = useMemo(() => new Map(data.days.map((day) => [day.date, day])), [data]);
  const [byDate, standby] = useMemo(() => {
    const maps = [new Map<string, CalendarEntry>(), new Map<string, CalendarEntry>()];
    for (const entry of data.entries) {
      if (entry.status === "cancelled") continue;
      for (const date of eachDay(entry.startsOn, entry.endsOn)) maps[entry.kind === "standby" ? 1 : 0].set(date, entry);
    }
    return maps;
  }, [data]);
  const totals = useMemo(() => {
    const counts = new Map<EntryKind, number>();
    for (const [date, entry] of [...byDate, ...standby]) {
      if (date.startsWith(year) && countsAsWorkday(entry.kind, date, days.get(date)?.targetMinutes ?? null)) counts.set(entry.kind, (counts.get(entry.kind) ?? 0) + (entry.halfDay ? 0.5 : 1));
    }
    return counts;
  }, [byDate, standby, days, year]);
  const standbyMinutes = [...standby].reduce((sum, [date, entry]) => sum + (date.startsWith(year) ? entry.durationMinutes ?? 0 : 0), 0);
  const monthEntries = data.entries.filter((entry) => entry.startsOn.slice(0, 7) <= month && entry.endsOn.slice(0, 7) >= month);

  function selectDay(date: string) {
    setMessage("");
    if (firstTap && date > firstTap) {
      setPeriod({ startsOn: firstTap, endsOn: date });
      setFirstTap(null);
      return;
    }
    setPeriod({ startsOn: date, endsOn: date });
    // A tap on an existing entry shows it, and a school day always covers a single date.
    setFirstTap((!editing && byDate.has(date)) || editing?.kind === "school" || editing?.kind === "standby" ? null : date);
  }

  function reset(date: string) {
    setEditing(null);
    setFirstTap(null);
    // An entry of a kind that is no longer offered can be edited, but not chosen for the next one.
    const kind = offered.includes(values.kind) ? values.kind : offered[0];
    setValues({ ...values, kind, description: "", halfDay: false, status: emptyForm.status, ...(kind === "standby" ? {} : { weekdays: emptyForm.weekdays }) });
    setPeriod({ startsOn: date, endsOn: date });
  }

  function edit(entry: CalendarEntry) {
    setEditing(entry);
    setFirstTap(null);
    setPeriod({ startsOn: entry.startsOn, endsOn: entry.endsOn });
    setValues({ ...emptyForm, kind: entry.kind, description: entry.description ?? "", halfDay: entry.halfDay, credit: hours(entry.kind === "school" && entry.status !== "cancelled" ? entry.creditMinutes ?? 480 : 480), duration: hours(entry.durationMinutes ?? 0), counted: hours(entry.creditMinutes ?? 0), status: entry.kind === "school" ? entry.status : "scheduled" });
    formRef.current?.scrollIntoView({ block: "center" });
  }

  const save = () => run(async () => {
    const school = values.kind === "school";
    const description = values.description.trim() || null;
    const duty = values.kind === "standby";
    const creditMinutes = duty ? parseDuration(values.counted) ?? 0 : parseDuration(values.credit) ?? 480;
    const halfDay = isHalfDay(values, period);
    const durationMinutes = parseDuration(values.duration) ?? 0;
    if (editing) {
      if (school) await api("/api/v1/school-days", { method: "PATCH", body: { id: editing.id, localDate: period.startsOn, status: values.status, creditMinutes } });
      else if (duty) await api("/api/v1/standby-days", { method: "PATCH", body: { id: editing.id, localDate: period.startsOn, durationMinutes, creditMinutes, description } });
      else await api("/api/v1/absences", { method: "PATCH", body: { id: editing.id, absenceType: values.kind, ...period, description, halfDay, ...(halfDay || values.kind === "flex_day" || values.kind === "leave_unpaid" || period.startsOn !== period.endsOn ? { partialCreditMinutes: null } : {}) } });
      reset(period.startsOn);
      await load();
      return "Eintrag geändert.";
    }
    const several = period.startsOn !== period.endsOn;
    const body = { kind: values.kind, ...period, ...(school || duty ? { creditMinutes, ...(several ? { weekdays: values.weekdays } : {}) } : {}), ...(school ? {} : { description }), ...(halfDay ? { halfDay } : {}), ...(duty ? { durationMinutes } : {}) };
    const content = JSON.stringify(body);
    if (requestRef.current.content !== content) requestRef.current = { content, key: crypto.randomUUID() };
    const result = await api<{ repeated: boolean; skipped: Array<{ date: string; reason: string }> }>("/api/v1/calendar", { method: "POST", body: { ...body, idempotencyKey: requestRef.current.key } });
    requestRef.current = { content: "", key: "" };
    const text = kindLabels[values.kind] + " eingetragen: " + periodText(period) + ".";
    setMonth(period.startsOn.slice(0, 7));
    reset(period.startsOn);
    await load();
    const closed = result.skipped.filter((day) => day.reason === "closed");
    const taken = result.skipped.filter((day) => day.reason !== "closed");
    return text
      + (taken.length ? " Schon belegt und unverändert: " + taken.map((day) => formatCalendarDate(day.date)).join(", ") + "." : "")
      + (closed.length ? " Bereits abgeschlossen und unverändert: " + closed.map((day) => formatCalendarDate(day.date)).join(", ") + "." : "");
  });

  function remove(entry: CalendarEntry) {
    if (!window.confirm((entry.description || kindLabels[entry.kind]) + " (" + periodText(entry) + ") wirklich löschen? Bereits abgeschlossene Tage werden wieder geöffnet.")) return;
    void run(async () => {
      const result = await api<{ reopenedDates: string[] }>(entry.kind === "school" ? "/api/v1/school-days" : entry.kind === "standby" ? "/api/v1/standby-days" : "/api/v1/absences", { method: "DELETE", body: { id: entry.id } });
      if (editing?.id === entry.id) reset(entry.startsOn);
      await load();
      return "Eintrag gelöscht." + reopenedText(result.reopenedDates);
    });
  }

  return (
    <main className="zeit-settings-page mx-auto max-w-4xl">
      <h1 className="mt-6 text-3xl font-bold">Kalender</h1>
      <Hint>Urlaub, Krankheit, Feiertage, freie Tage, Berufsschule und Bereitschaft an einem Ort.{managedBy && " Eintragen und ändern kann sie nur dein Arbeitgeber."}</Hint>
      {message && <p role="status" className="sticky top-2 z-10 mt-4 rounded-xl border border-[var(--line)] bg-slate-50 p-3 text-sm shadow-sm">{message}</p>}

      <Section title={monthTitle(month)}>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button onClick={() => setMonth(addMonths(month, -1))} aria-label="Vorheriger Monat" className={navButton}>←</button>
          <button onClick={() => { setMonth(today.slice(0, 7)); if (!editing) reset(today); }} className={navButton}>Heute</button>
          <button onClick={() => setMonth(addMonths(month, 1))} aria-label="Nächster Monat" className={navButton}>→</button>
          {!managedBy && <span className="text-xs text-[var(--muted)]">Tippe auf einen Tag. Für mehrere Tage tippe danach auf den letzten Tag.</span>}
        </div>
        <MonthGrid month={month} today={today} entries={byDate} standby={standby} period={period} onSelect={selectDay} />
        {!managedBy && <div ref={formRef}>
          <EntryForm
            offered={offered} period={period} values={values} editing={editing} busy={busy} entries={byDate} standby={standby} days={days}
            onPeriod={(next) => { setPeriod(next); setFirstTap(null); }} onValues={setValues} onSave={() => void save()} onCancel={() => reset(period.startsOn)} onEdit={edit} onDelete={remove}
          />
        </div>}
      </Section>

      {offered.includes("vacation") && <VacationAccount key={"vacation" + year} year={year} data={data} busy={busy} run={run} />}

      <Section title={(employer ? "Jahr " : "Dein Jahr ") + year}>
        <ul className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
          {entryKinds.filter((kind) => offered.includes(kind) || totals.has(kind)).map((kind) => <li key={kind} className={"zeit-kind-" + kind + " flex items-center gap-2"}><i className="zeit-kind-dot" />{kindLabels[kind]}<strong className="ml-auto tabular-nums">{formatDays(totals.get(kind) ?? 0)}{kind === "standby" && standbyMinutes > 0 && " (" + hours(standbyMinutes) + " h)"}</strong></li>)}
        </ul>
        <p className="mt-3 text-xs text-[var(--muted)]">Gezählt werden Tage mit Sollzeit laut Arbeitszeitmodell, ohne Modell Montag bis Freitag.</p>
      </Section>

      <Section title={"Einträge im " + monthTitle(month)}>
        <ul className={listClass}>
          {monthEntries.map((entry) => (
            <li key={entry.id} className={rowClass + " zeit-kind-" + entry.kind}>
              <span className="flex items-center gap-2"><i className="zeit-kind-dot" /><span>
                <strong>{entry.description || kindLabels[entry.kind]}</strong>{entry.halfDay && " (halber Tag)"} · {periodText(entry)}
                {entry.durationMinutes !== null ? " · " + hours(entry.durationMinutes) + " h" + (entry.creditMinutes ? ", davon " + hours(entry.creditMinutes) + " h angerechnet" : "") : entry.creditMinutes !== null && " · " + hours(entry.creditMinutes) + " h"}
                {entry.kind === "school" ? " · " + statusText[entry.status] : entry.status === "cancelled" && " · storniert"}
              </span></span>
              {!managedBy && <span className="flex gap-3">
                {(entry.kind === "school" || entry.status !== "cancelled") && <button onClick={() => edit(entry)} className={editLink}>Bearbeiten</button>}
                <button disabled={busy} onClick={() => remove(entry)} className={deleteLink}>Löschen</button>
              </span>}
            </li>
          ))}
          {!monthEntries.length && <li className="py-2 text-[var(--muted)]">Noch keine Einträge in diesem Monat.</li>}
        </ul>
      </Section>

      {!managedBy && <>
      {offered.includes("public_holiday") && <Disclosure title="Gesetzliche Feiertage automatisch eintragen">
        <HolidayImport key={year} busy={busy} run={run} federalState={federalState} initialYear={Number(year)} onImported={() => void load().catch((error: unknown) => setMessage(errorText(error)))} />
      </Disclosure>}
      <Disclosure title="Termine aus einem anderen Kalender übernehmen (iCal)">
        <CalendarImport offered={offered} key={year} year={year} timezone={timezone} busy={busy} run={run} entries={byDate} standby={standby} onImported={load} />
      </Disclosure>
      {offered.includes("school") && <Disclosure title="Vorlagen für wiederkehrende Berufsschultage">
        <Hint>Einfacher geht es oben im Kalender: Zeitraum wählen, Berufsschule antippen und die Wochentage ankreuzen. Vorlagen lohnen sich, wenn du denselben Rhythmus öfter brauchst.</Hint>
        <SchoolTemplates timezone={timezone} busy={busy} run={run} onGenerated={() => void load().catch((error: unknown) => setMessage(errorText(error)))} />
      </Disclosure>}
      </>}
    </main>
  );
}
