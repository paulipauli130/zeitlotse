"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ThemeSettings } from "@/components/theme-settings";
import { zonedDateTimeToIso } from "@/domain/time/zoned-date-time";

type Profile = { name: string; email: string; timezone: string };
type Schedule = { id: string; name: string; valid_from: string; valid_until: string | null };
type RecordItem = { id: string; starts_on?: string; ends_on?: string; local_date?: string; valid_from?: string; valid_until?: string | null; absence_type?: string; status?: string; weekday?: number };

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
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [todayAtMount] = useState(() => todayLocalDate());
  const [schedule, setSchedule] = useState({ name: "Arbeitszeitmodell", validFrom: todayAtMount, validUntil: "", mondayMinutes: 480, tuesdayMinutes: 480, wednesdayMinutes: 480, thursdayMinutes: 480, fridayMinutes: 480, saturdayMinutes: 0, sundayMinutes: 0 });
  const [absence, setAbsence] = useState({ absenceType: "vacation", startsOn: todayAtMount, endsOn: todayAtMount });
  const [school, setSchool] = useState({ localDate: todayAtMount, status: "attended", creditMinutes: 480 });
  const [template, setTemplate] = useState({ weekday: 1, validFrom: todayAtMount, creditMinutes: 480 });
  const [generation, setGeneration] = useState({ startsOn: todayAtMount, endsOn: todayAtMount });
  const [manual, setManual] = useState({ entryType: "work", startsAt: "", endsAt: "", reason: "" });

  const load = useCallback(async () => {
    const [p,s,a,sd,t] = await Promise.all([
      fetch("/api/v1/profile").then((r) => r.json()),
      fetch("/api/v1/work-schedules").then((r) => r.json()),
      fetch("/api/v1/absences").then((r) => r.json()),
      fetch("/api/v1/school-days").then((r) => r.json()),
      fetch("/api/v1/school-templates").then((r) => r.json()),
    ]);
    const nextProfile = p as Profile;
    const accountToday = todayLocalDate(nextProfile?.timezone || "Europe/Berlin");
    setProfile(nextProfile); setSchedules(s as Schedule[]); setAbsences(a as RecordItem[]); setSchoolDays(sd as RecordItem[]); setTemplates(t as RecordItem[]);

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
        <button disabled={busy} onClick={() => void run(() => send("/api/v1/work-schedules","POST",{...schedule,validUntil:schedule.validUntil || null}))} className="mt-4 rounded-xl bg-[var(--brand)] px-4 py-3 font-semibold text-white disabled:opacity-50">Arbeitszeitmodell hinzufügen</button>
        <ul className="mt-4 divide-y divide-[var(--line)]">{schedules.map((item)=><li key={item.id} className="py-2 text-sm"><strong>{item.name}</strong> · ab {item.valid_from}{item.valid_until ? " bis " + item.valid_until : " · aktuell offen"}</li>)}</ul>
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
      </section>
      <section className="mt-4 rounded-2xl border border-[var(--line)] bg-white p-5">
        <h2 className="text-lg font-bold">Abwesenheiten</h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <label className="text-sm">Art<select value={absence.absenceType} onChange={(e)=>setAbsence({...absence,absenceType:e.target.value})} className="mt-1 w-full rounded-xl border border-[var(--line)] px-3 py-2"><option value="vacation">Urlaub</option><option value="sickness">Krankheit</option><option value="public_holiday">Feiertag</option></select></label>
          <label className="text-sm">Von<input type="date" value={absence.startsOn} onChange={(e)=>setAbsence({...absence,startsOn:e.target.value})} className="mt-1 w-full rounded-xl border border-[var(--line)] px-3 py-2"/></label>
          <label className="text-sm">Bis<input type="date" value={absence.endsOn} onChange={(e)=>setAbsence({...absence,endsOn:e.target.value})} className="mt-1 w-full rounded-xl border border-[var(--line)] px-3 py-2"/></label>
        </div>
        <button disabled={busy} onClick={() => void run(() => send("/api/v1/absences","POST",{...absence,idempotencyKey:crypto.randomUUID()}))} className="mt-4 rounded-xl border border-[var(--line)] px-4 py-3 font-semibold">Abwesenheit erfassen</button>
        <ul className="mt-3 divide-y divide-[var(--line)] text-sm">{absences.slice(0,8).map((item)=><li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-2"><span>{item.absence_type}: {item.starts_on} – {item.ends_on} · {item.status}</span>{item.status !== "cancelled" && <button onClick={()=>void run(()=>send("/api/v1/absences","PATCH",{id:item.id}))} className="text-red-700 underline">Stornieren</button>}</li>)}</ul>
      </section>
      <section className="mt-4 rounded-2xl border border-[var(--line)] bg-white p-5">
        <h2 className="text-lg font-bold">Berufsschule</h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <label className="text-sm">Datum<input type="date" value={school.localDate} onChange={(e)=>setSchool({...school,localDate:e.target.value})} className="mt-1 w-full rounded-xl border border-[var(--line)] px-3 py-2"/></label>
          <label className="text-sm">Status<select value={school.status} onChange={(e)=>setSchool({...school,status:e.target.value})} className="mt-1 w-full rounded-xl border border-[var(--line)] px-3 py-2"><option value="attended">Besucht</option><option value="scheduled">Geplant</option><option value="cancelled">Ausgefallen</option></select></label>
          <label className="text-sm">Gutschrift (Minuten)<input type="number" min="0" max="1440" value={school.creditMinutes} onChange={(e)=>setSchool({...school,creditMinutes:Number(e.target.value)})} className="mt-1 w-full rounded-xl border border-[var(--line)] px-3 py-2"/></label>
        </div>
        <button disabled={busy} onClick={() => void run(() => send("/api/v1/school-days","POST",{...school,idempotencyKey:crypto.randomUUID()}))} className="mt-4 rounded-xl border border-[var(--line)] px-4 py-3 font-semibold">Berufsschultag erfassen</button>
        <div className="mt-5 border-t border-[var(--line)] pt-4">
          <h3 className="font-semibold">Wiederkehrende Vorlage</h3>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            <label className="text-sm">Wochentag<select value={template.weekday} onChange={(e)=>setTemplate({...template,weekday:Number(e.target.value)})} className="mt-1 w-full rounded-xl border border-[var(--line)] px-3 py-2">{["Montag","Dienstag","Mittwoch","Donnerstag","Freitag","Samstag","Sonntag"].map((d,i)=><option key={d} value={i+1}>{d}</option>)}</select></label>
            <label className="text-sm">Gültig ab<input type="date" value={template.validFrom} onChange={(e)=>setTemplate({...template,validFrom:e.target.value})} className="mt-1 w-full rounded-xl border border-[var(--line)] px-3 py-2"/></label>
            <label className="text-sm">Gutschrift<input type="number" min="0" max="1440" value={template.creditMinutes} onChange={(e)=>setTemplate({...template,creditMinutes:Number(e.target.value)})} className="mt-1 w-full rounded-xl border border-[var(--line)] px-3 py-2"/></label>
          </div>
          <button disabled={busy} onClick={() => void run(() => send("/api/v1/school-templates","POST",template))} className="mt-3 rounded-xl border border-[var(--line)] px-4 py-3 font-semibold">Vorlage speichern</button>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <label className="text-sm">Tage erzeugen von<input type="date" value={generation.startsOn} onChange={(e)=>setGeneration({...generation,startsOn:e.target.value})} className="mt-1 w-full rounded-xl border border-[var(--line)] px-3 py-2"/></label>
            <label className="text-sm">Bis<input type="date" value={generation.endsOn} onChange={(e)=>setGeneration({...generation,endsOn:e.target.value})} className="mt-1 w-full rounded-xl border border-[var(--line)] px-3 py-2"/></label>
          </div>
          <button disabled={busy} onClick={() => void run(() => send("/api/v1/school-templates/generate","POST",generation))} className="mt-3 rounded-xl border border-[var(--line)] px-4 py-3 font-semibold">Vorlagen in einzelne Tage umwandeln</button>
        </div>
        <ul className="mt-4 divide-y divide-[var(--line)] text-sm">{schoolDays.slice(0,10).map((item)=><li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-2"><span>{item.local_date}: {item.status}</span><span className="flex gap-3"><button onClick={()=>void run(()=>send("/api/v1/school-days","PATCH",{localDate:item.local_date,status:"attended"}))} className="text-[var(--brand)] underline">Besucht</button><button onClick={()=>void run(()=>send("/api/v1/school-days","PATCH",{localDate:item.local_date,status:"cancelled"}))} className="text-red-700 underline">Ausgefallen</button></span></li>)}</ul>
        <ul className="mt-2 text-sm text-[var(--muted)]">{templates.map((item)=><li key={item.id}>Vorlage Wochentag {item.weekday}, ab {item.valid_from}</li>)}</ul>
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
