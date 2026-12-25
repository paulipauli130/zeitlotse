import { describe, expect, it } from "vitest";
import { calendarDateSchema, offsetDateTimeSchema } from "./date-validation";

describe("calendarDateSchema", () => {
  it.each(["2026-01-01", "2024-02-29", "2000-02-29"])("accepts valid date %s", (value) => {
    expect(calendarDateSchema.safeParse(value).success).toBe(true);
  });

  it.each(["2026-02-29", "2026-02-31", "2026-13-01", "2026-00-01", "2026-1-01", "0000-01-01", "not-a-date"])(
    "rejects invalid date %s",
    (value) => {
      expect(calendarDateSchema.safeParse(value).success).toBe(false);
    },
  );
});

describe("offsetDateTimeSchema", () => {
  it("accepts ISO date-times with valid calendar dates and explicit offsets", () => {
    expect(offsetDateTimeSchema.safeParse("2026-02-28T23:59:00.000Z").success).toBe(true);
    expect(offsetDateTimeSchema.safeParse("2026-02-28T23:59:00+01:00").success).toBe(true);
  });

  it("rejects normalized impossible calendar dates", () => {
    expect(offsetDateTimeSchema.safeParse("2026-02-31T10:00:00.000Z").success).toBe(false);
  });
});
