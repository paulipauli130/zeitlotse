import { describe, expect, it } from "vitest";
import { selectPublicHolidays } from "./public-holidays";

const entry = { date: "2026-01-01", localName: "Neujahr", nationalHoliday: true, subdivisionCodes: null, holidayTypes: ["Public"] };

describe("selectPublicHolidays", () => {
  it("keeps national holidays and those of the chosen state", () => {
    const payload = [entry,
      { ...entry, date: "2026-01-06", localName: "Heilige Drei Könige", nationalHoliday: false, subdivisionCodes: ["DE-BY"] },
      { ...entry, date: "2026-03-08", nationalHoliday: false, subdivisionCodes: ["DE-BE"] },
      { ...entry, date: "2026-02-16", holidayTypes: ["Observance"] }];
    expect(selectPublicHolidays(payload, 2026, "BY").map((item) => item.date)).toEqual(["2026-01-01", "2026-01-06"]);
  });

  it("ignores other years and duplicates and shortens names", () => {
    const payload = [{ ...entry, localName: "x".repeat(400) }, entry, { ...entry, date: "2025-01-01" }];
    expect(selectPublicHolidays(payload, 2026, "BY")).toEqual([{ date: "2026-01-01", name: "x".repeat(200) }]);
  });

  it("rejects malformed or oversized responses", () => {
    expect(() => selectPublicHolidays([{ ...entry, date: "2026-02-31" }], 2026, "BY")).toThrow();
    expect(() => selectPublicHolidays(Array(201).fill(entry), 2026, "BY")).toThrow();
    expect(() => selectPublicHolidays({}, 2026, "BY")).toThrow();
  });
});
