import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import * as absences from "@/app/api/v1/absences/route";
import * as calendar from "@/app/api/v1/calendar/route";
import * as profile from "@/app/api/v1/profile/route";
import * as summary from "@/app/api/v1/summary/route";
import * as pdf from "@/app/api/v1/summary/pdf/route";
import * as entries from "@/app/api/v1/time-entries/manual/route";
import { POST as close } from "@/app/api/v1/workdays/close/route";
import { zonedDateTimeToIso } from "@/domain/time/zoned-date-time";
import { loadDayDetails } from "@/server/report-details";
import { call, createUser, day, type TestUser } from "./helpers";

let user: TestUser;
beforeEach(async () => { user = await createUser(); });

const body = (kind: string, startsOn: string, endsOn = startsOn, extra = {}) => ({ kind, startsOn, endsOn, idempotencyKey: randomUUID(), ...extra });
const add = (...values: Parameters<typeof body>) => call(calendar.POST, user, "POST", body(...values));
const list = async (from: string, to: string) => (await call(calendar.GET, user, "GET", undefined, `?from=${from}&to=${to}`)).body;
const at = (date: string, time: string) => zonedDateTimeToIso(date + "T" + time, "Europe/Berlin");
const work = (from: string, to: string, entryType = "work") => call(entries.POST, user, "POST", { entryType, startsAt: from, endsAt: to, reason: "Nachtrag im Test", idempotencyKey: randomUUID() });

describe("calendar", () => {
  it("leaves out occupied and closed days within a vacation", async () => {
    await add("public_holiday", day(-3), day(-3), { description: "Testfeiertag" });
    expect((await call(close, user, "POST", { localDate: day(-5) })).status).toBe(200);
    const result = await add("vacation", day(-6), day(-1));
    expect(result.status).toBe(201);
    expect(result.body.skipped).toEqual([{ date: day(-5), reason: "closed" }, { date: day(-3), reason: "public_holiday" }]);
    const { entries: items, days } = await list(day(-6), day(-1));
    expect(items.map((item: Record<string, string>) => [item.kind, item.startsOn, item.endsOn])).toEqual([
      ["vacation", day(-6), day(-6)], ["vacation", day(-4), day(-4)], ["public_holiday", day(-3), day(-3)], ["vacation", day(-2), day(-1)],
    ]);
    expect(days[1]).toEqual({ date: day(-5), targetMinutes: 480, closed: true });
    expect((await add("sickness", day(-6), day(-1))).status).toBe(409);
  });

  it("does not enter a repeated request again after days were freed", async () => {
    const request = body("vacation", day(1), day(3));
    expect((await call(calendar.POST, user, "POST", request)).body.dates).toHaveLength(3);
    expect((await call(calendar.POST, user, "POST", request)).body).toMatchObject({ repeated: true, dates: [] });
    expect((await list(day(1), day(3))).entries).toHaveLength(1);
  });

  it("enters school on the chosen weekdays only", async () => {
    // 2027-03-01 is a Monday.
    await add("vacation", "2027-03-09");
    const result = await add("school", "2027-03-01", "2027-03-14", { weekdays: [2, 5], creditMinutes: 420 });
    expect(result.body.dates).toEqual(["2027-03-02", "2027-03-05", "2027-03-12"]);
    expect(result.body.skipped).toEqual([{ date: "2027-03-09", reason: "vacation" }]);
    expect((await list("2027-03-02", "2027-03-02")).entries[0]).toMatchObject({ kind: "school", creditMinutes: 420, status: "scheduled" });
    expect((await add("school", "2027-03-20", "2027-03-21")).status).toBe(400);
    expect((await add("school", "2027-03-20")).status).toBe(201);
  });

  it("credits a day off but takes a flex day from the flextime account", async () => {
    await add("day_off", day(-2));
    await add("flex_day", day(-1));
    expect((await call(close, user, "POST", { localDate: day(-2) })).body.balanceMinutes).toBe(0);
    expect((await call(close, user, "POST", { localDate: day(-1) })).body.balanceMinutes).toBe(-480);
    await add("flex_day", day(1));
    const { id } = (await list(day(1), day(1))).entries[0];
    const partial = await call(absences.PATCH, user, "PATCH", { id, partialCreditMinutes: 60 });
    expect(partial.status).toBe(400);
  });

  it("credits paid leave and drops the target on unpaid leave", async () => {
    await add("leave_paid", day(-4));
    await add("leave_unpaid", day(-3), day(-1));
    await work(at(day(-2), "08:00"), at(day(-2), "12:00"));
    await work(at(day(-1), "08:00"), at(day(-1), "17:00"));
    const figures = async (offset: number) => (await call(close, user, "POST", { localDate: day(offset) })).body;
    expect(await figures(-4)).toMatchObject({ targetMinutes: 480, actualMinutes: 480, balanceMinutes: 0 });
    expect(await figures(-3)).toMatchObject({ targetMinutes: 0, actualMinutes: 0, balanceMinutes: 0 });
    expect(await figures(-2)).toMatchObject({ targetMinutes: 240, actualMinutes: 240, balanceMinutes: 0 });
    expect(await figures(-1)).toMatchObject({ targetMinutes: 480, actualMinutes: 540, balanceMinutes: 60 });
    // The calendar and the PDF still count these days as working days.
    expect((await list(day(-3), day(-3))).days[0].targetMinutes).toBe(480);
    const report = (await call(summary.GET, user, "GET", undefined, `?from=${day(-3)}&to=${day(-3)}`)).body;
    expect(report.days[0]).toMatchObject({ targetMinutes: 0, scheduledMinutes: 480 });
    await add("leave_unpaid", day(1));
    const { id } = (await list(day(1), day(1))).entries[0];
    const partial = await call(absences.PATCH, user, "PATCH", { id, partialCreditMinutes: 60 });
    expect(partial.status).toBe(400);
  });

  it("keeps the entries of other accounts apart", async () => {
    await add("vacation", day(1));
    const owner = user;
    user = await createUser();
    expect((await list(day(0), day(2))).entries).toEqual([]);
    expect((await add("vacation", day(1))).status).toBe(201);
    expect((await call(calendar.GET, null, "GET")).status).toBe(401);
    user = owner;
    expect((await list(day(0), day(2))).entries).toHaveLength(1);
  });
});

