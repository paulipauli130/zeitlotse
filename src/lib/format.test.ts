import { expect, it } from "vitest";
import { formatCalendarDate, formatMinutes, parseDuration, parseHours } from "./format";

it("formats minutes and calendar dates", () => {
  expect([0, 495, -30, -485].map(formatMinutes)).toEqual(["0:00", "8:15", "−0:30", "−8:05"]);
  expect(formatCalendarDate("2026-12-04")).toBe("Fr., 04.12.2026");
});

it("reads typed durations", () => {
  expect(["8", "7:30", "7,5", " 0:45 ", "24:00"].map(parseDuration)).toEqual([480, 450, 450, 45, 1440]);
  expect(["", "acht", "7:60", "24:01", "25", "-1"].map(parseDuration)).toEqual([null, null, null, null, null, null]);
});

it("reads longer periods up to a limit", () => {
  expect(parseHours("38,5", 10_080)).toBe(2310);
  expect(parseHours("120:15", 1_000_000)).toBe(7215);
  expect(parseHours("49", 2 * 1440)).toBeNull();
});
