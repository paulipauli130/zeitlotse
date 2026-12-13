import { describe, expect, it } from "vitest";
import { assertWorkdayNotFuture, assertWorkdaysOpen } from "./guards";

describe("workday lifecycle guards", () => {
  it("allows mutations when every affected day is open", () => {
    expect(() => assertWorkdaysOpen(["open", "open"])).not.toThrow();
  });

  it("rejects a mutation when any affected day is closed or missing", () => {
    expect(() => assertWorkdaysOpen(["open", "closed"])).toThrow("DAY_CLOSED");
    expect(() => assertWorkdaysOpen(["open", undefined])).toThrow("DAY_CLOSED");
  });

  it("allows closing today or a past day but rejects a future day", () => {
    expect(() => assertWorkdayNotFuture("2026-12-13", "2026-12-13")).not.toThrow();
    expect(() => assertWorkdayNotFuture("2026-12-12", "2026-12-13")).not.toThrow();
    expect(() => assertWorkdayNotFuture("2026-12-14", "2026-12-13")).toThrow("FUTURE_WORKDAY");
  });
});
