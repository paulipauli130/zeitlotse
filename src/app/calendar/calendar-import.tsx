import { useRef, useState } from "react";
import { useHours } from "@/components/time-format";
import type { SectionProps } from "@/app/settings/types";
import { deleteLink, editLink, Field, Hint, listClass, primaryButton, rowClass, secondaryButton, Select, useList } from "@/app/settings/ui";
import { eachDay, kindLabels, type EntryKind } from "@/domain/calendar/entries";
import type { ImportedEvent } from "@/domain/calendar/ical";
import { useAccount } from "@/components/account";
import { formatCalendarDate, parseDuration } from "@/lib/format";
import type { CalendarEntry } from "./types";

type StoredLink = { id: string; name: string; host: string | null };
type Item = { kind: EntryKind; startsOn: string; endsOn: string; description?: string | null; durationMinutes?: number; creditMinutes?: number };
type Choice = EntryKind | "";
const eventDate = (event: ImportedEvent) => formatCalendarDate(event.startsOn) + (event.endsOn !== event.startsOn ? " – " + formatCalendarDate(event.endsOn) : "") + (event.time ? ", " + event.time.from + "–" + event.time.to : "");

type Props = SectionProps & { offered: EntryKind[]; year: string; entries: Map<string, CalendarEntry>; standby: Map<string, CalendarEntry>; onImported: () => Promise<void> };

