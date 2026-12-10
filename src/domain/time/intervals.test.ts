import { describe, expect, it } from "vitest";
import { calculateDailyBalance, calculateWorkTime } from "./intervals";
import { minutes } from "./duration";

const interval = (start: string, end: string) => ({ start, end });

describe("calculateWorkTime", () => {
  it("deducts a pause contained in a shift", () => {
    const result = calculateWorkTime(
      [interval("2026-12-10T07:00:00+01:00", "2026-12-10T15:30:00+01:00")],
      [interval("2026-12-10T12:00:00+01:00", "2026-12-10T12:30:00+01:00")],
    );
    expect(result.grossMinutes).toBe(510);
    expect(result.deductedBreakMinutes).toBe(30);
    expect(result.netMinutes).toBe(480);
  });

  it("merges overlapping manual and automatic pauses", () => {
    const result = calculateWorkTime(
      [interval("2026-12-10T08:00:00Z", "2026-12-10T16:00:00Z")],
      [interval("2026-12-10T12:00:00Z", "2026-12-10T12:30:00Z"), interval("2026-12-10T12:15:00Z", "2026-12-10T12:45:00Z")],
    );
    expect(result.deductedBreakMinutes).toBe(45);
    expect(result.netMinutes).toBe(435);
  });

  it("only deducts the part of a pause overlapping work", () => {
    const result = calculateWorkTime(
      [interval("2026-12-10T08:00:00Z", "2026-12-10T12:00:00Z")],
      [interval("2026-12-10T11:30:00Z", "2026-12-10T12:30:00Z")],
    );
    expect(result.deductedBreakMinutes).toBe(30);
    expect(result.netMinutes).toBe(210);
  });

  it("calculates elapsed time across a daylight-saving transition using offsets", () => {
    const result = calculateWorkTime(
      [interval("2026-03-29T01:00:00+01:00", "2026-03-29T04:00:00+02:00")],
      [],
    );
    expect(result.grossMinutes).toBe(120);
    expect(result.netMinutes).toBe(120);
  });

  it("rejects ambiguous timestamps without timezone offsets and sub-minute timestamps", () => {
    expect(() => calculateWorkTime([interval("2026-12-10T08:00:00", "2026-12-10T09:00:00")], [])).toThrow(RangeError);
    expect(() => calculateWorkTime([interval("2026-12-10T08:00:30Z", "2026-12-10T09:00:00Z")], [])).toThrow(RangeError);
  });

  it("rejects overlapping work intervals and invalid intervals", () => {
    expect(() => calculateWorkTime(
      [interval("2026-12-10T08:00:00Z", "2026-12-10T10:00:00Z"), interval("2026-12-10T09:00:00Z", "2026-12-10T11:00:00Z")], [],
    )).toThrow(RangeError);
    expect(() => calculateWorkTime([interval("2026-12-10T10:00:00Z", "2026-12-10T09:00:00Z")], [])).toThrow(RangeError);
  });
});

describe("calculateDailyBalance", () => {
  it("returns signed minute balance", () => {
    expect(calculateDailyBalance(minutes(495), minutes(480))).toBe(15);
    expect(calculateDailyBalance(minutes(450), minutes(480))).toBe(-30);
  });
});
