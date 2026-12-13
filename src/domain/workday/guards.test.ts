import { describe, expect, it } from "vitest";
import { assertWorkdayHasCloseEvidence, assertWorkdayNotFuture, assertWorkdaysOpen } from "./guards";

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

describe("same-day close evidence", () => {
  it("requires completed work or a credit before closing today", () => {
    expect(() => assertWorkdayHasCloseEvidence("2026-12-13", "2026-12-13", true, 480)).not.toThrow();
    expect(() => assertWorkdayHasCloseEvidence("2026-12-13", "2026-12-13", false, 480)).toThrow("DAY_NOT_STARTED");
  });

  it("allows today's zero-target days to be closed without entries", () => {
    expect(() => assertWorkdayHasCloseEvidence("2026-12-13", "2026-12-13", false, 0)).not.toThrow();
  });

  it("still allows a past day without entries to be closed", () => {
    expect(() => assertWorkdayHasCloseEvidence("2026-12-12", "2026-12-13", false, 480)).not.toThrow();
  });
});
