import { expect, it } from "vitest";
import { vacationYear } from "./vacation";

const used = (year: number) => ({ 2026: 24.5, 2027: 31 })[year] ?? 0;

it("carries the rest over until a year has its own entry", () => {
  const first = { year: 2026, days: 28, carriedDays: 2 };
  expect(vacationYear([], used, 2026)).toBeNull();
  expect(vacationYear([first], used, 2025)).toBeNull();
  expect(vacationYear([first], used, 2026)).toEqual({ days: 28, carried: 2, automatic: false });
  expect(vacationYear([first], used, 2027)).toEqual({ days: 28, carried: 5.5, automatic: true });
  expect(vacationYear([first], used, 2028)).toEqual({ days: 28, carried: 2.5, automatic: true });
  expect(vacationYear([first, { year: 2027, days: 30, carriedDays: null }], used, 2028)).toEqual({ days: 30, carried: 4.5, automatic: true });
  expect(vacationYear([first, { year: 2027, days: 30, carriedDays: 0 }], used, 2028)).toEqual({ days: 30, carried: -1, automatic: true });
});
