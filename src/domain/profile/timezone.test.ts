import { expect, it } from "vitest";
import { isTimezoneChangeAllowed } from "./timezone";

it("locks the timezone once workdays exist", () => {
  expect(isTimezoneChangeAllowed("Europe/Berlin", "Europe/London", false)).toBe(true);
  expect(isTimezoneChangeAllowed("Europe/Berlin", "Europe/Berlin", true)).toBe(true);
  expect(isTimezoneChangeAllowed("Europe/Berlin", "Europe/London", true)).toBe(false);
});
