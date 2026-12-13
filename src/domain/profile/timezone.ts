export function assertTimezoneChangeAllowed(currentTimezone: string, requestedTimezone: string, hasWorkdayData: boolean): void {
  if (currentTimezone !== requestedTimezone && hasWorkdayData) {
    throw new Error("TIMEZONE_LOCKED");
  }
}
