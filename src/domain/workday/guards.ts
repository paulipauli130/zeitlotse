// All dates are validated ISO calendar dates (YYYY-MM-DD), so lexical order is chronological.

export const isClosableDate = (localDate: string, today: string): boolean => localDate <= today;

/** Today may only be closed once something was recorded; past days without bookings may be closed. */
export function hasCloseEvidence(localDate: string, today: string, hasEvidence: boolean, targetMinutes: number): boolean {
  return localDate !== today || targetMinutes === 0 || hasEvidence;
}
