import { describe, expect, it } from "vitest";
import { zonedDateTimeToIso } from "./zoned-date-time";

describe("zonedDateTimeToIso", () => {
  it("uses the supplied timezone instead of the process timezone", () => {
    expect(zonedDateTimeToIso("2026-12-13T08:30", "Europe/Berlin")).toBe("2026-12-13T07:30:00.000Z");
    expect(zonedDateTimeToIso("2026-07-13T08:30", "Europe/Berlin")).toBe("2026-07-13T06:30:00.000Z");
    expect(zonedDateTimeToIso("2026-12-13T08:30", "UTC")).toBe("2026-12-13T08:30:00.000Z");
  });

  it("chooses the earlier occurrence of an ambiguous fall-back time", () => {
    expect(zonedDateTimeToIso("2026-10-25T02:30", "Europe/Berlin")).toBe("2026-10-25T00:30:00.000Z");
  });

  it("rejects nonexistent spring-forward times and invalid dates", () => {
    expect(() => zonedDateTimeToIso("2026-03-29T02:30", "Europe/Berlin")).toThrow(RangeError);
    expect(() => zonedDateTimeToIso("2026-02-31T10:00", "Europe/Berlin")).toThrow("Ungültiges Kalenderdatum");
    expect(() => zonedDateTimeToIso("2026-12-13T24:00", "Europe/Berlin")).toThrow("Ungültiges Datum");
  });
});
