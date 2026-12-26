import { describe, expect, it } from "vitest";
import { isManagedAccount, refuseEmployerAccess, type EmployerRequest } from "./access";

const allowed: EmployerRequest = {
  mode: "employer", requester: { role: "admin", locked: false, secured: true },
  target: { employerFrom: "2026-03-10", informed: true }, firstDay: "2026-03-10",
};
const check = (change: Partial<EmployerRequest>) => refuseEmployerAccess({ ...allowed, ...change });

describe("access of the employer", () => {
  it("is allowed from the day of the assignment on, and for data without a day", () => {
    expect(check({})).toBeNull();
    expect(check({ firstDay: "2027-01-01" })).toBeNull();
    expect(check({ firstDay: null })).toBeNull();
  });

  it("needs every single condition", () => {
    expect(check({ mode: "single" })).toBe("mode");
    expect(check({ requester: { ...allowed.requester, role: "user" } })).toBe("role");
    expect(check({ requester: { ...allowed.requester, locked: true } })).toBe("role");
    expect(check({ requester: { ...allowed.requester, secured: false } })).toBe("security");
    expect(check({ firstDay: "2026-03-09" })).toBe("day");
  });

  it("answers the same for unknown, private and uninformed accounts", () => {
    for (const target of [null, { employerFrom: null, informed: false }, { employerFrom: null, informed: true }, { employerFrom: "2026-03-10", informed: false }]) expect(check({ target })).toBe("target");
  });
});

it("locks only assigned employees, and only in employer mode", () => {
  expect(isManagedAccount("employer", { role: "user", employerFrom: "2026-03-10" })).toBe(true);
  expect(isManagedAccount("single", { role: "user", employerFrom: "2026-03-10" })).toBe(false);
  expect(isManagedAccount("employer", { role: "admin", employerFrom: "2026-03-10" })).toBe(false);
  expect(isManagedAccount("employer", { role: "user", employerFrom: null })).toBe(false);
});
