import { describe, expect, it } from "vitest";
import { forecastDayEnd } from "./forecast";
import type { Span } from "./labour-law";

const at = (instant: string) => Date.parse(instant + "Z") / 60_000;
const span = (from: string, to: string): Span => [at("2027-01-04T" + from), at("2027-01-04T" + to)];
/** Worked and needed minutes as the server supplies them; times are UTC, the account is one hour ahead. */
const forecast = (now: string, workedToday: number, neededMinutes: number | null, work: Span[], breaks: Span[] = [], rules: { minorUntil: string | null } | null = { minorUntil: null }, timeZone = "Europe/Berlin") =>
  forecastDayEnd({ now: at(now.includes("T") ? now : "2027-01-04T" + now), timeZone, neededMinutes, workedToday, work, breaks, rules });
const short = (result: ReturnType<typeof forecastDayEnd>) => result && [result.targetAt.slice(11, 16), result.breakMinutes, result.withBreakAt?.slice(11, 16) ?? null, result.warning];

describe("end of the working day", () => {
  it("adds the break that is still missing", () => {
    expect(short(forecast("10:00", 180, 480, [span("07:00", "10:00")]))).toEqual(["15:00", 30, "15:30", null]);
    expect(short(forecast("10:00", 180, 360, [span("07:00", "10:00")]))).toEqual(["13:00", 0, "13:00", null]);
  });

  it("does not take off a break twice", () => {
    expect(short(forecast("12:00", 270, 480, [span("07:00", "12:00")], [span("11:00", "11:30")]))).toEqual(["15:30", 0, "15:30", null]);
    // Twenty of thirty minutes are taken, but a break counts only from fifteen minutes on.
    expect(short(forecast("12:00", 280, 480, [span("07:00", "12:00")], [span("11:00", "11:20")]))).toEqual(["15:20", 15, "15:35", null]);
  });

  it("goes on from a running break", () => {
    expect(short(forecast("11:10", 240, 480, [span("07:00", "11:10")], [span("11:00", "11:10")]))).toEqual(["15:10", 20, "15:30", null]);
    expect(short(forecast("11:20", 240, 480, [span("07:00", "11:20")], [span("11:00", "11:20")]))).toEqual(["15:20", 10, "15:30", null]);
  });

  it("wants another break before six hours in a row are exceeded", () => {
    expect(short(forecast("09:00", 90, 480, [span("07:00", "09:00")], [span("08:00", "08:30")]))).toEqual(["15:30", 15, "15:45", null]);
  });

  it("warns above eight and ten hours, for minors above eight", () => {
    expect(short(forecast("10:00", 180, 600, [span("07:00", "10:00")]))).toEqual(["17:00", 45, "17:45", "average"]);
    expect(forecast("10:00", 180, 601, [span("07:00", "10:00")])).toMatchObject({ warning: "daily", limitMinutes: 600 });
    expect(forecast("10:00", 180, 481, [span("07:00", "10:00")], [], { minorUntil: "2027-06-01" })).toMatchObject({ warning: "daily", limitMinutes: 480, breakMinutes: 60 });
    expect(short(forecast("10:00", 180, 601, [span("07:00", "10:00")], [], null))).toEqual(["17:01", 0, "17:01", null]);
  });

  it("is unknown without a work schedule and over once the target is reached", () => {
    expect(forecast("10:00", 180, null, [span("07:00", "10:00")])).toBeNull();
    expect(forecast("15:00", 480, 480, [span("07:00", "15:00")])).toBeNull();
  });

  it("stops at the account's midnight, but judges the shift as a whole", () => {
    // 23:00 UTC is midnight in Berlin.
    expect(short(forecast("20:00", 60, 239, [span("19:00", "20:00")]))).toEqual(["22:59", 0, "22:59", null]);
    expect(forecast("20:00", 60, 240, [span("19:00", "20:00")])).toBeNull();
    expect(short(forecast("20:00", 60, 240, [span("19:00", "20:00")], [], { minorUntil: null }, "UTC"))).toEqual(["23:00", 0, "23:00", null]);
    expect(short(forecast("20:30", 330, 475, [span("15:00", "20:30")]))).toEqual(["22:55", 30, null, null]);
    // Three hours before midnight count for the shift, not for today's target.
    expect(short(forecast("2027-01-05T00:00", 60, 480, [span("20:00", "24:00")]))).toEqual(["07:00", 45, "07:45", "daily"]);
  });

  it("counts real minutes when the clocks change", () => {
    const day = (now: string, needed: number) => forecast(now, 0, needed, [], [], null)?.targetAt ?? null;
    // 01:30 plus two hours is 04:30 on the wall in spring.
    expect(day("2026-03-29T00:30", 120)).toBe("2026-03-29T02:30:00.000Z");
    // The day in autumn has 25 hours, so 24 hours after 00:30 it is still the same day.
    expect(day("2026-10-24T22:30", 1440)).toBe("2026-10-25T22:30:00.000Z");
    expect(day("2026-10-24T22:30", 1470)).toBeNull();
  });
});
