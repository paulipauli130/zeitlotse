import { describe, expect, it } from "vitest";
import { balanceZone, entersZone, isOpenTooLong, localClock, MAX_ATTEMPTS, missingDays, retryDelay, type BalanceZone, type DayState } from "./rules";

const zone = "Europe/Berlin";
const day = (localDate: string, state: Partial<DayState> = {}): DayState => ({ localDate, targetMinutes: 480, recorded: false, closed: false, ...state });

describe("localClock", () => {
  it("changes the date at local midnight, not at midnight UTC", () => {
    expect(localClock(new Date("2027-01-14T22:59:59Z"), zone)).toEqual({ date: "2027-01-14", hour: 23 });
    expect(localClock(new Date("2027-01-14T23:00:00Z"), zone)).toEqual({ date: "2027-01-15", hour: 0 });
    expect(localClock(new Date("2027-01-14T23:00:00Z"), "America/New_York")).toEqual({ date: "2027-01-14", hour: 18 });
  });

  it("follows both clock changes", () => {
    // 28 March 2027: 01:59 is followed by 03:00. 31 October 2027: 02:59 is followed by 02:00.
    expect(localClock(new Date("2027-03-28T00:59:00Z"), zone).hour).toBe(1);
    expect(localClock(new Date("2027-03-28T01:00:00Z"), zone).hour).toBe(3);
    expect(["2027-10-31T00:30:00Z", "2027-10-31T01:30:00Z"].map((at) => localClock(new Date(at), zone).hour)).toEqual([2, 2]);
    expect(localClock(new Date("2027-10-31T22:59:00Z"), zone).date).toBe("2027-10-31");
  });
});

describe("missingDays", () => {
  const morning = { date: "2027-01-15", hour: 8 };

  it("reports past days with a target and nothing recorded", () => {
    const days = [day("2027-01-11"), day("2027-01-12", { recorded: true }), day("2027-01-13", { closed: true }), day("2027-01-14"), day("2027-01-15"), day("2027-01-16")];
    expect(missingDays(days, morning, "2027-01-01")).toEqual(["2027-01-11", "2027-01-14"]);
  });

  it("ignores days without a target or without a known one", () => {
    expect(missingDays([day("2027-01-13", { targetMinutes: 0 }), day("2027-01-14", { targetMinutes: null })], morning, "2027-01-01")).toEqual([]);
  });

  it("waits for the morning after midnight", () => {
    expect(missingDays([day("2027-01-14")], { date: "2027-01-15", hour: 0 }, "2027-01-01")).toEqual([]);
    expect(missingDays([day("2027-01-14")], { date: "2027-01-15", hour: 7 }, "2027-01-01")).toEqual([]);
  });

  it("starts with the day it was turned on", () => {
    expect(missingDays([day("2027-01-13"), day("2027-01-14")], morning, "2027-01-14")).toEqual(["2027-01-14"]);
  });
});

describe("isOpenTooLong", () => {
  it("includes the threshold itself", () => {
    const start = new Date("2027-01-14T07:00:00Z");
    expect(isOpenTooLong(start, new Date("2027-01-14T16:59:59Z"), 600)).toBe(false);
    expect(isOpenTooLong(start, new Date("2027-01-14T17:00:00Z"), 600)).toBe(true);
  });

  it("counts elapsed time across midnight and clock changes", () => {
    // 22:00 to 08:00 on the wall clock: 9 hours in spring, 11 in autumn.
    expect(isOpenTooLong(new Date("2027-03-27T21:00:00Z"), new Date("2027-03-28T06:00:00Z"), 600)).toBe(false);
    expect(isOpenTooLong(new Date("2027-10-30T20:00:00Z"), new Date("2027-10-31T07:00:00Z"), 660)).toBe(true);
  });

  it("is dated by its beginning, so midnight does not cause a second mail", () => {
    const start = new Date("2027-01-14T21:30:00Z");
    expect(localClock(start, zone).date).toBe("2027-01-14");
  });
});

describe("balance", () => {
  it("treats the thresholds as inside", () => {
    expect([1200, 1201, -600, -601, 0].map((minutes) => balanceZone(minutes, 1200, -600))).toEqual(["inside", "above", "inside", "below", "inside"]);
  });

  it("supports a single direction", () => {
    expect(balanceZone(-9999, 1200, null)).toBe("inside");
    expect(balanceZone(9999, null, -600)).toBe("inside");
  });

  it("reports each crossing once", () => {
    let previous: BalanceZone = "inside";
    const reported = [1300, 1400, 1300, 1100, 1250, -700, -800].map((minutes) => {
      const current = balanceZone(minutes, 1200, -600);
      const report = entersZone(previous, current);
      previous = current;
      return report;
    });
    expect(reported).toEqual([true, false, false, false, true, true, false]);
  });
});

it("waits longer after every failure and then gives up", () => {
  const delays = Array.from({ length: MAX_ATTEMPTS }, (_, index) => retryDelay(index + 1));
  expect(delays).toEqual([5, 15, 60, 240, null]);
});
