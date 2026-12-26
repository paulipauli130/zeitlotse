import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";
import * as adjustments from "@/app/api/v1/balance-adjustments/route";
import * as calendar from "@/app/api/v1/calendar/route";
import * as summary from "@/app/api/v1/summary/route";
import * as year from "@/app/api/v1/summary/year/route";
import * as entries from "@/app/api/v1/time-entries/manual/route";
import { POST as close } from "@/app/api/v1/workdays/close/route";
import { call, createUser, day, type TestUser } from "./helpers";

const last = String(Number(day(0).slice(0, 4)) - 1);
const show = (user: TestUser | null, shown: string) => call(year.GET, user, "GET", undefined, "?year=" + shown);

it("adds up months and the year like the report, for the own account only", async () => {
  const user = await createUser();
  const add = async (kind: string, startsOn: string, extra = {}) => expect((await call(calendar.POST, user, "POST", { kind, startsOn, endsOn: startsOn, idempotencyKey: randomUUID(), ...extra })).status).toBe(201);
  await add("vacation", last + "-03-02");
  await add("vacation", last + "-03-03", { halfDay: true });
  await add("sickness", last + "-03-04");
  await add("school", last + "-04-01");
  await call(entries.POST, user, "POST", { entryType: "work", startsAt: last + "-03-10T08:00:00Z", endsAt: last + "-03-10T17:00:00Z", reason: "Nachtrag im Test", idempotencyKey: randomUUID() });
  expect((await call(close, user, "POST", { localDate: last + "-03-10" })).body.balanceMinutes).toBe(60);
  await call(adjustments.POST, user, "POST", { amountMinutes: 300, reason: "Startsaldo", idempotencyKey: randomUUID() });

  const { status, body } = await show(user, last);
  expect(status).toBe(200);
  expect(body.months).toHaveLength(12);
  expect(body.months[2]).toMatchObject({ month: last + "-03", balanceMinutes: 60, vacationDays: 1.5, sickDays: 1, schoolDays: 0 });
  expect(body.months[3]).toMatchObject({ schoolDays: 1, balanceMinutes: 0 });
  expect(body.totals).toMatchObject({ balanceMinutes: 60, vacationDays: 1.5, sickDays: 1, schoolDays: 1 });
  expect(body.lifetimeBalanceMinutes).toBe(360);
  const report = (await call(summary.GET, user, "GET", undefined, `?from=${last}-01-01&to=${last}-12-31`)).body;
  expect(body.totals).toMatchObject(report.totals);

  expect((await show(await createUser(), last)).body.totals).toMatchObject({ actualMinutes: 0, balanceMinutes: 0, vacationDays: 0 });
});

it("ends today in the current year, so planned vacation is not used up yet", async () => {
  const user = await createUser();
  const current = day(0).slice(0, 4);
  await call(calendar.POST, user, "POST", { kind: "vacation", startsOn: day(1), endsOn: day(1), idempotencyKey: randomUUID() });
  const { body } = await show(user, current);
  expect(body.to).toBe(day(0));
  expect(body.months.at(-1).month).toBe(day(0).slice(0, 7));
  expect(body.totals.vacationDays).toBe(0);
});

it("needs a session and a year that has begun", async () => {
  const user = await createUser();
  expect((await show(null, last)).status).toBe(401);
  for (const wrong of ["", "abc", "1999", String(Number(last) + 2)]) expect((await show(user, wrong)).status, wrong).toBe(400);
});
