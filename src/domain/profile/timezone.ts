/** Recorded days belong to a local date, which a different time zone would shift. */
export function isTimezoneChangeAllowed(currentTimezone: string, requestedTimezone: string, hasWorkdayData: boolean): boolean {
  return currentTimezone === requestedTimezone || !hasWorkdayData;
}
