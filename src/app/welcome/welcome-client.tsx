"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { federalStates } from "@/app/calendar/holiday-import";
import { Field, Hint, primaryButton, secondaryButton, Select, weekdays } from "@/app/settings/ui";
import { Choice, ErrorBox, Progress, Summary, type SummaryRow } from "@/components/assistant";
import { KindPicker } from "@/components/kind-picker";
import { entryKinds, kindLabels, type EntryKind } from "@/domain/calendar/entries";
import { splitWeek } from "@/domain/schedule/week";
import { daysBetween } from "@/domain/time/calendar";
import { apiFetch, errorText } from "@/lib/api-client";
import { formatCalendarDate, formatHours, formatPlainHours, parseDuration, parseHours, todayIn, type TimeFormat } from "@/lib/format";
import type { OnboardingAccount } from "@/server/account";

const steps = ["Arbeitszeit", "Feiertage", "Ausbildung", "Kalender", "Startwerte", "Prüfen"] as const;
const dayKeys = ["mondayMinutes", "tuesdayMinutes", "wednesdayMinutes", "thursdayMinutes", "fridayMinutes", "saturdayMinutes", "sundayMinutes"] as const;
type Result = { schedule: boolean; holidays: number; holidaysFailed: boolean; schoolDays: number; balanceMinutes: number };

/** The coming 31 July, when a German school year ends. */
function schoolYearEnd(today: string): string {
  const year = Number(today.slice(0, 4));
  return (today <= year + "-07-31" ? year : year + 1) + "-07-31";
}