describe("report details", () => {
  it("stores, clears and keeps the profile details", async () => {
    const patch = (value: object) => call(profile.PATCH, user, "PATCH", value);
    expect((await patch({ employer: " Beispiel GmbH ", personnelNumber: "0042", timeCardNumber: "Z-7" })).status).toBe(200);
    await patch({ timeCardNumber: "" });
    await patch({ federalState: "BY" });
    expect((await call(profile.GET, user, "GET")).body).toMatchObject({ employer: "Beispiel GmbH", personnel_number: "0042", time_card_number: null, federal_state: "BY" });
    expect((await patch({ employer: "x".repeat(121) })).status).toBe(400);
    expect((await patch({})).status).toBe(400);
  });

  it("lists clock times cut at midnight and breaks counted once", async () => {
    await work(at(day(-3), "22:00"), at(day(-2), "06:00"));
    await work(at(day(-2), "01:00"), at(day(-2), "01:30"), "break");
    await work(at(day(-2), "12:00"), at(day(-2), "14:00"));
    const details = await loadDayDetails(user.id, day(-3), day(-2));
    expect(details.get(day(-3))).toMatchObject({ intervals: [["22:00", "24:00"]], breakMinutes: 0, kind: null, description: null, standbyMinutes: 0 });
    expect(details.get(day(-2))).toMatchObject({ intervals: [["00:00", "06:00"], ["12:00", "14:00"]], breakMinutes: 30, kind: null, description: null, standbyMinutes: 0 });
    const days = (await call(summary.GET, user, "GET", undefined, `?from=${day(-3)}&to=${day(-2)}`)).body.days;
    expect(days.map((item: { actualMinutes: number }) => item.actualMinutes)).toEqual([120, 450]);
  });

  it("returns the time sheet as a private PDF download", async () => {
    await add("vacation", day(-2));
    // The helper parses JSON, so the handler is called directly after it has set the session.
    await call(profile.GET, user, "GET");
    const response = await pdf.GET(new Request(`http://localhost:3180/api/v1/summary/pdf?from=${day(-5)}&to=${day(-1)}`));
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("application/pdf");
    expect(response.headers.get("Cache-Control")).toContain("no-store");
    expect(Buffer.from(await response.arrayBuffer()).subarray(0, 5).toString()).toBe("%PDF-");
    expect((await call(pdf.GET, user, "GET", undefined, "?from=2026-02-01&to=2026-01-01")).status).toBe(400);
    expect((await call(pdf.GET, null, "GET")).status).toBe(401);
  });
});
