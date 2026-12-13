import { describe, expect, it } from "vitest";
import { assertTimezoneChangeAllowed } from "./timezone";

describe("profile timezone changes", () => {
  it("allows an unchanged timezone after time data exists", () => {
    expect(() => assertTimezoneChangeAllowed("Europe/Berlin", "Europe/Berlin", true)).not.toThrow();
  });

  it("allows a timezone change before the first workday exists", () => {
    expect(() => assertTimezoneChangeAllowed("Europe/Berlin", "Europe/London", false)).not.toThrow();
  });

  it("rejects a timezone change after workday data exists", () => {
    expect(() => assertTimezoneChangeAllowed("Europe/Berlin", "Europe/London", true)).toThrow("TIMEZONE_LOCKED");
  });
});
