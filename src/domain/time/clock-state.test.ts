import { describe, expect, it } from "vitest";
import { calculateClosedClockSummary, calculateLiveClockSummary, clockIn, clockOut, emptyClockState, endBreak, startBreak } from "./clock-state";

const t = (hour: string, minute = "00") => `2026-12-10T${hour}:${minute}:00+01:00`;

describe("clock state transitions", () => {
  it("records work and break intervals and calculates net time", () => {
    let state = emptyClockState();
    state = clockIn(state, t("07"));
    state = startBreak(state, t("12"));
    state = endBreak(state, t("12", "30"));
    state = clockOut(state, t("15", "30"));

    expect(state.openWork).toBeNull();
    expect(state.openBreak).toBeNull();
    expect(calculateClosedClockSummary(state)).toMatchObject({
      grossMinutes: 510,
      deductedBreakMinutes: 30,
      netMinutes: 480,
    });
  });

  it("rejects overlapping break intervals", () => {
    let state = clockIn(emptyClockState(), t("08"));
    state = startBreak(state, t("12"));
    state = endBreak(state, t("12", "30"));
    expect(() => startBreak(state, t("12", "15"))).toThrow(/dürfen sich nicht überschneiden/);
  });

  it("does not allow clock-out while a break is open", () => {
    let state = clockIn(emptyClockState(), t("08"));
    state = startBreak(state, t("12"));
    expect(() => clockOut(state, t("16"))).toThrow(/Pause beendet/);
  });

  it("does not allow a new shift to overlap a completed shift", () => {
    let state = clockIn(emptyClockState(), t("07"));
    state = clockOut(state, t("12"));
    expect(() => clockIn(state, t("11"))).toThrow(/Arbeitsintervalle dürfen sich nicht überschneiden/);
  });

  it("does not allow a second clock-in or a break outside work", () => {
    const state = clockIn(emptyClockState(), t("08"));
    expect(() => clockIn(state, t("09"))).toThrow(/bereits eine Arbeitszeit/);
    expect(() => startBreak(emptyClockState(), t("09"))).toThrow(/nur während/);
  });

  it("includes open intervals in the live display without closing them", () => {
    let state = clockIn(emptyClockState(), t("07"));
    state = startBreak(state, t("12"));
    const live = calculateLiveClockSummary(state, t("12", "15"));
    expect(live).toMatchObject({ grossMinutes: 315, deductedBreakMinutes: 15, netMinutes: 300 });
    expect(state.openWork).not.toBeNull();
    expect(state.openBreak).not.toBeNull();
  });

  it("shows zero minutes immediately after clock-in", () => {
    const state = clockIn(emptyClockState(), t("08"));
    expect(calculateLiveClockSummary(state, t("08")).netMinutes).toBe(0);
  });

  it("calculates live time while a shift is running without a break", () => {
    const state = clockIn(emptyClockState(), t("08"));
    expect(calculateLiveClockSummary(state, t("09", "15")).netMinutes).toBe(75);
  });

  it("requires a closed day to have no open intervals", () => {
    const state = clockIn(emptyClockState(), t("08"));
    expect(() => calculateClosedClockSummary(state)).toThrow(/offenen Zeitintervallen/);
  });

  it("rejects ambiguous timestamps and reversed transitions", () => {
    expect(() => clockIn(emptyClockState(), "2026-12-10T08:00:00")).toThrow(RangeError);
    const state = clockIn(emptyClockState(), t("08"));
    expect(() => clockOut(state, t("07"))).toThrow(RangeError);
  });
});
