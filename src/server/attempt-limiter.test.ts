import { describe, expect, it } from "vitest";
import { AttemptLimiter } from "./attempt-limiter";

describe("AttemptLimiter", () => {
  it("blocks a key after the allowed attempts and releases it after the window", () => {
    const limiter = new AttemptLimiter(2, 1_000);
    limiter.record("a", 0);
    expect(limiter.isBlocked("a", 1)).toBe(false);
    limiter.record("a", 1);
    expect(limiter.isBlocked("a", 2)).toBe(true);
    expect(limiter.isBlocked("b", 2)).toBe(false);
    expect(limiter.isBlocked("a", 1_001)).toBe(false);
  });

  it("forgets failures after a success", () => {
    const limiter = new AttemptLimiter(1, 1_000);
    limiter.record("a", 0);
    limiter.clear("a");
    expect(limiter.isBlocked("a", 1)).toBe(false);
  });
});
