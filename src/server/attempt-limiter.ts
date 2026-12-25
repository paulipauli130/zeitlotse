/**
 * Account-based throttle for sensitive checks. It complements the per-IP limits of
 * Better Auth, which depend on the reverse proxy forwarding a trustworthy client IP.
 * State is kept in memory because Zeitlotse runs as a single application process.
 */
type Attempts = { count: number; resetAt: number };

const MAX_KEYS = 10_000;

export class AttemptLimiter {
  private readonly entries = new Map<string, Attempts>();

  constructor(private readonly maxAttempts: number, private readonly windowMs: number) {}

  isBlocked(key: string, now = Date.now()): boolean {
    const entry = this.entries.get(key);
    if (!entry) return false;
    if (entry.resetAt <= now) {
      this.entries.delete(key);
      return false;
    }
    return entry.count >= this.maxAttempts;
  }

  record(key: string, now = Date.now()): void {
    const entry = this.entries.get(key);
    if (entry && entry.resetAt > now) {
      entry.count += 1;
      return;
    }
    if (this.entries.size >= MAX_KEYS) this.prune(now);
    this.entries.set(key, { count: 1, resetAt: now + this.windowMs });
  }

  clear(key: string): void {
    this.entries.delete(key);
  }

  private prune(now: number): void {
    for (const [key, entry] of this.entries) if (entry.resetAt <= now) this.entries.delete(key);
    // Under a flood of unique keys drop the oldest entries instead of growing without bound.
    for (const key of this.entries.keys()) {
      if (this.entries.size < MAX_KEYS) break;
      this.entries.delete(key);
    }
  }
}
