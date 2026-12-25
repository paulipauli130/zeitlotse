const VALID_MS = 5 * 60_000;
// Global, because the auth route and the API routes may be bundled with their own copy of this module.
const confirmations = ((globalThis as { __zeitlotseConfirmations?: Map<string, number> }).__zeitlotseConfirmations ??= new Map());

/** Remembers for a few minutes that this session has given the password. */
export function rememberConfirmation(sessionId: string, now = Date.now()): void {
  for (const [id, until] of confirmations) if (until <= now) confirmations.delete(id);
  confirmations.set(sessionId, now + VALID_MS);
}

export const hasRecentConfirmation = (sessionId: string, now = Date.now()): boolean => (confirmations.get(sessionId) ?? 0) > now;
