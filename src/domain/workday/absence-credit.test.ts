import { describe, expect, it } from "vitest";
import { minutes } from "../time/duration";
import { calculateAbsenceCredit } from "./absence-credit";

describe("calculateAbsenceCredit", () => {
  it("credits the daily target for full-day vacation, sickness and public holidays", () => {
    for (const type of ["vacation", "sickness", "public_holiday"] as const) {
      expect(calculateAbsenceCredit({ type, targetMinutes: minutes(450) })).toBe(450);
    }
  });

  it("supports an explicit partial-day credit", () => {
    expect(calculateAbsenceCredit({ type: "vacation", targetMinutes: minutes(480), partialCreditMinutes: minutes(240) })).toBe(240);
  });

  it("uses the default 480-minute vocational school credit regardless of extra lessons", () => {
    expect(calculateAbsenceCredit({ type: "school", targetMinutes: minutes(420), schoolStatus: "attended" })).toBe(480);
    expect(calculateAbsenceCredit({ type: "school", targetMinutes: minutes(420), schoolStatus: "scheduled" })).toBe(480);
  });

  it("does not credit cancelled vocational school", () => {
    expect(calculateAbsenceCredit({ type: "school", targetMinutes: minutes(480), schoolStatus: "cancelled" })).toBe(0);
  });

  it("rejects partial absence credits above the daily target", () => {
    expect(() => calculateAbsenceCredit({ type: "vacation", targetMinutes: minutes(420), partialCreditMinutes: minutes(480) })).toThrow(RangeError);
  });
});
