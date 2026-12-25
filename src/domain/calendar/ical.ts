import ICAL from "ical.js";
import { eachDay, type EntryKind } from "./entries";
import { addDays } from "@/domain/time/calendar";
import { zonedDateTimeToIso } from "@/domain/time/zoned-date-time";

export const MAX_CALENDAR_BYTES = 2 * 1024 * 1024;
const MAX_EVENTS = 400;
const MAX_STEPS = 20_000;

export type ImportedEvent = {
  id: string;
  title: string;
  startsOn: string;
  endsOn: string;
  /** Start and end within the account's time zone; null for all-day events. */
  time: { from: string; to: string } | null;
  /** Length of a timed event in minutes; all-day events count 24 hours per day. */
  minutes: number;
};

const hints: Array<[EntryKind, RegExp]> = [
  ["standby", /bereitschaft|winterdienst|notdienst|on.?call/i],
  ["school", /berufsschule|berufskolleg|blockunterricht|schultag|\bbs\b/i],
  ["public_holiday", /feiertag|neujahr|karfreitag|ostermontag|pfingstmontag|himmelfahrt|fronleichnam|tag der arbeit|tag der deutschen einheit|weihnachtstag|allerheiligen|reformationstag|heilige drei/i],
  ["flex_day", /gleittag|gleitzeit|überstunden|zeitausgleich/i],
  ["leave_unpaid", /unbezahlt/i],
  ["leave_paid", /freistellung|freigestellt/i],
  ["sickness", /krank|arbeitsunfähig/i],
  ["vacation", /urlaub|vacation/i],
  ["day_off", /\bfrei\b|freier tag|sonderurlaub/i],
];

/** Suggests what an event could be, judging by its title. Unknown events are not preselected. */
export const guessKind = (title: string): EntryKind | null => (/sonderurlaub/i.test(title) ? "day_off" : hints.find(([, pattern]) => pattern.test(title))?.[0] ?? null);

/** Reads the events of a calendar file between two dates, with recurring events written out. */
export function parseCalendar(content: string, timeZone: string, from: string, to: string): { events: ImportedEvent[]; truncated: boolean } {
  let root: ICAL.Component;
  try { root = new ICAL.Component(ICAL.parse(content.replace(/^\uFEFF/, "").trim())); }
  catch { throw new Error("Die Datei ist kein lesbarer iCal-Kalender."); }
  if (root.name !== "vcalendar") throw new Error("Die Datei ist kein lesbarer iCal-Kalender.");

  const components = root.getAllSubcomponents("vevent");
  const masters = components.filter((component) => !component.hasProperty("recurrence-id"));
  const exceptions = components.filter((component) => component.hasProperty("recurrence-id"));
  const events: ImportedEvent[] = [];
  let steps = 0;
  let truncated = false;

  const add = (event: ICAL.Event, start: ICAL.Time, end: ICAL.Time) => {
    if (String(event.component.getFirstPropertyValue("status") ?? "").toUpperCase() === "CANCELLED") return;
    // Cheap check first: a long series may have thousands of dates outside the period.
    if (dateText(end ?? start) < addDays(from, -1)) return;
    const imported = toEvent(event, start, end, timeZone);
    if (!imported || imported.endsOn < from || imported.startsOn > to) return;
    if (events.length >= MAX_EVENTS) { truncated = true; return; }
    events.push(imported);
  };

  for (const component of masters) {
    try {
      const uid = component.getFirstPropertyValue("uid");
      const event = new ICAL.Event(component, { exceptions: exceptions.filter((exception) => exception.getFirstPropertyValue("uid") === uid), strictExceptions: false });
      if (!event.startDate) continue;
      if (!event.isRecurring()) { add(event, event.startDate, event.endDate); continue; }
      const iterator = event.iterator();
      for (let next = iterator.next(); next; next = iterator.next()) {
        if (++steps > MAX_STEPS) truncated = true;
        if (truncated) break;
        // One day of tolerance, because the date in the account's time zone can differ.
        if (dateText(next) > addDays(to, 1)) break;
        const occurrence = event.getOccurrenceDetails(next);
        add(occurrence.item, occurrence.startDate, occurrence.endDate);
      }
    } catch { /* One broken event must not hide all others. */ }
  }
  events.sort((a, b) => (a.startsOn + (a.time?.from ?? "")).localeCompare(b.startsOn + (b.time?.from ?? "")));
  return { events, truncated };
}

