import { describe, expect, it } from "vitest";
import { hasCloseEvidence, isClosableDate } from "./guards";

describe("closing a workday", () => {
  it("allows today and past days, not future days", () => {
    expect(isClosableDate("2026-12-13", "2026-12-13")).toBe(true);
    expect(isClosableDate("2026-12-12", "2026-12-13")).toBe(true);
    expect(isClosableDate("2026-12-14", "2026-12-13")).toBe(false);
  });

  it("requires recorded work or a credit before closing today", () => {
    expect(hasCloseEvidence("2026-12-13", "2026-12-13", true, 480)).toBe(true);
    expect(hasCloseEvidence("2026-12-13", "2026-12-13", false, 480)).toBe(false);
  });

  it("does not require entries for days without target or for past days", () => {
    expect(hasCloseEvidence("2026-12-13", "2026-12-13", false, 0)).toBe(true);
    expect(hasCloseEvidence("2026-12-12", "2026-12-13", false, 480)).toBe(true);
  });
});
