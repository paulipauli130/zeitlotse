import type { TimeInterval, WorkTimeSummary } from "./intervals";
import { calculateWorkTime } from "./intervals";

export interface OpenInterval {
  start: string;
}

export interface ClockState {
  workIntervals: TimeInterval[];
  breakIntervals: TimeInterval[];
  openWork: OpenInterval | null;
  openBreak: OpenInterval | null;
}

export function emptyClockState(): ClockState {
  return { workIntervals: [], breakIntervals: [], openWork: null, openBreak: null };
}

function assertTimestamp(value: string): void {
  if (!/(?:Z|[+-][0-9]{2}:[0-9]{2})$/i.test(value)) {
    throw new RangeError("Zeitstempel benötigen eine explizite Zeitzone.");
  }
  const parsed = Date.parse(value);
  if (!Number.isFinite(parsed) || parsed % 60_000 !== 0) {
    throw new RangeError("Zeitstempel müssen gültig und minutengenau sein.");
  }
}

function assertAfter(start: string, end: string): void {
  assertTimestamp(start);
  assertTimestamp(end);
  if (Date.parse(end) <= Date.parse(start)) {
    throw new RangeError("Der Endzeitpunkt muss nach dem Startzeitpunkt liegen.");
  }
}

export function clockIn(state: ClockState, at: string): ClockState {
  assertTimestamp(at);
  if (state.openWork) throw new RangeError("Es läuft bereits eine Arbeitszeit.");
  if (state.openBreak) throw new RangeError("Eine offene Pause muss zuerst beendet werden.");
  const previousWork = state.workIntervals.at(-1);
  if (previousWork && Date.parse(at) < Date.parse(previousWork.end)) {
    throw new RangeError("Arbeitsintervalle dürfen sich nicht überschneiden.");
  }
  return { ...state, openWork: { start: at } };
}

export function startBreak(state: ClockState, at: string): ClockState {
  assertTimestamp(at);
  if (!state.openWork) throw new RangeError("Eine Pause kann nur während einer laufenden Arbeitszeit beginnen.");
  if (state.openBreak) throw new RangeError("Es läuft bereits eine Pause.");
  assertAfter(state.openWork.start, at);
  const previousBreak = state.breakIntervals.at(-1);
  if (previousBreak && Date.parse(at) < Date.parse(previousBreak.end)) {
    throw new RangeError("Pausenintervalle dürfen sich nicht überschneiden.");
  }
  return { ...state, openBreak: { start: at } };
}

export function endBreak(state: ClockState, at: string): ClockState {
  if (!state.openBreak || !state.openWork) throw new RangeError("Es gibt keine offene Pause.");
  assertAfter(state.openBreak.start, at);
  return {
    ...state,
    breakIntervals: [...state.breakIntervals, { start: state.openBreak.start, end: at }],
    openBreak: null,
  };
}

export function clockOut(state: ClockState, at: string): ClockState {
  if (!state.openWork) throw new RangeError("Es läuft keine Arbeitszeit.");
  if (state.openBreak) throw new RangeError("Vor dem Gehen muss die laufende Pause beendet werden.");
  assertAfter(state.openWork.start, at);
  return {
    ...state,
    workIntervals: [...state.workIntervals, { start: state.openWork.start, end: at }],
    openWork: null,
  };
}

/** Live display includes open intervals through now; it never creates a ledger booking. */
export function calculateLiveClockSummary(state: ClockState, now: string): WorkTimeSummary {
  assertTimestamp(now);
  if (state.openBreak && !state.openWork) {
    throw new RangeError("Eine offene Pause benötigt eine laufende Arbeitszeit.");
  }

  const workIntervals = [...state.workIntervals];
  const breakIntervals = [...state.breakIntervals];

  if (state.openWork) {
    if (Date.parse(now) < Date.parse(state.openWork.start)) {
      throw new RangeError("Der aktuelle Zeitpunkt liegt vor dem Beginn der Arbeitszeit.");
    }
    if (Date.parse(now) > Date.parse(state.openWork.start)) {
      workIntervals.push({ start: state.openWork.start, end: now });
    }
  }
  if (state.openBreak) {
    if (Date.parse(now) < Date.parse(state.openBreak.start)) {
      throw new RangeError("Der aktuelle Zeitpunkt liegt vor dem Beginn der Pause.");
    }
    if (Date.parse(now) > Date.parse(state.openBreak.start)) {
      breakIntervals.push({ start: state.openBreak.start, end: now });
    }
  }

  return calculateWorkTime(workIntervals, breakIntervals);
}

/** Only completed intervals contribute to the closed-day calculation. */
export function calculateClosedClockSummary(state: ClockState): WorkTimeSummary {
  if (state.openWork || state.openBreak) {
    throw new RangeError("Der Tag kann mit offenen Zeitintervallen nicht abgeschlossen werden.");
  }
  return calculateWorkTime(state.workIntervals, state.breakIntervals);
}