const formatters = new Map<string, Intl.DateTimeFormat>();
/** Creating a formatter is slow, so each time zone gets one. */
function formatterFor(timeZone: string): Intl.DateTimeFormat {
  const formatter = formatters.get(timeZone) ?? new Intl.DateTimeFormat("en-GB", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  formatters.set(timeZone, formatter);
  return formatter;
}

const pad = (value: number) => String(value).padStart(2, "0");
const dateText = (time: ICAL.Time) => String(time.year).padStart(4, "0") + "-" + pad(time.month) + "-" + pad(time.day);

function toEvent(event: ICAL.Event, start: ICAL.Time, end: ICAL.Time, timeZone: string): ImportedEvent | null {
  const title = String(event.summary ?? "").trim().slice(0, 200) || "Ohne Titel";
  if (start.isDate) {
    const startsOn = dateText(start);
    // The end of an all-day event is the day after the last one.
    const last = end ? addDays(dateText(end), -1) : startsOn;
    const endsOn = last > startsOn ? last : startsOn;
    return { id: event.uid + "|" + startsOn, title, startsOn, endsOn, time: null, minutes: 1440 * (Math.round((Date.parse(endsOn) - Date.parse(startsOn)) / 864e5) + 1) };
  }
  const zone = String(event.component.getFirstProperty("dtstart")?.getParameter("tzid") ?? "");
  const startsAt = instant(start, zone, timeZone);
  const endsAt = Math.max(startsAt, end ? instant(end, zone, timeZone) : startsAt);
  const local = (value: number) => {
    const parts = Object.fromEntries(formatterFor(timeZone).formatToParts(value).map((part) => [part.type, part.value]));
    return { date: parts.year + "-" + parts.month + "-" + parts.day, time: parts.hour + ":" + parts.minute };
  };
  const first = local(startsAt);
  // An end at midnight does not reach into the next day.
  return {
    id: event.uid + "|" + startsAt, title, startsOn: first.date, endsOn: local(Math.max(startsAt, endsAt - 1)).date,
    time: { from: first.time, to: local(endsAt).time }, minutes: Math.round((endsAt - startsAt) / 60_000),
  };
}

/** Uses the time zone defined in the file, otherwise its name, otherwise the account's time zone. */
function instant(time: ICAL.Time, zone: string, timeZone: string): number {
  if (time.zone && time.zone !== ICAL.Timezone.localTimezone) return time.toUnixTime() * 1000;
  let name = timeZone;
  if (zone) try { new Intl.DateTimeFormat("en", { timeZone: zone }); name = zone; } catch { /* Unknown name. */ }
  return Date.parse(zonedDateTimeToIso(dateText(time) + "T" + pad(time.hour) + ":" + pad(time.minute), name));
}

/**
 * Hours of standby per day. A shift belongs to the day it starts on, so 16:00 to 07:00 stays one
 * entry and does not collide with the next evening. Longer periods are cut every 24 hours.
 */
export function standbyDays(event: ImportedEvent): Array<{ date: string; minutes: number }> {
  if (!event.time) return eachDay(event.startsOn, event.endsOn).map((date) => ({ date, minutes: 1440 }));
  const days: Array<{ date: string; minutes: number }> = [];
  for (let rest = event.minutes, date = event.startsOn; rest > 0; rest -= 1440, date = addDays(date, 1)) days.push({ date, minutes: Math.min(rest, 1440) });
  return days;
}