function DayPicker({ legend, value, onChange }: { legend: string; value: number[]; onChange: (days: number[]) => void }) {
  return (
    <fieldset className="mt-4">
      <legend className="text-sm">{legend}</legend>
      <div className="mt-1 grid grid-cols-7 gap-1">
        {weekdays.map((name, index) => (
          <label key={name} className="zeit-day-toggle">
            <input type="checkbox" aria-label={name} className="sr-only" checked={value.includes(index + 1)} onChange={(event) => onChange(event.target.checked ? [...value, index + 1] : value.filter((day) => day !== index + 1))} />
            <span aria-hidden="true">{name.slice(0, 2)}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function WelcomeClient({ account }: { account: OnboardingAccount }) {
  const router = useRouter();
  const [timezone, setTimezone] = useState(account.timezone);
  const today = todayIn(timezone);
  // 0 is the greeting, the others are the steps.
  const [step, setStep] = useState(0);
  const [startsOn, setStartsOn] = useState(today);
  const [week, setWeek] = useState(() => formatPlainHours(account.defaultWeekMinutes));
  const [workdays, setWorkdays] = useState([1, 2, 3, 4, 5]);
  const [perDay, setPerDay] = useState<string[] | null>(null);
  const [state, setState] = useState(account.federalState ?? "");
  const [holidays, setHolidays] = useState(true);
  const [apprentice, setApprentice] = useState(account.hasTemplates);
  const [kinds, setKinds] = useState<EntryKind[]>(() => account.offered ?? ["vacation", "sickness", "public_holiday", "flex_day", ...(account.hasTemplates ? ["school" as const] : [])]);
  const [weekly, setWeekly] = useState(false);
  const school = apprentice && weekly;
  const [schoolDays, setSchoolDays] = useState<number[]>([]);
  const [schoolHours, setSchoolHours] = useState("8:00");
  const [schoolEnd, setSchoolEnd] = useState(schoolYearEnd(today));
  const [balance, setBalance] = useState("0:00");
  const [minus, setMinus] = useState(false);
  const [details, setDetails] = useState({ employer: account.employer ?? "", personnelNumber: account.personnelNumber ?? "", timeCardNumber: account.timeCardNumber ?? "" });
  const [minorUntil, setMinorUntil] = useState("");
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const [deviceZone, setDeviceZone] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [timeFormat, setTimeFormat] = useState(account.timeFormat);
  const hours = (minutes: number) => formatHours(minutes, timeFormat);
  const heading = useRef<HTMLHeadingElement>(null);
  const shown = useRef(false);

  // Only the browser knows its time zone, so this must not take part in the server's rendering.
  useEffect(() => { void Promise.resolve().then(() => setDeviceZone(Intl.DateTimeFormat().resolvedOptions().timeZone)); }, []);
  useEffect(() => {
    if (!shown.current) { shown.current = true; return; }
    window.scrollTo(0, 0);
    heading.current?.focus();
  }, [step, result]);

  const weekMinutes = parseHours(week, workdays.length * 1440);
  const perDayMinutes = perDay?.map(parseDuration);
  const minutes = perDayMinutes ? perDayMinutes.map((value) => value ?? 0) : splitWeek(weekMinutes ?? 0, workdays);
  const total = minutes.reduce((sum, value) => sum + value, 0);
  const creditMinutes = parseDuration(schoolHours);
  const balanceMinutes = parseHours(balance, 1_000_000);
  const from = account.hasSchedule ? today : startsOn;
  const stateName = federalStates.find(([code]) => code === state)?.[1];

  function problem(): string {
    if (step === 1 && !account.hasSchedule) {
      if (!startsOn) return "Bitte gib an, ab wann die Arbeitszeit gilt.";
      if (perDayMinutes ? perDayMinutes.includes(null) : weekMinutes === null) return "Bitte gib die Stunden zum Beispiel als 38,5 oder 7:42 ein.";
      if (!total) return "Bitte wähle mindestens einen Arbeitstag mit Stunden.";
    }
    if (step === 2 && holidays && !state) return "Bitte wähle dein Bundesland oder „Nicht eintragen“.";
    if (step === 3 && school) {
      if (!schoolDays.length) return "Bitte wähle mindestens einen Schultag.";
      if (creditMinutes === null) return "Bitte gib die Stunden zum Beispiel als 8 oder 7:30 ein.";
      if (!schoolEnd || schoolEnd < from) return "Das Ende muss nach dem Beginn am " + formatCalendarDate(from) + " liegen.";
      if (daysBetween(from, schoolEnd) > 366) return "Bitte wähle höchstens ein Jahr. Danach verlängerst du die Schultage im Kalender.";
    }
    if (step === 4 && !kinds.length) return "Bitte wähle mindestens eine Art.";
    if (step === 5 && !account.hasLedger && balanceMinutes === null) return "Bitte gib den Saldo zum Beispiel als 12:30 ein.";
    return "";
  }

  async function send(body: object, then: (result: Result) => void) {
    setBusy(true);
    setError("");
    try { then(await apiFetch<Result>("/api/v1/onboarding", { method: "POST", body: { idempotencyKey, startsOn: from, ...body } })); }
    catch (reason) { setError(errorText(reason)); }
    finally { setBusy(false); }
  }
  function chooseApprentice(value: boolean) {
    setApprentice(value);
    setKinds([...kinds.filter((kind) => kind !== "school"), ...(value ? ["school" as const] : [])]);
  }
  const skip = () => send({ startsOn: today }, () => router.push("/"));
  const finish = () => send({
    profile: { ...details, timeFormat, entryKinds: kinds, ...(timezone === account.timezone ? {} : { timezone }), ...(state ? { federalState: state } : {}), ...(apprentice && minorUntil ? { minorUntil } : {}) },
    ...(account.hasSchedule ? {} : { schedule: { name: "Arbeitszeitmodell", validFrom: startsOn, ...Object.fromEntries(dayKeys.map((key, index) => [key, minutes[index]])) } }),
    holidays,
    ...(school ? { school: { weekdays: schoolDays, creditMinutes, endsOn: schoolEnd } } : {}),
    balanceMinutes: account.hasLedger ? 0 : (balanceMinutes ?? 0) * (minus ? -1 : 1),
  }, setResult);

  function next(event: React.FormEvent) {
    event.preventDefault();
    const text = problem();
    setError(text);
    if (text) return;
    if (step === steps.length) void finish();
    else setStep(step + 1);
  }
  const back = () => { setError(""); setStep(step - 1); };

  const title = result ? "Alles eingerichtet" : step === 0 ? "Willkommen, " + account.name + "!" : steps[step - 1];
  const summary: SummaryRow[] = ([
    ["Arbeitszeit", account.hasSchedule ? "Bereits angelegt, bleibt unverändert" : hours(total) + " h pro Woche ab " + formatCalendarDate(startsOn || today) + ": " + minutes.flatMap((value, index) => value ? [weekdays[index].slice(0, 2) + " " + hours(value)] : []).join(", "), 1],
    ["Feiertage", holidays ? "Gesetzliche Feiertage für " + stateName : "Werden nicht eingetragen", 2],
    ["Ausbildung", school ? "Berufsschule " + [...schoolDays].sort().map((day) => weekdays[day - 1]).join(", ") + " mit je " + hours(creditMinutes ?? 0) + " h bis " + (schoolEnd && formatCalendarDate(schoolEnd)) : apprentice ? "Ja, ohne feste Schultage" : "Nein", 3],
    ["Kalender", entryKinds.filter((kind) => kinds.includes(kind)).map((kind) => kindLabels[kind]).join(", "), 4],
    ["Gleitzeitkonto", account.hasLedger ? "Bereits in Benutzung, bleibt unverändert" : "Start mit " + hours((balanceMinutes ?? 0) * (minus ? -1 : 1)) + " h", 5],
    ["Stundenanzeige", timeFormat === "decimal" ? "Dezimalstunden, zum Beispiel 7,50 h" : "Stunden und Minuten, zum Beispiel 7:30 h", 5],
    ["Angaben für das PDF", Object.values(details).map((text) => text.trim()).filter(Boolean).join(" · ") || "Keine", 5],
  ] as Array<[string, string, number]>).map(([name, text, target]) => ({ name, text, step: target }));

  return (
    <main className="zeit-app zeit-settings-page mx-auto min-h-screen max-w-2xl px-4 py-8 sm:px-8">
      <p className="text-sm font-semibold text-[var(--brand)]">ZEITLOTSE · EINRICHTUNG</p>
      {step > 0 && !result && <Progress step={step} count={steps.length} />}
      <section className="mt-4 rounded-2xl border border-[var(--line)] bg-white p-5">
        <h1 ref={heading} tabIndex={-1} className="text-2xl font-bold outline-none">{title}</h1>

        {result ? (
          <>
            <ul className="mt-3 list-disc space-y-1 pl-5">
              {result.schedule && <li>Deine Arbeitszeit ist hinterlegt.</li>}
              {result.holidays > 0 && <li>{result.holidays} Feiertage sind eingetragen.</li>}
              {result.schoolDays > 0 && <li>{result.schoolDays} Berufsschultage sind eingetragen. Ferientage löschst du im Kalender.</li>}
              {result.balanceMinutes !== 0 && <li>Dein Gleitzeitkonto startet mit {hours(result.balanceMinutes)} h.</li>}
            </ul>
            {result.holidaysFailed && <p role="alert" className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-800">Der Feiertagsdienst war nicht erreichbar. Alles andere ist gespeichert. Trage die Feiertage später im Kalender ein.</p>}
            <h2 className="mt-5 font-bold">Wenn du möchtest, geht es hier weiter</h2>
            <ul className="mt-2 space-y-2 text-sm">
              <li><Link href="/calendar" className="text-[var(--brand)] underline">Urlaub eintragen oder iCal-Kalender übernehmen</Link></li>
              <li><Link href="/security" className="text-[var(--brand)] underline">Anmeldung mit Passkey oder zweitem Faktor schützen</Link></li>
              {account.admin && <li><Link href="/admin" className="text-[var(--brand)] underline">Zur Administration</Link></li>}
            </ul>
            <button onClick={() => router.push("/")} className={"mt-5 " + primaryButton}>Zur Startseite</button>
          </>
        ) : (
          <form onSubmit={next} onChange={() => setError("")} noValidate>
            {step === 0 && (
              <>
                <Hint>In wenigen Schritten ist Zeitlotse startklar: Arbeitszeit, Feiertage und dein bisheriges Gleitzeitkonto.</Hint>
                <Hint>Gespeichert wird erst am Ende. Alles lässt sich später in den Einstellungen und im Kalender ändern.</Hint>
                {deviceZone && deviceZone !== timezone && !account.hasWorkdays && (
                  <div className="mt-4 rounded-xl border border-[var(--line)] p-3 text-sm">
                    <p>Dein Konto nutzt die Zeitzone <strong>{timezone}</strong>, dein Gerät <strong>{deviceZone}</strong>. Nach der ersten Buchung lässt sie sich nicht mehr ändern.</p>
                    <button type="button" onClick={() => { setTimezone(deviceZone); setStartsOn(todayIn(deviceZone)); }} className="mt-2 text-[var(--brand)] underline">{deviceZone} übernehmen</button>
                  </div>
                )}
              </>
            )}

            {step === 1 && (account.hasSchedule ? <Hint>Du hast bereits ein Arbeitszeitmodell. Es bleibt unverändert, ändern kannst du es in den Einstellungen.</Hint> : (
              <>
                <Hint>Wie viel arbeitest du laut Vertrag? Daraus berechnet Zeitlotse deine Plus- und Minusstunden.</Hint>
                {perDay ? (
                  <div className="mt-4 grid grid-cols-2 gap-3">
                    {weekdays.map((name, index) => <Field key={name} label={name + " (Stunden)"} value={perDay[index]} onChange={(event) => setPerDay(perDay.map((text, position) => position === index ? event.target.value : text))} />)}
                  </div>
                ) : (
                  <>
                    <div className="mt-4 grid"><Field label="Stunden pro Woche" value={week} onChange={(event) => setWeek(event.target.value)} /></div>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {["20", "30", "35", "38,5", "40"].map((preset) => <button key={preset} type="button" aria-pressed={week === preset} onClick={() => { setWeek(preset); setError(""); }} className="rounded-full border border-[var(--line)] px-3 py-1 text-sm aria-pressed:border-[var(--brand)] aria-pressed:font-bold">{preset} h</button>)}
                    </div>
                    <DayPicker legend="Arbeitstage" value={workdays} onChange={setWorkdays} />
                  </>
                )}
                <p className="mt-3 text-sm" aria-live="polite">{perDay || !total ? "Insgesamt " + hours(total) + " h pro Woche" : "Das sind " + hours(Math.max(...minutes)) + " h pro Arbeitstag."}</p>
                <button type="button" onClick={() => setPerDay(perDay ? null : minutes.map(hours))} className="mt-2 text-sm text-[var(--brand)] underline">{perDay ? "Gleichmäßig verteilen" : "Stunden je Tag unterschiedlich"}</button>
                <div className="mt-4 grid"><Field label="Gilt ab" type="date" value={startsOn} onChange={(event) => setStartsOn(event.target.value)} /></div>
                <Hint>Wähle einen früheren Tag, wenn du vergangene Zeiten nachtragen möchtest.</Hint>
              </>
            ))}

            {step === 2 && (
              <>
                <Hint>An gesetzlichen Feiertagen wird dir die Sollzeit automatisch gutgeschrieben.</Hint>
                <div className="mt-4 grid gap-2 sm:grid-cols-2">
                  <Choice name="holidays" checked={holidays} onChange={() => setHolidays(true)} title="Eintragen">Für dieses und das nächste Jahr</Choice>
                  <Choice name="holidays" checked={!holidays} onChange={() => setHolidays(false)} title="Nicht eintragen">Geht später im Kalender</Choice>
                </div>
                {holidays && <div className="mt-4 grid"><Select label="Bundesland, in dem du arbeitest" value={state} onChange={(event) => setState(event.target.value)} options={[["", "Bitte wählen …"], ...federalStates]} /></div>}
                {holidays && <p className="mt-3 text-xs text-[var(--muted)]">Die Daten kommen vom Dienst Nager.Date. Feiertage einzelner Gemeinden sind nicht enthalten.</p>}
              </>
            )}

            {step === 3 && (
              <>
                <Hint>Bist du Azubi?</Hint>
                <div className="mt-4 grid gap-2 sm:grid-cols-2">
                  <Choice name="apprentice" checked={!apprentice} onChange={() => chooseApprentice(false)} title="Nein">Weiter ohne Berufsschule</Choice>
                  <Choice name="apprentice" checked={apprentice} onChange={() => chooseApprentice(true)} title="Ja">Ich mache eine Ausbildung</Choice>
                </div>
                {apprentice && (
                  <>
                    <div className="mt-4 grid"><Field label="Nur unter 18: dein 18. Geburtstag (optional)" type="date" value={minorUntil} onChange={(event) => setMinorUntil(event.target.value)} /></div>
                    <Hint>Bis dahin weist dich Zeitlotse auf die strengeren Arbeitszeitregeln für Jugendliche hin.</Hint>
                    <h2 className="mt-5 font-bold">Berufsschule</h2>
                    <Hint>Gehst du an festen Wochentagen zur Berufsschule?</Hint>
                    <div className="mt-4 grid gap-2 sm:grid-cols-2">
                      <Choice name="school" checked={!weekly} onChange={() => setWeekly(false)} title="Nein">Oder Blockunterricht: den trägst du im Kalender ein</Choice>
                      <Choice name="school" checked={weekly} onChange={() => setWeekly(true)} title="Ja, jede Woche">Die Schultage werden eingetragen</Choice>
                    </div>
                  </>
                )}
                {school && (
                  <>
                    <DayPicker legend="Schultage" value={schoolDays} onChange={setSchoolDays} />
                    <div className="mt-4 grid gap-3 sm:grid-cols-2">
                      <Field label="Angerechnete Stunden pro Schultag" value={schoolHours} onChange={(event) => setSchoolHours(event.target.value)} />
                      <Field label="Eintragen bis" type="date" value={schoolEnd} onChange={(event) => setSchoolEnd(event.target.value)} />
                    </div>
                    <Hint>Feiertage werden ausgelassen, sofern du sie eintragen lässt. Schulferien kennt Zeitlotse nicht, diese Tage löschst du im Kalender.</Hint>
                  </>
                )}
                {apprentice && account.hasTemplates && <Hint>Du hast bereits Schultage als Vorlage. Wähle hier nur zusätzliche Wochentage.</Hint>}
              </>
            )}

            {step === 4 && (
              <>
                <Hint>Was möchtest du im Kalender eintragen können? Wähle nur, was du brauchst. In den Einstellungen änderst du die Auswahl jederzeit.</Hint>
                <KindPicker value={kinds} onChange={setKinds} />
              </>
            )}

            {step === 5 && (
              <>
                <Hint>Alles hier ist freiwillig.</Hint>
                {!account.hasLedger && (
                  <>
                    <h2 className="mt-4 font-bold">Bisheriges Gleitzeitkonto</h2>
                    <div className="mt-2 grid grid-cols-2 gap-3">
                      <Select label="Du startest mit" value={minus ? "minus" : "plus"} onChange={(event) => setMinus(event.target.value === "minus")} options={[["plus", "Plusstunden"], ["minus", "Minusstunden"]]} />
                      <Field label="Stunden, z. B. 12:30" value={balance} onChange={(event) => setBalance(event.target.value)} />
                    </div>
                  </>
                )}
                <h2 className="mt-5 font-bold">Stundenanzeige</h2>
                <div className="mt-2 grid"><Select label="Dauern anzeigen als" value={timeFormat} onChange={(event) => setTimeFormat(event.target.value as TimeFormat)} options={[["clock", "Stunden und Minuten (7:30)"], ["decimal", "Dezimalstunden (7,50)"]]} /></div>
                <h2 className="mt-5 font-bold">Angaben für den Arbeitszeitnachweis (PDF)</h2>
                <div className="mt-2 grid gap-3">
                  <Field label="Arbeitgeber (optional)" maxLength={120} value={details.employer} onChange={(event) => setDetails({ ...details, employer: event.target.value })} />
                  <Field label="Personalnummer (optional)" maxLength={40} value={details.personnelNumber} onChange={(event) => setDetails({ ...details, personnelNumber: event.target.value })} />
                  <Field label="Zeitausweisnummer (optional)" maxLength={40} value={details.timeCardNumber} onChange={(event) => setDetails({ ...details, timeCardNumber: event.target.value })} />
                </div>
              </>
            )}

            {step === 6 && (
              <>
                <Hint>Passt alles? Erst jetzt wird gespeichert.</Hint>
                <Summary rows={summary} onEdit={(target) => { setError(""); setStep(target); }} />
              </>
            )}

            {error && <ErrorBox>{error}</ErrorBox>}
            <div className="mt-6 flex flex-wrap justify-between gap-2">
              {step === 0
                ? <button type="button" disabled={busy} onClick={() => void skip()} className={secondaryButton}>Später einrichten</button>
                : <button type="button" disabled={busy} onClick={back} className={secondaryButton}>Zurück</button>}
              <button disabled={busy} className={primaryButton}>{step === 0 ? "Los geht’s" : step < steps.length ? "Weiter" : busy ? "Wird gespeichert …" : "Einrichtung abschließen"}</button>
            </div>
          </form>
        )}
      </section>
      {step === 0 && <p className="mt-3 text-xs text-[var(--muted)]">Du findest den Assistenten auch später in den Einstellungen.</p>}
    </main>
  );
}
