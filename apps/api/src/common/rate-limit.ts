import { HttpException, HttpStatus } from '@nestjs/common';

/** Fixed-window in-memory limiter: enough for one API instance. */
export class RateLimiter {
  private readonly hits = new Map<string, { count: number; resetAt: number }>();

  constructor(
    private readonly limit: number,
    private readonly windowMs: number,
  ) {}

  check(key: string): void {
    const now = Date.now();
    const entry = this.hits.get(key);
    if (!entry || entry.resetAt <= now) {
      this.hits.set(key, { count: 1, resetAt: now + this.windowMs });
      if (this.hits.size > 10_000) for (const [k, e] of this.hits) if (e.resetAt <= now) this.hits.delete(k);
      return;
    }
    entry.count += 1;
    if (entry.count > this.limit) throw new HttpException('Too many requests, please wait a minute.', HttpStatus.TOO_MANY_REQUESTS);
  }
}
