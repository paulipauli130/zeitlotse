import { describe, expect, it } from "vitest";
import { addMinutes, formatDecimalHours, formatDuration, minutes, subtractMinutes } from "./duration";

describe("duration primitives", () => {
  it("uses integer minutes as the canonical representation", () => {
    expect(minutes(495)).toBe(495);
    expect(formatDuration(minutes(495))).toBe("8:15 h");
    expect(formatDecimalHours(minutes(495))).toBe("8,25 h");
  });

  it("adds and subtracts durations without floating point arithmetic", () => {
    expect(addMinutes(minutes(240), minutes(255))).toBe(495);
    expect(subtractMinutes(minutes(495), minutes(30))).toBe(465);
  });

  it("rejects fractional, negative and unsafe minute values", () => {
    expect(() => minutes(1.5)).toThrow(RangeError);
    expect(() => minutes(-1)).toThrow(RangeError);
    expect(() => minutes(Number.MAX_SAFE_INTEGER + 1)).toThrow(RangeError);
  });

  it("rejects a deduction larger than the total", () => {
    expect(() => subtractMinutes(minutes(10), minutes(11))).toThrow(RangeError);
  });
});
