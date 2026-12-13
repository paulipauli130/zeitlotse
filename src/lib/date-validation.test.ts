import { describe, expect, it } from "vitest";
import { calendarDateSchema } from "./date-validation";

describe("calendarDateSchema", () => {
  it.each(["2026-01-01", "2024-02-29", "2000-02-29"])("accepts valid date %s", (value) => {
    expect(calendarDateSchema.safeParse(value).success).toBe(true);
  });

  it.each(["2026-02-29", "2026-02-31", "2026-13-01", "2026-00-01", "2026-1-01", "not-a-date"])(
    "rejects invalid date %s",
    (value) => {
      expect(calendarDateSchema.safeParse(value).success).toBe(false);
    },
  );
});
