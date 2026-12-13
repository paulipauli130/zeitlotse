import { describe, expect, it } from "vitest";
import { partitionPendingClockActions, type PendingClockAction } from "./offline-queue";

describe("user-scoped offline queue", () => {
  const actions: PendingClockAction[] = [
    { idempotencyKey: "11111111-1111-4111-8111-111111111111", action: "clock_in", occurredAt: "2026-12-13T07:00:00.000Z", ownerUserId: "user-a" },
    { idempotencyKey: "22222222-2222-4222-8222-222222222222", action: "clock_out", occurredAt: "2026-12-13T15:00:00.000Z", ownerUserId: "user-b" },
    { idempotencyKey: "33333333-3333-4333-8333-333333333333", action: "break_start", occurredAt: "2026-12-13T10:00:00.000Z" },
  ];

  it("only returns actions owned by the currently authenticated user", () => {
    const result = partitionPendingClockActions(actions, "user-a");
    expect(result.owned).toEqual([actions[0]]);
    expect(result.unassigned).toBe(1);
    expect(result.owned.some((action) => action.ownerUserId === "user-b")).toBe(false);
  });

  it("does not automatically assign legacy unscoped actions to a new account", () => {
    const result = partitionPendingClockActions(actions.slice(2), "user-b");
    expect(result.owned).toEqual([]);
    expect(result.unassigned).toBe(1);
  });
});