export function CalendarImport({ offered, year, timezone, busy, run, entries, standby, onImported }: Props) {
  const hours = useHours();
  const kindOptions: Array<[string, string]> = [["", "Nicht übernehmen"], ...offered.map((kind): [string, string] => [kind, kindLabels[kind]])];
  const { api, employer } = useAccount();
  const links = useList<StoredLink>(employer ? null : "/api/v1/calendar/links");
  const [linkForm, setLinkForm] = useState({ name: "", url: "" });
  const [source, setSource] = useState("");
  const [events, setEvents] = useState<ImportedEvent[]>([]);
  const [choices, setChoices] = useState<Record<string, Choice>>({});
  const [schoolHours, setSchoolHours] = useState(() => hours(480));
  const [share, setShare] = useState("0");
  const requestRef = useRef({ content: "", key: "" });

  async function preview(content: string, name: string) {
    // Loaded on demand: only people who import a calendar need the parser.
    const { guessKind, parseCalendar } = await import("@/domain/calendar/ical");
    const result = parseCalendar(content, timezone, year + "-01-01", year + "-12-31");
    setSource(name);
    setEvents(result.events);
    setChoices(Object.fromEntries(result.events.map((event, index) => {
      const kind = guessKind(event.title);
      return [index, kind && offered.includes(kind) && !isTaken(event, kind) ? kind : ""];
    })));
    if (!result.events.length) return "Im Kalender „" + name + "“ gibt es für " + year + " keine Termine.";
    return result.events.length + " Termine für " + year + " gefunden." + (result.truncated ? " Der Kalender enthält mehr Termine, als auf einmal angezeigt werden." : "") + " Wähle aus, was übernommen werden soll.";
  }

  const isTaken = (event: ImportedEvent, kind: EntryKind) => kind === "standby" ? standby.has(event.startsOn) : eachDay(event.startsOn, event.endsOn).slice(0, 367).every((date) => entries.has(date));
  const chosen = events.flatMap((event, index) => choices[index] ? [{ event, kind: choices[index] as EntryKind }] : []);
  const has = (kind: EntryKind) => chosen.some((item) => item.kind === kind);
  const credit = parseDuration(schoolHours);
  const percent = /^\d{1,3}$/.test(share.trim()) && Number(share) <= 100 ? Number(share) : null;

  const save = () => run(async () => {
    const { standbyDays } = await import("@/domain/calendar/ical");
    const items = chosen.flatMap(({ event, kind }): Item[] => {
      const description = event.title === kindLabels[kind] ? null : event.title;
      if (kind === "standby") return standbyDays(event).map(({ date, minutes }) => ({ kind, startsOn: date, endsOn: date, description, durationMinutes: minutes, creditMinutes: Math.round(minutes * (percent ?? 0) / 100) }));
      const base = { kind, startsOn: event.startsOn, endsOn: event.endsOn };
      return [kind === "school" ? { ...base, creditMinutes: credit ?? 480 } : { ...base, description }];
    });
    const content = JSON.stringify(items);
    if (requestRef.current.content !== content) requestRef.current = { content, key: crypto.randomUUID() };
    const result = await api<{ created: number; skipped: number }>("/api/v1/calendar/import", { method: "POST", body: { items, idempotencyKey: requestRef.current.key } });
    requestRef.current = { content: "", key: "" };
    setEvents([]);
    setChoices({});
    await onImported();
    return result.created + (result.created === 1 ? " Tag" : " Tage") + " übernommen." + (result.skipped ? " " + result.skipped + " bereits belegte oder abgeschlossene Tage blieben unverändert." : "");
  });

  return (
    <>
      <Hint>Übernimm Termine für {year} aus Google, Apple, Outlook oder dem Kalender deiner Schule. Du siehst zuerst eine Vorschau und entscheidest, was eingetragen wird.</Hint>
      <h3 className="mt-5 font-semibold">Datei (.ics)</h3>
      <input
        type="file" accept=".ics,text/calendar" aria-label="iCal-Datei auswählen" disabled={busy} className="mt-2 block w-full text-sm file:mr-3 file:cursor-pointer file:rounded-lg file:border-0 file:bg-[var(--brand-dark)] file:px-4 file:py-2 file:font-semibold file:text-white"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void run(async () => {
            if (file.size > 2 * 1024 * 1024) throw new Error("Die Datei ist größer als 2 MB.");
            return preview(await file.text(), file.name);
          });
        }}
      />
      <p className="mt-1 text-xs text-[var(--muted)]">Die Datei wird in deinem Browser gelesen. An den Server gehen nur die Termine, die du übernimmst.</p>

      {!employer && <>
      <h3 className="mt-6 font-semibold">Gespeicherte Links</h3>
      {links.error}
      <ul className={listClass}>
        {links.items.map((link) => (
          <li key={link.id} className={rowClass}>
            <span><strong>{link.name}</strong> · {link.host ?? "nicht mehr lesbar"}</span>
            <span className="flex gap-3">
              <button disabled={busy} className={editLink} onClick={() => void run(async () => preview((await api<{ content: string }>("/api/v1/calendar/links/fetch", { method: "POST", body: { id: link.id } })).content, link.name))}>Termine abrufen</button>
              <button disabled={busy} className={deleteLink} onClick={() => { if (window.confirm("Link „" + link.name + "“ löschen? Übernommene Einträge bleiben erhalten.")) void run(async () => { await api("/api/v1/calendar/links", { method: "DELETE", body: { id: link.id } }); await links.load(); return "Kalenderlink gelöscht."; }); }}>Löschen</button>
            </span>
          </li>
        ))}
        {!links.items.length && <li className="py-2 text-[var(--muted)]">Noch kein Link gespeichert.</li>}
      </ul>
      <form className="mt-3" onSubmit={(event) => {
        event.preventDefault();
        void run(async () => {
          await api("/api/v1/calendar/links", { method: "POST", body: linkForm });
          setLinkForm({ name: "", url: "" });
          await links.load();
          return "Kalenderlink gespeichert. Mit „Termine abrufen“ siehst du die Vorschau.";
        });
      }}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Name" required maxLength={80} placeholder="z. B. Dienstplan" value={linkForm.name} onChange={(event) => setLinkForm({ ...linkForm, name: event.target.value })} />
          <Field label="iCal-Link" required maxLength={2000} inputMode="url" autoComplete="off" placeholder="https://… oder webcal://…" value={linkForm.url} onChange={(event) => setLinkForm({ ...linkForm, url: event.target.value })} />
        </div>
        <button disabled={busy} className={"mt-3 " + secondaryButton}>Link speichern</button>
        <p className="mt-2 text-xs text-[var(--muted)]">Der Link wird verschlüsselt gespeichert und nur abgerufen, wenn du es anforderst. Der Anbieter sieht dabei die Adresse des Servers.</p>
      </form>
      </>}

      {events.length > 0 && (
        <div className="mt-6 border-t border-[var(--line)] pt-5">
          <h3 className="font-semibold">Vorschau: {source}</h3>
          <div className="mt-3 grid sm:max-w-xs"><Select label="Alle Termine eintragen als" value="keep" onChange={(event) => setChoices(Object.fromEntries(events.map((item, index) => [index, event.target.value as Choice])))} options={[["keep", "Bitte wählen …"], ...kindOptions]} /></div>
          <ul className={listClass + " max-h-96 overflow-y-auto"}>
            {events.map((event, index) => {
              const kind = choices[index];
              return (
                <li key={index} className={rowClass}>
                  <span><strong>{event.title}</strong><span className="block text-xs text-[var(--muted)]">{eventDate(event)}{kind === "standby" && " · " + hours(event.minutes) + " h"}{kind && isTaken(event, kind) && " · bereits belegt"}</span></span>
                  <select aria-label={"Eintragen als: " + event.title + ", " + eventDate(event)} value={kind} onChange={(change) => setChoices({ ...choices, [index]: change.target.value as Choice })} className="rounded-lg border border-[var(--line)] px-2 py-1.5 text-sm">
                    {kindOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  </select>
                </li>
              );
            })}
          </ul>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {has("school") && <Field label="Gutschrift pro Berufsschultag (Stunden)" aria-invalid={credit === null} value={schoolHours} onChange={(event) => setSchoolHours(event.target.value)} />}
            {has("standby") && <Field label="Bereitschaft als Arbeitszeit anrechnen (%)" inputMode="numeric" aria-invalid={percent === null} value={share} onChange={(event) => setShare(event.target.value)} />}
          </div>
          <button disabled={busy || !chosen.length || (has("school") && credit === null) || (has("standby") && percent === null)} onClick={() => void save()} className={"mt-4 " + primaryButton}>{chosen.length === 1 ? "1 Termin übernehmen" : chosen.length + " Termine übernehmen"}</button>
        </div>
      )}
    </>
  );
}
