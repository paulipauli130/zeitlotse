"use client";

import { createContext, useCallback, useContext } from "react";
import { formatHours, type TimeFormat } from "@/lib/format";

const TimeFormatContext = createContext<TimeFormat>("clock");

/** Pages wrap their content with the account's setting, so the first rendering is already right. */
export const TimeFormatProvider = TimeFormatContext.Provider;
export const useTimeFormat = () => useContext(TimeFormatContext);

/** Formats minutes the way the account wants to see durations. */
export function useHours(): (minutes: number) => string {
  const format = useTimeFormat();
  return useCallback((minutes: number) => formatHours(minutes, format), [format]);
}
