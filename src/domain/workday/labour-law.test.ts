import { expect, it } from "vitest";
import { hintText, labourHints, type Span } from "./labour-law";

const DAY = Date.UTC(2027, 0, 4) / 60_000;
const at = (day: number, time: string) => DAY + day * 1440 + Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
const span = (day: number, from: string, to: string, endDay = day): Span => [at(day, from), at(endDay, to)];
const dateOf = (minute: number) => new Date(minute * 60_000).toISOString().slice(0, 10);
const check = (work: Span[], breaks: Span[] = [], minorUntil: string | null = null) =>
  labourHints(work, breaks, dateOf, minorUntil).map((hint) => [hint.date.slice(8), hint.kind, hint.minutes, hint.limit]);

it("asks for a break only above six and nine hours", () => {
  expect(check([span(0, "08:00", "14:00")])).toEqual([]);
  expect(check([span(0, "08:00", "14:01")])).toEqual([["04", "break", 0, 30]]);
  expect(check([span(0, "08:00", "16:30")], [span(0, "12:00", "12:30")])).toEqual([]);
  expect(check([span(0, "08:00", "17:31")], [span(0, "12:00", "12:30")])).toEqual([["04", "break", 30, 45]]);
  // Clocking out for lunch is a break as well, but ten minutes are not.
  expect(check([span(0, "08:00", "12:00"), span(0, "12:30", "16:30")])).toEqual([]);
  expect(check([span(0, "08:00", "16:30")], [span(0, "10:00", "10:20"), span(0, "12:00", "12:10")])).toEqual([["04", "break", 20, 30]]);
  expect(check([span(0, "08:00", "16:30")], [span(0, "15:00", "15:30")])).toEqual([["04", "stretch", 420, 360]]);
});

it("reports more than ten hours and too little rest", () => {
  expect(check([span(0, "07:00", "17:45")], [span(0, "12:00", "12:45")])).toEqual([]);
  expect(check([span(0, "07:00", "17:46")], [span(0, "12:00", "12:45")])).toEqual([["04", "daily", 601, 600]]);
  expect(check([span(0, "15:00", "21:00"), span(1, "07:59", "12:00")])).toEqual([["05", "rest", 659, 660]]);
  expect(check([span(0, "15:00", "21:00"), span(1, "08:00", "12:00")])).toEqual([]);
});

it("judges shifts instead of calendar days", () => {
  const night = (day: number) => [span(day, "22:00", "02:00", day + 1), [at(day + 1, "02:30"), at(day + 1, "06:30")] as Span];
  expect(check([...night(0), ...night(1)])).toEqual([]);
  // A split day is one shift with a long break, not a short rest.
  expect(check([span(0, "08:00", "12:00"), span(0, "17:00", "21:00")])).toEqual([]);
});

it("is stricter until the 18th birthday", () => {
  const work = [span(0, "08:00", "16:45"), span(1, "04:30", "09:00")];
  const breaks = [span(0, "12:00", "12:30")];
  expect(check(work, breaks, "2027-01-05")).toEqual([["04", "break", 30, 60], ["04", "daily", 495, 480]]);
  expect(check(work, breaks, "2027-01-06")).toContainEqual(["05", "rest", 705, 720]);
  expect(check(work, breaks)).toEqual([]);
});

it("puts hints into words", () => {
  expect(hintText({ date: "2027-01-04", kind: "daily", minutes: 630, limit: 600 }, (value) => value / 60 + "")).toBe("10.5 h gearbeitet, erlaubt sind in der Regel höchstens 10 h am Tag.");
});

it("cuts overlapping breaks once and stays fast with very many bookings", () => {
  // 08:00–17:00 with 10:00–10:40 left out: eight hours and twenty minutes need 30 minutes of break.
  expect(check([span(0, "08:00", "17:00")], [span(0, "10:20", "10:40"), span(0, "10:00", "10:30"), span(0, "10:05", "10:10")])).toEqual([["04", "stretch", 380, 360]]);
  const many = Array.from({ length: 50_000 }, (_, index): Span => [DAY + index * 10, DAY + index * 10 + 9]);
  const started = performance.now();
  check(many, many.map(([start]): Span => [start + 3, start + 5]));
  expect(performance.now() - started).toBeLessThan(2_000);
});
