"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ThemeSettings } from "@/components/theme-settings";
import { zonedDateTimeToIso } from "@/domain/time/zoned-date-time";

type Profile = { name: string; email: string; timezone: string; federal_state?: string | null };
type Schedule = { id: string; name: string; valid_from: string; valid_until: string | null; monday_minutes:number; tuesday_minutes:number; wednesday_minutes:number; thursday_minutes:number; friday_minutes:number; saturday_minutes:number; sunday_minutes:number };
type RecordItem = { id: string; starts_on?: string; ends_on?: string; local_date?: string; valid_from?: string; valid_until?: string | null; absence_type?: string; description?: string | null; status?: string; weekday?: number; credit_minutes?: number; active?: boolean };
type TimeEntry = { id: string; entry_type: string; starts_at: string; ends_at: string | null };

function todayLocalDate(timeZone = "Europe/Berlin") {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

async function send(path: string, method: string, body?: unknown) {
  const response = await fetch(path, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const data = await response.json().catch(() => ({})) as { error?: string };
  if (!response.ok) throw new Error(data.error || "Speichern fehlgeschlagen.");
  return data;
}

export function SettingsClient() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [schedules, setSchedules] = useState<Schedule[]>([]);
  const [absences, setAbsences] = useState<RecordItem[]>([]);
  const [schoolDays, setSchoolDays] = useState<RecordItem[]>([]);
  const [templates, setTemplates] = useState<RecordItem[]>([]);
  const [timeEntries, setTimeEntries] = useState<TimeEntry[]>([]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [editScheduleId, setEditScheduleId] = useState("");
  const [editAbsenceId, setEditAbsenceId] = useState("");
  const [editSchoolId, setEditSchoolId] = useState("");
  const [editTemplateId, setEditTemplateId] = useState("");
  const [holidayState, setHolidayState] = useState("BW");
  const [holidayYear, setHolidayYear] = useState(new Date().getFullYear());
  const [todayAtMount] = useState(() => todayLocalDate());
  const [schedule, setSchedule] = useState({ name: "Arbeitszeitmodell", validFrom: todayAtMount, validUntil: "", mondayMinutes: 480, tuesdayMinutes: 480, wednesdayMinutes: 480, thursdayMinutes: 480, fridayMinutes: 480, saturdayMinutes: 0, sundayMinutes: 0 });
  const [absence, setAbsence] = useState({ absenceType: "vacation", startsOn: todayAtMount, endsOn: todayAtMount });
  const [school, setSchool] = useState({ localDate: todayAtMount, status: "attended", creditMinutes: 480 });
  const [template, setTemplate] = useState({ weekday: 1, validFrom: todayAtMount, creditMinutes: 480 });
  const [generation, setGeneration] = useState({ startsOn: todayAtMount, endsOn: todayAtMount });
  const [manual, setManual] = useState({ entryType: "work", startsAt: "", endsAt: "", reason: "" });

  const load = useCallback(async () => {
    const [p,s,a,sd,t,te] = await Promise.all([
      fetch("/api/v1/profile").then((r) => r.json()),
      fetch("/api/v1/work-schedules").then((r) => r.json()),
      fetch("/api/v1/absences").then((r) => r.json()),
      fetch("/api/v1/school-days").then((r) => r.json()),
      fetch("/api/v1/school-templates").then((r) => r.json()),
      fetch("/api/v1/time-entries/manual").then((r) => r.json()),
    ]);
    const nextProfile = p as Profile;
    const accountToday = todayLocalDate(nextProfile?.timezone || "Europe/Berlin");
    setProfile(nextProfile); setSchedules(s as Schedule[]); setAbsences(a as RecordItem[]); setSchoolDays(sd as RecordItem[]); setTemplates(t as RecordItem[]); setTimeEntries(te as TimeEntry[]);
    setHolidayState(nextProfile?.federal_state || "BW");

    // Defaults are initialized before the profile request completes. Rebase only
    // untouched defaults when the account timezone differs from the browser default.
    if (accountToday !== todayAtMount) {
      setSchedule((old) => ({ ...old, validFrom: old.validFrom === todayAtMount ? accountToday : old.validFrom }));
      setAbsence((old) => ({
        ...old,
        startsOn: old.startsOn === todayAtMount ? accountToday : old.startsOn,
        endsOn: old.endsOn === todayAtMount ? accountToday : old.endsOn,
      }));
      setSchool((old) => ({ ...old, localDate: old.localDate === todayAtMount ? accountToday : old.localDate }));
      setTemplate((old) => ({ ...old, validFrom: old.validFrom === todayAtMount ? accountToday : old.validFrom }));
      setGeneration((old) => ({
        ...old,
        startsOn: old.startsOn === todayAtMount ? accountToday : old.startsOn,
        endsOn: old.endsOn === todayAtMount ? accountToday : old.endsOn,
      }));
    }
  }, [todayAtMount]);
  useEffect(() => { void Promise.resolve().then(() => load()).catch((e: unknown) => setMessage(e instanceof Error ? e.message : "Laden fehlgeschlagen.")); }, [load]);

  async function run(task: () => Promise<unknown>) {
    setBusy(true); setMessage("");
    try { await task(); await load(); setMessage("Änderung gespeichert."); }
    catch (e) { setMessage(e instanceof Error ? e.message : "Speichern fehlgeschlagen."); }
    finally { setBusy(false); }
  }
  const setDay = (day: "mondayMinutes" | "tuesdayMinutes" | "wednesdayMinutes" | "thursdayMinutes" | "fridayMinutes" | "saturdayMinutes" | "sundayMinutes", value: string) => setSchedule((old) => ({ ...old, [day]: Number(value) }));

  return (
    <main className="zeit-app zeit-settings-page mx-auto min-h-screen max-w-4xl px-4 py-8 sm:px-8">
      <Link href="/" className="text-sm font-semibold text-[var(--brand)] underline">← Dashboard</Link>
      <p className="mt-8 text-sm font-semibold text-[var(--brand)]">VERWALTUNG</p>
      <h1 className="mt-2 text-3xl font-bold">Einstellungen</h1>
      <ThemeSettings />
      {message && <p role="status" className="mt-4 rounded-xl bg-slate-50 p-3 text-sm">{message}</p>}
      <section className="mt-6 rounded-2xl border border-[var(--line)] bg-white p-5">
        <h2 className="text-lg font-bold">Profil und Zeitzone</h2>
        <p className="mt-1 text-sm text-[var(--muted)]">{profile?.name} · {profile?.email}</p>
        <label className="mt-4 block text-sm font-medium">IANA-Zeitzone<input value={profile?.timezone || "Europe/Berlin"} onChange={(e) => setProfile((old) => old ? { ...old, timezone: e.target.value } : old)} className="mt-1 w-full rounded-xl border border-[var(--line)] px-3 py-3"/></label>
        <button disabled={busy || !profile} onClick={() => void run(() => send("/api/v1/profile","PATCH",{timezone:profile?.timezone}))} className="mt-3 rounded-xl bg-[var(--brand)] px-4 py-3 font-semibold text-white disabled:opacity-50">Zeitzone speichern</button>
      </section>
      <section className="mt-4 rounded-2xl border border-[var(--line)] bg-white p-5">
        <h2 className="text-lg font-bold">Arbeitszeitmodelle</h2>
        <p className="mt-1 text-sm text-[var(--muted)]">Gültigkeitszeiträume sind historisch. Ein bereits gespeichertes Modell wird nicht überschrieben.</p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="text-sm">Bezeichnung<input value={schedule.name} onChange={(e)=>setSchedule({...schedule,name:e.target.value})} className="mt-1 w-full rounded-xl border border-[var(--line)] px-3 py-2"/></label>
          <label className="text-sm">Gültig ab<input type="date" value={schedule.validFrom} onChange={(e)=>setSchedule({...schedule,validFrom:e.target.value})} className="mt-1 w-full rounded-xl border border-[var(--line)] px-3 py-2"/></label><label className="text-sm">Gültig bis (optional, exklusiv)<input type="date" value={schedule.validUntil} onChange={(e)=>setSchedule({...schedule,validUntil:e.target.value})} className="mt-1 w-full rounded-xl border border-[var(--line)] px-3 py-2"/></label>
          {(["mondayMinutes","tuesdayMinutes","wednesdayMinutes","thursdayMinutes","fridayMinutes","saturdayMinutes","sundayMinutes"] as const).map((day,i)=><label key={day} className="text-sm">{["Montag","Dienstag","Mittwoch","Donnerstag","Freitag","Samstag","Sonntag"][i]} (Minuten)<input type="number" min="0" max="1440" step="1" value={schedule[day]} onChange={(e)=>setDay(day,e.target.value)} className="mt-1 w-full rounded-xl border border-[var(--line)] px-3 py-2"/></label>)}
        </div>
        <div className="mt-4 flex flex-wrap gap-2"><button disabled={busy} onClick={() => void run(async () => { await send("/api/v1/work-schedules",editScheduleId?"PATCH":"POST",{...schedule,validUntil:schedule.validUntil || null,...(editScheduleId?{id:editScheduleId}:{})}); setEditScheduleId(""); })} className="rounded-xl bg-[var(--brand)] px-4 py-3 font-semibold text-white disabled:opacity-50">{editScheduleId?"Änderungen speichern":"Arbeitszeitmodell hinzufügen"}</button>{editScheduleId && <button onClick={()=>setEditScheduleId("")} className="rounded-xl border px-4 py-3">Abbrechen</button>}</div>
        <ul className="mt-4 divide-y divide-[var(--line)]">{schedules.map((item)=><li key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"><span><strong>{item.name}</strong> · ab {String(item.valid_from).slice(0,10)}{item.valid_until ? " bis " + String(item.valid_until).slice(0,10) : " · aktuell offen"}</span><span className="flex gap-3"><button onClick={()=>{setEditScheduleId(item.id);setSchedule({name:item.name,validFrom:String(item.valid_from).slice(0,10),validUntil:item.valid_until?String(item.valid_until).slice(0,10):"",mondayMinutes:item.monday_minutes,tuesdayMinutes:item.tuesday_minutes,wednesdayMinutes:item.wednesday_minutes,thursdayMinutes:item.thursday_minutes,fridayMinutes:item.friday_minutes,saturdayMinutes:item.saturday_minutes,sundayMinutes:item.sunday_minutes});}} className="text-[var(--brand)] underline">Bearbeiten</button><button disabled={busy} onClick={()=>{if(window.confirm("Arbeitszeitmodell wirklich löschen? Modelle mit bestehenden Arbeitstagen können nicht gelöscht werden."))void run(()=>send("/api/v1/work-schedules","DELETE",{id:item.id}));}} className="text-red-700 underline">Löschen</button></span></li>)}</ul>
      </section>
      <section className="mt-4 rounded-2xl border border-[var(--line)] bg-white p-5">
        <h2 className="text-lg font-bold">Manuelle Zeitbuchung</h2>
        <p className="mt-1 text-sm text-[var(--muted)]">Für vergessene oder nachzutragende Zeiten an noch offenen Arbeitstagen. Beginn und Ende werden in deiner Zeitlotse-Zeitzone ({profile?.timezone || "Europe/Berlin"}) interpretiert, unabhängig von der Zeitzone deines Geräts. Abgeschlossene Tage bleiben unveränderlich; dort verwendest du die Gleitzeitkorrektur in den Auswertungen.</p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="text-sm">Art<select value={manual.entryType} onChange={(e)=>setManual({...manual,entryType:e.target.value})} className="mt-1 w-full rounded-xl border border-[var(--line)] px-3 py-2"><option value="work">Arbeitszeit</option><option value="break">Pause</option></select></label>
          <label className="text-sm">Begründung<input required minLength={5} value={manual.reason} onChange={(e)=>setManual({...manual,reason:e.target.value})} className="mt-1 w-full rounded-xl border border-[var(--line)] px-3 py-2"/></label>
          <label className="text-sm">Beginn ({profile?.timezone || "Europe/Berlin"})<input type="datetime-local" step="60" value={manual.startsAt} onChange={(e)=>setManual({...manual,startsAt:e.target.value})} className="mt-1 w-full rounded-xl border border-[var(--line)] px-3 py-2"/></label>
          <label className="text-sm">Ende ({profile?.timezone || "Europe/Berlin"})<input type="datetime-local" step="60" value={manual.endsAt} onChange={(e)=>setManual({...manual,endsAt:e.target.value})} className="mt-1 w-full rounded-xl border border-[var(--line)] px-3 py-2"/></label>
        </div>
        <button disabled={busy || !manual.startsAt || !manual.endsAt || manual.reason.trim().length<5} onClick={() => void run(() => send("/api/v1/time-entries/manual","POST",{entryType:manual.entryType,startsAt:zonedDateTimeToIso(manual.startsAt,profile?.timezone || "Europe/Berlin"),endsAt:zonedDateTimeToIso(manual.endsAt,profile?.timezone || "Europe/Berlin"),reason:manual.reason,idempotencyKey:crypto.randomUUID()}))} className="mt-4 rounded-xl border border-[var(--line)] px-4 py-3 font-semibold disabled:opacity-50">Manuelle Buchung speichern</button>
        <h3 className="mt-6 border-t border-[var(--line)] pt-4 font-semibold">Letzte Zeitbuchungen</h3><ul className="mt-2 divide-y divide-[var(--line)] text-sm">{timeEntries.slice(0,20).map((item)=><li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-2"><span>{item.entry_type === "work" ? "Arbeitszeit" : "Pause"} · {new Date(item.starts_at).toLocaleString("de-DE")}</span><button disabled={busy} onClick={()=>{if(window.confirm("Diese Zeitbuchung wirklich löschen?"))void run(()=>send("/api/v1/time-entries/manual","DELETE",{id:item.id}));}} className="text-red-700 underline">Löschen</button></li>)}</ul>
      </section>
      <section className="mt-4 rounded-2xl border border-[var(--line)] bg-white p-5">
        <h2 className="text-lg font-bold">Abwesenheiten</h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <label className="text-sm">Art<select value={absence.absenceType} onChange={(e)=>setAbsence({...absence,absenceType:e.target.value})} className="mt-1 w-full rounded-xl border border-[var(--line)] px-3 py-2"><option value="vacation">Urlaub</option><option value="sickness">Krankheit</option><option value="public_holiday">Feiertag</option></select></label>
          <label className="text-sm">Von<input type="date" value={absence.startsOn} onChange={(e)=>setAbsence({...absence,startsOn:e.target.value})} className="mt-1 w-full rounded-xl border border-[var(--line)] px-3 py-2"/></label>
          <label className="text-sm">Bis<input type="date" value={absence.endsOn} onChange={(e)=>setAbsence({...absence,endsOn:e.target.value})} className="mt-1 w-full rounded-xl border border-[var(--line)] px-3 py-2"/></label>
        </div>
        <div className="mt-4 flex flex-wrap gap-2"><button disabled={busy} onClick={() => void run(async () => { await send("/api/v1/absences",editAbsenceId?"PATCH":"POST",{...absence,...(editAbsenceId?{id:editAbsenceId}:{idempotencyKey:crypto.randomUUID()})});setEditAbsenceId(""); })} className="rounded-xl border border-[var(--line)] px-4 py-3 font-semibold">{editAbsenceId?"Änderungen speichern":"Abwesenheit erfassen"}</button>{editAbsenceId&&<button onClick={()=>setEditAbsenceId("")} className="rounded-xl border px-4 py-3">Abbrechen</button>}</div>
        <ul className="mt-3 divide-y divide-[var(--line)] text-sm">{absences.map((item)=><li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-2"><span><strong>{item.description || item.absence_type}</strong>: {String(item.starts_on).slice(0,10)} – {String(item.ends_on).slice(0,10)} · {item.status}</span>{item.status !== "cancelled" && <span className="flex gap-3"><button onClick={()=>{setEditAbsenceId(item.id);setAbsence({absenceType:item.absence_type||"vacation",startsOn:String(item.starts_on).slice(0,10),endsOn:String(item.ends_on).slice(0,10)});}} className="text-[var(--brand)] underline">Bearbeiten</button><button onClick={()=>{const holiday=item.absence_type==="public_holiday";if(window.confirm(holiday?"Geplanten Feiertag löschen? Der Eintrag wird nachvollziehbar storniert.":"Abwesenheit stornieren?"))void run(()=>send("/api/v1/absences",holiday?"DELETE":"PATCH",{id:item.id}));}} className="text-red-700 underline">{item.absence_type==="public_holiday"?"Löschen":"Stornieren"}</button></span>}</li>)}</ul>
      </section>
      <section className="mt-4 rounded-2xl border border-[var(--line)] bg-white p-5">
        <h2 className="text-lg font-bold">Berufsschule</h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <label className="text-sm">Datum<input type="date" value={school.localDate} onChange={(e)=>setSchool({...school,localDate:e.target.value})} className="mt-1 w-full rounded-xl border border-[var(--line)] px-3 py-2"/></label>
          <label className="text-sm">Status<select value={school.status} onChange={(e)=>setSchool({...school,status:e.target.value})} className="mt-1 w-full rounded-xl border border-[var(--line)] px-3 py-2"><option value="attended">Besucht</option><option value="scheduled">Geplant</option><option value="cancelled">Ausgefallen</option></select></label>
          <label className="text-sm">Gutschrift (Minuten)<input type="number" min="0" max="1440" value={school.creditMinutes} onChange={(e)=>setSchool({...school,creditMinutes:Number(e.target.value)})} className="mt-1 w-full rounded-xl border border-[var(--line)] px-3 py-2"/></label>
        </div>
        <div className="mt-4 flex flex-wrap gap-2"><button disabled={busy} onClick={() => void run(async () => { await send("/api/v1/school-days",editSchoolId?"PATCH":"POST",{...school,...(editSchoolId?{id:editSchoolId}:{idempotencyKey:crypto.randomUUID()})});setEditSchoolId(""); })} className="rounded-xl border border-[var(--line)] px-4 py-3 font-semibold">{editSchoolId?"Änderungen speichern":"Berufsschultag erfassen"}</button>{editSchoolId&&<button onClick={()=>setEditSchoolId("")} className="rounded-xl border px-4 py-3">Abbrechen</button>}</div>
        <div className="mt-5 border-t border-[var(--line)] pt-4">
          <h3 className="font-semibold">Wiederkehrende Vorlage</h3>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            <label className="text-sm">Wochentag<select value={template.weekday} onChange={(e)=>setTemplate({...template,weekday:Number(e.target.value)})} className="mt-1 w-full rounded-xl border border-[var(--line)] px-3 py-2">{["Montag","Dienstag","Mittwoch","Donnerstag","Freitag","Samstag","Sonntag"].map((d,i)=><option key={d} value={i+1}>{d}</option>)}</select></label>
            <label className="text-sm">Gültig ab<input type="date" value={template.validFrom} onChange={(e)=>setTemplate({...template,validFrom:e.target.value})} className="mt-1 w-full rounded-xl border border-[var(--line)] px-3 py-2"/></label>
            <label className="text-sm">Gutschrift<input type="number" min="0" max="1440" value={template.creditMinutes} onChange={(e)=>setTemplate({...template,creditMinutes:Number(e.target.value)})} className="mt-1 w-full rounded-xl border border-[var(--line)] px-3 py-2"/></label>
          </div>
          <div className="mt-3 flex flex-wrap gap-2"><button disabled={busy} onClick={() => void run(async () => {await send("/api/v1/school-templates",editTemplateId?"PATCH":"POST",{...template,...(editTemplateId?{id:editTemplateId}:{})});setEditTemplateId("");})} className="rounded-xl border border-[var(--line)] px-4 py-3 font-semibold">{editTemplateId?"Vorlage aktualisieren":"Vorlage speichern"}</button>{editTemplateId&&<button onClick={()=>setEditTemplateId("")} className="rounded-xl border px-4 py-3">Abbrechen</button>}</div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <label className="text-sm">Tage erzeugen von<input type="date" value={generation.startsOn} onChange={(e)=>setGeneration({...generation,startsOn:e.target.value})} className="mt-1 w-full rounded-xl border border-[var(--line)] px-3 py-2"/></label>
            <label className="text-sm">Bis<input type="date" value={generation.endsOn} onChange={(e)=>setGeneration({...generation,endsOn:e.target.value})} className="mt-1 w-full rounded-xl border border-[var(--line)] px-3 py-2"/></label>
          </div>
          <button disabled={busy} onClick={() => void run(() => send("/api/v1/school-templates/generate","POST",generation))} className="mt-3 rounded-xl border border-[var(--line)] px-4 py-3 font-semibold">Vorlagen in einzelne Tage umwandeln</button>
        </div>
        <ul className="mt-4 divide-y divide-[var(--line)] text-sm">{schoolDays.slice(0,30).map((item)=><li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-2"><span>{String(item.local_date).slice(0,10)} · {item.status} · {item.credit_minutes ?? 480} Min.</span><span className="flex gap-3"><button onClick={()=>{setEditSchoolId(item.id);setSchool({localDate:String(item.local_date).slice(0,10),status:item.status||"scheduled",creditMinutes:item.credit_minutes??480});}} className="text-[var(--brand)] underline">Bearbeiten</button><button disabled={busy} onClick={()=>{if(window.confirm("Berufsschultag wirklich löschen?"))void run(()=>send("/api/v1/school-days","DELETE",{id:item.id}));}} className="text-red-700 underline">Löschen</button></span></li>)}</ul>
        <ul className="mt-2 divide-y divide-[var(--line)] text-sm text-[var(--muted)]">{templates.filter((item)=>item.active!==false).map((item)=><li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-2"><span>Vorlage Wochentag {item.weekday}, ab {String(item.valid_from).slice(0,10)} · {item.credit_minutes} Min.</span><span className="flex gap-3"><button onClick={()=>{setEditTemplateId(item.id);setTemplate({weekday:item.weekday||1,validFrom:String(item.valid_from).slice(0,10),creditMinutes:item.credit_minutes??480});}} className="text-[var(--brand)] underline">Bearbeiten</button><button disabled={busy} onClick={()=>{if(window.confirm("Wiederkehrende Vorlage deaktivieren? Bereits erzeugte Berufsschultage bleiben erhalten."))void run(()=>send("/api/v1/school-templates","DELETE",{id:item.id}));}} className="text-red-700 underline">Löschen</button></span></li>)}</ul>
      </section>
      <section className="mt-4 rounded-2xl border border-[var(--line)] bg-white p-5">
        <h2 className="text-lg font-bold">Gesetzliche Feiertage automatisch eintragen</h2>
        <p className="mt-1 text-sm text-[var(--muted)]">Wähle Bundesland und Zieljahr. Bundesweite und landesweit geltende Feiertage werden als geplante Feiertage angelegt. Bereits belegte Tage bleiben unverändert.</p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="text-sm">Bundesland<select value={holidayState} onChange={(e)=>setHolidayState(e.target.value)} className="mt-1 w-full rounded-xl border border-[var(--line)] px-3 py-2">{[["BW","Baden-Württemberg"],["BY","Bayern"],["BE","Berlin"],["BB","Brandenburg"],["HB","Bremen"],["HH","Hamburg"],["HE","Hessen"],["MV","Mecklenburg-Vorpommern"],["NI","Niedersachsen"],["NW","Nordrhein-Westfalen"],["RP","Rheinland-Pfalz"],["SL","Saarland"],["SN","Sachsen"],["ST","Sachsen-Anhalt"],["SH","Schleswig-Holstein"],["TH","Thüringen"]].map(([code,name])=><option key={code} value={code}>{name}</option>)}</select></label>
          <label className="text-sm">Zieljahr<input type="number" min="2000" max="2100" value={holidayYear} onChange={(e)=>setHolidayYear(Number(e.target.value))} className="mt-1 w-full rounded-xl border border-[var(--line)] px-3 py-2"/></label>
        </div>
        <button disabled={busy || holidayYear<2000 || holidayYear>2100} onClick={()=>void run(()=>send("/api/v1/holidays/import","POST",{federalState:holidayState,year:holidayYear}))} className="mt-4 rounded-xl bg-[var(--brand)] px-4 py-3 font-semibold text-white disabled:opacity-50">Gesetzliche Feiertage eintragen</button>
        <p className="mt-3 text-xs text-[var(--muted)]">Ortsbezogene Sonderfeiertage einzelner Gemeinden sind nicht enthalten. Die Feiertagsdaten werden beim Import vom Dienst Nager.Date abgerufen.</p>
      </section>
      <section className="mt-4 rounded-2xl border border-[var(--line)] bg-white p-5">
        <h2 className="text-lg font-bold">Software-Updates</h2>
        <p className="mt-1 text-sm text-[var(--muted)]">Zeitlotse kann direkt auf dem bestehenden Server aktualisiert werden. Deine .env-Konfiguration und PostgreSQL-Daten bleiben erhalten; das Update lädt nur neue Git-Commits und baut den App-Container neu.</p>
        <div className="mt-4 rounded-xl bg-slate-950 p-4 text-sm text-slate-100">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">Auf dem Server im Zeitlotse-Verzeichnis</p>
          <code className="select-all">bash scripts/update.sh</code>
        </div>
        <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-[var(--muted)]">
          <li>Prüft GitHub auf neue Versionen.</li>
          <li>Erstellt vor dem Update automatisch ein PostgreSQL-Backup.</li>
          <li>Übernimmt Änderungen nur per Fast-Forward und bricht bei lokalen Änderungen ab.</li>
          <li>Baut und startet die Anwendung neu und prüft anschließend den Health-Endpunkt.</li>
        </ul>
        <p className="mt-3 text-xs text-[var(--muted)]">Die Aktualisierung wird bewusst auf dem Server ausgeführt – nicht über den Browser. So benötigt die Web-App keinen Zugriff auf den Docker-Socket oder Server-Root-Rechte.</p>
      </section>
      <section className="mt-4 rounded-2xl border border-[var(--line)] bg-white p-5">
        <h2 className="text-lg font-bold">Datenschutz und Datenexport</h2>
        <p className="mt-1 text-sm text-[var(--muted)]">Lade eine Kopie deiner persönlichen Zeitlotse-Daten herunter. Der Export enthält ausschließlich Datensätze deines angemeldeten Kontos.</p>
        <a href="/api/v1/privacy/export" className="mt-4 inline-flex rounded-xl border border-[var(--line)] px-4 py-3 text-sm font-semibold hover:bg-slate-50">Meine Daten exportieren (JSON)</a>
        <p className="mt-3 text-xs text-[var(--muted)]">Für eine vollständige Kontolöschung wende dich derzeit an den Betreiber des Servers. Die automatische Löschung ist noch nicht implementiert.</p>
      </section>
    </main>
  );
}
