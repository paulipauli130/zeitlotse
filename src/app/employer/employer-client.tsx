"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Disclosure, Field, Hint, listClass, primaryButton, rowClass, secondaryButton, Section } from "@/app/settings/ui";
import { useHours } from "@/components/time-format";
import { apiFetch, errorText } from "@/lib/api-client";
import { formatCalendarDate, parseHours, todayIn } from "@/lib/format";

type Employee = { id: string; name: string; email: string; personnelNumber: string | null; role: "admin" | "user"; locked: boolean; from: string; self: boolean; state: "active" | "uninformed" | "invited"; code: string };
type Figures = { id: string; from: string; targetMinutes: number; actualMinutes: number; lifetimeBalanceMinutes: number; openDays: number; today: "working" | "absent" | null };
type Staff = { employees: Employee[]; requested: string[] };

const states = { active: "", uninformed: "Hinweis noch nicht bestätigt", invited: "Eingeladen, noch kein Passwort" };
const newPerson = { name: "", email: "", personnelNumber: "", week: "" };

export function EmployerClient({ timezone }: { timezone: string }) {
  const hours = useHours();
  const [staff, setStaff] = useState<Staff | null>(null);
  const [period, setPeriod] = useState(() => { const to = todayIn(timezone); return { from: to.slice(0, 7) + "-01", to }; });
  const [figures, setFigures] = useState<Map<string, Figures> | null>(null);
  const [password, setPassword] = useState("");
  const [person, setPerson] = useState(newPerson);
  const [code, setCode] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => setStaff(await apiFetch<Staff>("/api/v1/employer/employees")), []);
  useEffect(() => { void Promise.resolve().then(load).catch((error: unknown) => setMessage(errorText(error))); }, [load]);
  const query = "?from=" + period.from + "&to=" + period.to;
  const show = async () => setFigures(new Map((await apiFetch<{ people: Figures[] }>("/api/v1/employer/overview" + query)).people.map((row) => [row.id, row])));

  async function run(task: () => Promise<string | void>) {
    setBusy(true);
    setMessage("");
    try { setMessage(await task() ?? ""); } catch (error) { setMessage(errorText(error)); } finally { setBusy(false); }
  }
  const manage = <T,>(body: object) => apiFetch<T>("/api/v1/admin/employees", { method: "POST", body: { ...body, currentPassword: password } });
  const invited = ({ code: account, mailSent }: { code: string; mailSent: boolean }) => mailSent
    ? "Einladung verschickt. Kontokennung: " + account + "."
    : "Das Konto " + account + " besteht, aber die Einladung konnte nicht verschickt werden. Prüfe den E-Mail-Versand und sende sie erneut.";

  const create = (event: React.FormEvent) => {
    event.preventDefault();
    void run(async () => {
      const weekMinutes = person.week.trim() ? parseHours(person.week, 5 * 1440) : undefined;
      if (weekMinutes === null) throw new Error("Bitte gib die Wochenstunden zum Beispiel als 39 oder 38,5 ein.");
      const result = await manage<{ code: string; mailSent: boolean }>({ action: "create", name: person.name, email: person.email, personnelNumber: person.personnelNumber, weekMinutes });
      setPerson(newPerson);
      await load();
      return invited(result);
    });
  };

  /** One person after the other: a problem with one does not stop the rest. */
  const closeAll = () => {
    const people = staff?.employees.filter((employee) => employee.state === "active" && employee.from <= period.to) ?? [];
    if (!window.confirm("Alle offenen Tage vom " + formatCalendarDate(period.from) + " bis " + formatCalendarDate(period.to) + " für " + people.length + " Personen abschließen? Der heutige Tag bleibt offen.\n\nAn Arbeitstagen, für die nichts erfasst ist, wird die volle Sollzeit abgezogen.")) return;
    void run(async () => {
      let closed = 0;
      const problems: string[] = [];
      for (const { id, name, from } of people) {
        try {
          const result = await apiFetch<{ dates: string[]; skipped: Array<{ date: string }> }>("/api/v1/employer/" + id + "/workdays/close-range", { method: "POST", body: { from: from > period.from ? from : period.from, to: period.to, currentPassword: password } });
          closed += result.dates.length;
          if (result.skipped.length) problems.push(name + " (offen: " + result.skipped.map((day) => formatCalendarDate(day.date)).join(", ") + ")");
        } catch (error) { problems.push(name + " (" + errorText(error) + ")"); }
      }
      if (figures) await show();
      return closed + (closed === 1 ? " Tag" : " Tage") + " abgeschlossen." + (problems.length ? " Bitte prüfen: " + problems.join("; ") : "");
    });
  };

  return (
    <main className="zeit-settings-page mx-auto max-w-4xl">
      <h1 className="mt-2 text-3xl font-bold">Mitarbeitende</h1>
      <Hint>Öffnest du Zeiten, steht das mit deinem Namen im Protokoll der jeweiligen Person. Diese Namensliste wird nicht protokolliert.</Hint>
      {message && <p role="status" className="sticky top-2 z-10 mt-4 rounded-xl border border-[var(--line)] bg-slate-50 p-3 text-sm shadow-sm">{message}</p>}
      <div className="mt-4 grid sm:max-w-sm"><Field label="Dein Passwort für Änderungen" type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} /></div>

      <Section title={"Übersicht" + (staff ? " (" + staff.employees.length + ")" : "")}>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <Field label="Von" type="date" value={period.from} onChange={(event) => { setPeriod({ ...period, from: event.target.value }); setFigures(null); }} />
          <Field label="Bis" type="date" value={period.to} onChange={(event) => { setPeriod({ ...period, to: event.target.value }); setFigures(null); }} />
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <button disabled={busy || !period.from || !period.to} onClick={() => void run(show)} className={secondaryButton}>Zeiten anzeigen</button>
          <button disabled={busy || !password || !period.from || !period.to || !staff?.employees.length} onClick={closeAll} className={secondaryButton}>Zeitraum für alle abschließen</button>
        </div>
        <ul className={listClass}>
          {staff?.employees.map((employee) => {
            const row = figures?.get(employee.id);
            return (
              <li key={employee.id} className={rowClass}>
                <span>
                  {employee.state === "active" ? <Link href={"/employer/" + employee.id} className="font-bold text-[var(--brand)] underline">{employee.name}</Link> : <strong>{employee.name}</strong>}{employee.self && " (du)"}
                  {employee.role === "admin" && " · Administrator"}{employee.locked && " · Gesperrt"}{row?.today && <strong> · {row.today === "working" ? "arbeitet" : "abwesend"}</strong>}
                  <span className="block text-xs text-[var(--muted)]">{[employee.email, employee.personnelNumber && "Nr. " + employee.personnelNumber, "Kennung " + employee.code, "seit " + formatCalendarDate(employee.from), states[employee.state]].filter(Boolean).join(" · ")}</span>
                  {row && <span className="mt-1 block tabular-nums">Ist {hours(row.actualMinutes)} h · Soll {hours(row.targetMinutes)} h · Konto {hours(row.lifetimeBalanceMinutes)} h · {row.openDays === 1 ? "1 offener Tag" : row.openDays + " offene Tage"}</span>}
                </span>
                {employee.state === "invited" && <button disabled={busy || !password} onClick={() => void run(async () => invited(await manage({ action: "invite_again", userId: employee.id })))} className={"text-sm " + secondaryButton}>Einladung erneut senden</button>}
              </li>
            );
          })}
          {staff && !staff.employees.length && <li className="py-2 text-[var(--muted)]">Noch keine Mitarbeitenden. Lege unten das erste Konto an.</li>}
        </ul>
        <p className="mt-3 text-xs text-[var(--muted)]">Sperren, löschen und weitere Administratoren ernennen, zum Beispiel für die Personalabteilung: <Link href="/admin#users" className="underline">Administration → Nutzerverwaltung</Link>, dort anhand der Kennung.</p>
      </Section>

      <Section title="Konto anlegen">
        <Hint>Die Person bekommt eine E-Mail und legt ihr Passwort selbst fest. Du erfährst es nicht.</Hint>
        <form onSubmit={create}>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <Field label="Name" required minLength={2} maxLength={100} autoComplete="off" value={person.name} onChange={(event) => setPerson({ ...person, name: event.target.value })} />
            <Field label="E-Mail-Adresse" type="email" required maxLength={255} autoComplete="off" value={person.email} onChange={(event) => setPerson({ ...person, email: event.target.value })} />
            <Field label="Personalnummer (optional)" maxLength={40} autoComplete="off" value={person.personnelNumber} onChange={(event) => setPerson({ ...person, personnelNumber: event.target.value })} />
            <Field label="Stunden pro Woche (optional)" placeholder="sonst wie in den Vorgaben" value={person.week} onChange={(event) => setPerson({ ...person, week: event.target.value })} />
          </div>
          <button disabled={busy || !password} className={"mt-4 " + primaryButton}>Konto anlegen und einladen</button>
        </form>
      </Section>

      <Disclosure title="Bestehendes Konto anfragen">
        <Hint>Wer Zeitlotse schon privat nutzt, findet unter Einstellungen die eigene Kontokennung. Erst wenn die Person zustimmt, siehst du ihre Daten, und nur ab diesem Tag.</Hint>
        <form className="mt-3 flex flex-wrap items-end gap-2" onSubmit={(event) => { event.preventDefault(); void run(async () => { await manage({ action: "request", code }); setCode(""); await load(); return "Anfrage gestellt. Die Person sieht sie beim nächsten Öffnen von Zeitlotse."; }); }}>
          <Field label="Kontokennung" required placeholder="1A2B-3C4D" maxLength={20} value={code} onChange={(event) => setCode(event.target.value)} />
          <button disabled={busy || !password} className={secondaryButton}>Anfragen</button>
        </form>
        {Boolean(staff?.requested.length) && <ul className={listClass}>{staff!.requested.map((account) => <li key={account} className={rowClass}><span>{account} · wartet auf Antwort</span><button disabled={busy || !password} onClick={() => void run(async () => { await manage({ action: "withdraw", code: account }); await load(); return "Anfrage zurückgezogen."; })} className={"text-sm " + secondaryButton}>Zurückziehen</button></li>)}</ul>}
      </Disclosure>
    </main>
  );
}
