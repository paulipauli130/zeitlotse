import { describe, expect, it } from "vitest";
import { minutes } from "../time/duration";
import { findEffectiveSchedule, getTargetMinutesForDate, type WorkScheduleVersion } from "./effective-schedule";

const oldSchedule: WorkScheduleVersion = {
  id: "old", validFrom: "2026-01-01", validUntil: "2026-07-01",
  targetMinutesByWeekday: { 1: minutes(480), 2: minutes(480), 3: minutes(480), 4: minutes(480), 5: minutes(420) },
};
const newSchedule: WorkScheduleVersion = {
  id: "new", validFrom: "2026-07-01",
  targetMinutesByWeekday: { 1: minutes(450), 2: minutes(450), 3: minutes(450), 4: minutes(450), 5: minutes(450) },
};

describe("effective work schedules", () => {
  it("selects the schedule version using inclusive start and exclusive end dates", () => {
    expect(findEffectiveSchedule([oldSchedule, newSchedule], "2026-06-30")?.id).toBe("old");
    expect(findEffectiveSchedule([oldSchedule, newSchedule], "2026-07-01")?.id).toBe("new");
  });

  it("returns null when no schedule covers the requested day", () => {
    expect(findEffectiveSchedule([oldSchedule], "2026-08-01")).toBeNull();
  });

  it("rejects overlapping schedule versions", () => {
    const overlap = { ...newSchedule, validFrom: "2026-06-30" };
    expect(() => findEffectiveSchedule([oldSchedule, overlap], "2026-06-30")).toThrow(RangeError);
  });

  it("resolves weekday target minutes without changing historical values", () => {
    expect(getTargetMinutesForDate(oldSchedule, "2026-06-29")).toBe(480);
    expect(getTargetMinutesForDate(oldSchedule, "2026-06-26")).toBe(420);
    expect(getTargetMinutesForDate(newSchedule, "2026-07-06")).toBe(450);
  });

  it("rejects invalid calendar dates", () => {
    expect(() => findEffectiveSchedule([oldSchedule], "2026-02-30")).toThrow(RangeError);
  });
});
