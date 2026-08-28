import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { hitRateLimit, pruneRateLimits } from '../src/ratelimit';

const NOW = new Date('2026-08-28T13:45:10Z');

describe('hitRateLimit (D1 fixed window)', () => {
  it('allows exactly `limit` hits in a window, then blocks, and reports the reset time', async () => {
    const results = [];
    for (let i = 0; i < 4; i++) results.push(await hitRateLimit(env.DB, 'ip', 'k1', 3, NOW));
    expect(results.map((r) => r.allowed)).toEqual([true, true, true, false]);
    expect(results.map((r) => r.remaining)).toEqual([2, 1, 0, 0]);
    expect(results[3]!.reset_at).toBe(Math.floor(Date.parse('2026-08-28T13:46:00Z') / 1000));
  });

  it('keeps scopes, keys and windows independent', async () => {
    for (let i = 0; i < 3; i++) await hitRateLimit(env.DB, 'ip', 'k1', 3, NOW);
    expect((await hitRateLimit(env.DB, 'ip', 'k1', 3, NOW)).allowed).toBe(false);
    expect((await hitRateLimit(env.DB, 'client', 'k1', 3, NOW)).allowed).toBe(true);
    expect((await hitRateLimit(env.DB, 'ip', 'k2', 3, NOW)).allowed).toBe(true);
    const nextWindow = new Date(NOW.getTime() + 60_000);
    expect((await hitRateLimit(env.DB, 'ip', 'k1', 3, nextWindow)).allowed).toBe(true);
  });

  it('prunes counters older than the keep window and leaves live ones', async () => {
    await hitRateLimit(env.DB, 'ip', 'old', 3, new Date(NOW.getTime() - 10 * 60_000));
    await hitRateLimit(env.DB, 'ip', 'live', 3, NOW);
    const removed = await pruneRateLimits(env.DB, NOW);
    expect(removed).toBe(1);
    const rows = await env.DB.prepare('SELECT bucket FROM rate_limits ORDER BY bucket').all<{ bucket: string }>();
    expect(rows.results.map((r) => r.bucket.split(':')[1])).toEqual(['live']);
  });
});
