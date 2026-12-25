import { describe, expect, it } from "vitest";
import { applyPendingClockActions, comparePendingClockActions, isFinalRejection, partitionPendingClockActions, readClockAnswer, type PendingClockAction } from "./offline-queue";

describe("user-scoped offline queue", () => {
  const actions: PendingClockAction[] = [
    { idempotencyKey: "11111111-1111-4111-8111-111111111111", action: "clock_in", occurredAt: "2026-12-13T07:00:00.000Z", ownerUserId: "user-a" },
    { idempotencyKey: "22222222-2222-4222-8222-222222222222", action: "clock_out", occurredAt: "2026-12-13T15:00:00.000Z", ownerUserId: "user-b" },
    { idempotencyKey: "33333333-3333-4333-8333-333333333333", action: "break_start", occurredAt: "2026-12-13T10:00:00.000Z" },
  ];

  it("only returns actions owned by the currently authenticated user", () => {
    const result = partitionPendingClockActions(actions, "user-a");
    expect(result.owned).toEqual([actions[0]]);
    expect(result.unassigned).toEqual([actions[2]]);
    expect(result.owned.some((action) => action.ownerUserId === "user-b")).toBe(false);
  });

  it("does not automatically assign legacy unscoped actions to a new account", () => {
    const result = partitionPendingClockActions(actions.slice(2), "user-b");
    expect(result.owned).toEqual([]);
    expect(result.unassigned).toEqual([actions[2]]);
  });
});

describe("offline order and state", () => {
  const action = (name: PendingClockAction["action"], minute: string, sequence: number, rejection?: string): PendingClockAction =>
    ({ idempotencyKey: name + sequence, action: name, occurredAt: `2026-12-13T08:${minute}:00.000Z`, sequence, rejection });

  it("keeps the order of actions within one minute", () => {
    const sorted = [action("break_start", "05", 3), action("clock_out", "00", 2), action("clock_in", "00", 1)].sort(comparePendingClockActions);
    expect(sorted.map((item) => item.action)).toEqual(["clock_in", "clock_out", "break_start"]);
  });

  it("derives the clock state from waiting actions and ignores refused ones", () => {
    const idle = { working: false, onBreak: false };
    expect(applyPendingClockActions(idle, [action("clock_in", "00", 1)])).toEqual({ working: true, onBreak: false });
    expect(applyPendingClockActions(idle, [action("clock_in", "00", 1), action("break_start", "05", 2)])).toEqual({ working: true, onBreak: true });
    expect(applyPendingClockActions({ working: true, onBreak: true }, [action("break_end", "00", 1), action("clock_out", "05", 2)])).toEqual(idle);
    expect(applyPendingClockActions(idle, [action("clock_in", "00", 1, "Abgelehnt")])).toEqual(idle);
  });

  it("separates final refusals from answers worth a retry", () => {
    expect([400, 409].every(isFinalRejection)).toBe(true);
    expect([200, 401, 403, 429, 500, 503].some(isFinalRejection)).toBe(false);
  });
});

describe("answers to a booking", () => {
  const json = (body: unknown, status = 200) => readClockAnswer(Response.json(body, { status }));

  it("counts only the app's own confirmation as booked", async () => {
    expect(await json({ success: true })).toEqual({ outcome: "booked" });
    expect((await readClockAnswer(new Response("<html>WLAN-Anmeldung</html>"))).outcome).toBe("waiting");
    expect((await json({})).outcome).toBe("waiting");
  });

  it("gives up only on a refusal by the app itself", async () => {
    expect(await json({ error: "Zu spät." }, 409)).toEqual({ outcome: "rejected", error: "Zu spät." });
    expect((await readClockAnswer(new Response("Not Found", { status: 404 }))).outcome).toBe("waiting");
    expect((await json({ error: "Anderes Konto." }, 403)).outcome).toBe("waiting");
  });
});
