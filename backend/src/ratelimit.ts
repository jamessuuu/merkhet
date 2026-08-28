// Fixed-window counters in D1. One row per (scope, key, minute). Chosen over
// the Workers rate-limit binding so it runs identically in tests, locally and
// in production, with nothing to provision. Known trade-offs are in
// docs/LIMITATIONS.md: a client can burst up to 2x the limit across a window
// boundary, and concurrent requests race on the same counter.

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  reset_at: number; // epoch seconds when the current window ends
}

export const WINDOW_SECONDS = 60;

export async function hitRateLimit(db: D1Database, scope: string, key: string, limit: number, now: Date, windowSeconds = WINDOW_SECONDS): Promise<RateLimitResult> {
  const nowSec = Math.floor(now.getTime() / 1000);
  const windowStart = nowSec - (nowSec % windowSeconds);
  const bucket = `${scope}:${key}:${windowStart}`;
  const row = await db
    .prepare('INSERT INTO rate_limits (bucket, count, window_start) VALUES (?1, 1, ?2) ON CONFLICT(bucket) DO UPDATE SET count = count + 1 RETURNING count')
    .bind(bucket, windowStart)
    .first<{ count: number }>();
  const count = row?.count ?? 1;
  return { allowed: count <= limit, limit, remaining: Math.max(0, limit - count), reset_at: windowStart + windowSeconds };
}

/** Drop counters older than keepSeconds. Called opportunistically from the write path. */
export async function pruneRateLimits(db: D1Database, now: Date, keepSeconds = 5 * WINDOW_SECONDS): Promise<number> {
  const cutoff = Math.floor(now.getTime() / 1000) - keepSeconds;
  const res = await db.prepare('DELETE FROM rate_limits WHERE window_start < ?1').bind(cutoff).run();
  return res.meta.changes ?? 0;
}
