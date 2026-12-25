import { expect, it } from "vitest";
import { formatCalendarDate, formatMinutes } from "./format";

it("formats minutes and calendar dates", () => {
  expect([0, 495, -30, -485].map(formatMinutes)).toEqual(["0:00", "8:15", "−0:30", "−8:05"]);
  expect(formatCalendarDate("2026-12-04")).toBe("Fr., 04.12.2026");
});
