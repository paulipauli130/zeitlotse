import { describe, expect, it } from "vitest";
import { guessKind, parseCalendar, standbyDays } from "./ical";

const calendar = (...events: string[]) => ["BEGIN:VCALENDAR", "VERSION:2.0", ...events.flatMap((event, index) => ["BEGIN:VEVENT", "UID:" + (event.includes("UID:") ? "" : "e" + index), ...event.split("\n"), "END:VEVENT"]).filter((line) => line !== "UID:"), "END:VCALENDAR"].join("\r\n");
const read = (content: string, from = "2027-01-01", to = "2027-12-31") => parseCalendar(content, "Europe/Berlin", from, to).events;

describe("iCal import", () => {
  it("reads all-day events with the exclusive end date", () => {
    const [vacation, single] = read(calendar("SUMMARY:Urlaub Ostsee\nDTSTART;VALUE=DATE:20270705\nDTEND;VALUE=DATE:20270717", "SUMMARY:Neujahr\nDTSTART;VALUE=DATE:20270101")).reverse();
    expect(vacation).toMatchObject({ title: "Urlaub Ostsee", startsOn: "2027-07-05", endsOn: "2027-07-16", time: null });
    expect(single).toMatchObject({ startsOn: "2027-01-01", endsOn: "2027-01-01" });
  });

  it("converts times to the account's time zone", () => {
    const events = read(calendar(
      "SUMMARY:UTC\nDTSTART:20270701T230000Z\nDTEND:20270702T010000Z",
      "SUMMARY:Zone\nDTSTART;TZID=America/New_York:20270801T200000\nDTEND;TZID=America/New_York:20270801T210000",
      "SUMMARY:Ohne Zone\nDTSTART:20270901T080000\nDTEND:20270901T100000",
    ));
    expect(events.map(({ startsOn, time, minutes }) => [startsOn, time?.from, time?.to, minutes])).toEqual([
      ["2027-07-02", "01:00", "03:00", 120], ["2027-08-02", "02:00", "03:00", 60], ["2027-09-01", "08:00", "10:00", 120],
    ]);
  });

  it("writes out recurring events with exceptions and stays within the period", () => {
    const events = read(calendar(
      "UID:s\nSUMMARY:Berufsschule\nDTSTART;TZID=Europe/Berlin:20260901T080000\nDTEND;TZID=Europe/Berlin:20260901T130000\nRRULE:FREQ=WEEKLY;BYDAY=TU\nEXDATE;TZID=Europe/Berlin:20270112T080000",
      "UID:s\nRECURRENCE-ID;TZID=Europe/Berlin:20270119T080000\nSUMMARY:Berufsschule verlegt\nDTSTART;TZID=Europe/Berlin:20270120T080000\nDTEND;TZID=Europe/Berlin:20270120T130000",
      "UID:s\nRECURRENCE-ID;TZID=Europe/Berlin:20270126T080000\nSTATUS:CANCELLED\nSUMMARY:Berufsschule\nDTSTART;TZID=Europe/Berlin:20270126T080000\nDTEND;TZID=Europe/Berlin:20270126T130000",
    ), "2027-01-01", "2027-02-03");
    expect(events.map((event) => event.startsOn)).toEqual(["2027-01-05", "2027-01-20", "2027-02-02"]);
  });

  it("limits the number of events and rejects other files", () => {
    const { events, truncated } = parseCalendar(calendar("SUMMARY:Oft\nDTSTART:20270101T000000Z\nDTEND:20270101T000100Z\nRRULE:FREQ=MINUTELY"), "Europe/Berlin", "2027-01-01", "2027-12-31");
    expect([events.length, truncated]).toEqual([400, true]);
    expect(() => read("<html>")).toThrow("iCal");
    expect(() => read("")).toThrow("iCal");
  });

  it("books standby on the day it starts", () => {
    const [night, weekend] = read(calendar("SUMMARY:Rufbereitschaft\nDTSTART:20270111T160000\nDTEND:20270112T070000", "SUMMARY:Winterdienst\nDTSTART:20270115T160000\nDTEND:20270118T070000"));
    expect(standbyDays(night)).toEqual([{ date: "2027-01-11", minutes: 900 }]);
    expect(standbyDays(weekend)).toEqual([{ date: "2027-01-15", minutes: 1440 }, { date: "2027-01-16", minutes: 1440 }, { date: "2027-01-17", minutes: 900 }]);
  });

  it("suggests a kind from the title", () => {
    expect(["Rufbereitschaft KW 3", "Sommerurlaub", "Sonderurlaub Umzug", "Karfreitag", "Berufsschule", "Unbezahlter Urlaub", "Freistellung Prüfung", "Zahnarzt"].map(guessKind)).toEqual(["standby", "vacation", "day_off", "public_holiday", "school", "leave_unpaid", "leave_paid", null]);
  });
});
