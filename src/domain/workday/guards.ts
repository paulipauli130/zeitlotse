export function assertWorkdaysOpen(statuses: readonly (string | null | undefined)[]): void {
  if (statuses.some((status) => status !== "open")) {
    throw new Error("DAY_CLOSED");
  }
}

export function assertWorkdayNotFuture(localDate: string, today: string): void {
  // Both arguments are validated ISO calendar dates (YYYY-MM-DD), so lexical order is chronological.
  if (localDate > today) {
    throw new Error("FUTURE_WORKDAY");
  }
}

export function assertWorkdayHasCloseEvidence(
  localDate: string,
  today: string,
  hasEvidence: boolean,
): void {
  if (localDate === today && !hasEvidence) {
    throw new Error("DAY_NOT_STARTED");
  }
}
