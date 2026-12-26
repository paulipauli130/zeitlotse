import { expect, it } from "vitest";
import { countDays } from "./count";

it("counts half days, skips days without hours and looks past the lowered target of unpaid leave", () => {
  const day = (local_date: string, targetMinutes: number | null, scheduledMinutes = targetMinutes) => ({ local_date, targetMinutes, scheduledMinutes });
  const days = [day("2026-03-02", 480), day("2026-03-03", 480), day("2026-03-07", 0), day("2026-03-04", 0, 480), day("2026-03-08", null)];
  const kinds = (kind: "vacation" | "leave_unpaid", halfDay = false) => ({ kind, halfDay });
  const details = new Map([["2026-03-02", kinds("vacation")], ["2026-03-03", kinds("vacation", true)], ["2026-03-07", kinds("vacation")], ["2026-03-04", kinds("leave_unpaid")], ["2026-03-08", kinds("vacation")]]);
  expect(countDays(days, details, "vacation")).toBe(1.5);
  expect(countDays(days, details, "leave_unpaid")).toBe(1);
  expect(countDays(days, details, "sickness")).toBe(0);
});
