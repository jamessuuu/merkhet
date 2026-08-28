// End-to-end through the Worker (SELF.fetch) against the migrated local D1.
// Secrets and limits come from vitest.config.ts: SEED_SECRET=test-seed-secret,
// RUN_SIGNING_KEY=test-signing-key, IP limit 5/min, client limit 3/min.
import { SELF } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { addUtcDays, seedForDate, utcDateKey } from '../src/seed';
import { signRun, type RunSummary } from '../src/signature';

const SEED_SECRET = 'test-seed-secret';
const SIGNING_KEY = 'test-signing-key';
const today = utcDateKey(new Date());
const yesterday = addUtcDays(today, -1);

let counter = 0;
function fresh(prefix: string): string {
  counter += 1;
  return `${prefix}-${String(counter).padStart(4, '0')}-${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
}

/** A valid run on YESTERDAY's seed (always >= 24 h old, so run_predates_seed can never trip by accident). */
async function validRun(overrides: Partial<RunSummary> = {}): Promise<RunSummary> {
  const seed = (await seedForDate(SEED_SECRET, yesterday)).seed;
  return { seed, seed_date: yesterday, score: 2500, duration_ms: 600_000, version: '0.1.0', client_id: fresh('client'), nonce: fresh('nonce'), handle: 'james', ...overrides };
}

async function submit(run: RunSummary, opts: { ip?: string; signature?: string; extra?: Record<string, unknown>; omitHandle?: boolean } = {}) {
  const signature = opts.signature ?? (await signRun(SIGNING_KEY, run));
  const body: Record<string, unknown> = { ...run, signature, ...(opts.extra ?? {}) };
  if (opts.omitHandle) delete body.handle;
  const res = await SELF.fetch('https://merkhet.test/runs', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'cf-connecting-ip': opts.ip ?? '203.0.113.10' },
    body: JSON.stringify(body),
  });
  return { status: res.status, headers: res.headers, json: (await res.json()) as Record<string, any> };
}

async function get(path: string) {
  const res = await SELF.fetch(`https://merkhet.test${path}`);
  return { status: res.status, headers: res.headers, json: (await res.json()) as Record<string, any> };
}

describe('GET /health and /', () => {
  it('answers with service identity and no-store caching', async () => {
    const h = await get('/health');
    expect(h.status).toBe(200);
    expect(h.json).toMatchObject({ ok: true, service: 'merkhet-api' });
    expect(h.headers.get('cache-control')).toBe('no-store');
    expect(h.headers.get('x-content-type-options')).toBe('nosniff');
    expect((await get('/')).json.routes).toContain('POST /runs');
    expect((await get('/nope')).status).toBe(404);
  });
});

describe('GET /seed', () => {
  it('/seed/today publishes today plus the retained previous day, deterministically', async () => {
    const a = await get('/seed/today');
    const b = await get('/seed/today');
    expect(a.status).toBe(200);
    expect(a.json.today.date).toBe(today);
    expect(a.json.today.seed).toBe((await seedForDate(SEED_SECRET, today)).seed);
    expect(a.json.retained.map((r: { date: string }) => r.date)).toEqual([yesterday]);
    expect(a.json.grace_days).toBe(1);
    expect(a.json).toEqual(b.json);
    expect(a.headers.get('cache-control')).toMatch(/^public, max-age=\d+$/);
  });

  it('/seed/:date serves today and yesterday, 404s the future, 410s expired, 400s garbage', async () => {
    expect((await get(`/seed/${today}`)).json.status).toBe('today');
    expect((await get(`/seed/${yesterday}`)).json.status).toBe('retained');
    const future = await get(`/seed/${addUtcDays(today, 1)}`);
    expect(future.status).toBe(404);
    expect(future.json.error).toBe('seed_not_published');
    const expired = await get(`/seed/${addUtcDays(today, -2)}`);
    expect(expired.status).toBe(410);
    expect(expired.json.error).toBe('seed_expired');
    expect((await get('/seed/2026-02-30')).status).toBe(400);
    expect((await get('/seed/tomorrow')).status).toBe(400);
  });
});

describe('POST /runs', () => {
  it('accepts a signed, plausible run (201) and exposes it on the board', async () => {
    const run = await validRun();
    const r = await submit(run);
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    expect(r.json.idempotent).toBe(false);
    expect(r.json.run).toMatchObject({ seed: run.seed, score: 2500, duration_ms: 600_000, handle: 'james', flagged: false, flag_reason: null });
    expect(r.json.run.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(r.json.max_plausible_score).toBe(30_000);
    const board = await get(`/board/${run.seed}`);
    expect(board.json.entries).toHaveLength(1);
    expect(board.json.entries[0]).toMatchObject({ rank: 1, id: r.json.run.id, handle: 'james', score: 2500 });
    expect(board.json.entries[0].client_id).toBeUndefined();
  });

  it('is idempotent by nonce: same payload replays 200, different payload with the same nonce is 409', async () => {
    const run = await validRun();
    const first = await submit(run);
    const replay = await submit(run);
    expect(first.status).toBe(201);
    expect(replay.status).toBe(200);
    expect(replay.json.idempotent).toBe(true);
    expect(replay.json.run.id).toBe(first.json.run.id);
    const reuse = await submit({ ...run, score: 2600 });
    expect(reuse.status).toBe(409);
    expect(reuse.json.error).toBe('nonce_reuse');
    expect((await get(`/board/${run.seed}`)).json.entries).toHaveLength(1);
  });

  it('rejects bad signatures (401) and tampered fields', async () => {
    const run = await validRun();
    const good = await signRun(SIGNING_KEY, run);
    expect((await submit(run, { signature: 'f'.repeat(64) })).status).toBe(401);
    expect((await submit({ ...run, score: 9999 }, { signature: good })).status).toBe(401);
    expect((await submit(run, { signature: await signRun('wrong-key', run) })).status).toBe(401);
  });

  it('validates shape with Zod and names every failing field (400)', async () => {
    const run = await validRun();
    const r = await submit({ ...run, score: -1, version: 'latest', nonce: 'short' } as RunSummary, { extra: { unexpected: true } });
    expect(r.status).toBe(400);
    expect(r.json.error).toBe('validation_failed');
    const paths = r.json.issues.map((i: { path: string }) => i.path);
    expect(paths).toEqual(expect.arrayContaining(['score', 'version', 'nonce']));
    expect(paths.some((p: string) => p === '(root)' || p === 'unexpected')).toBe(true);
    const notJson = await SELF.fetch('https://merkhet.test/runs', { method: 'POST', body: '{nope', headers: { 'content-type': 'application/json' } });
    expect(notJson.status).toBe(400);
    expect(((await notJson.json()) as { error: string }).error).toBe('invalid_json');
  });

  it('refuses unpublished, expired and mismatched seeds (422)', async () => {
    const run = await validRun();
    const tomorrow = addUtcDays(today, 1);
    const future = await submit({ ...run, seed_date: tomorrow, seed: (await seedForDate(SEED_SECRET, tomorrow)).seed });
    expect(future.status).toBe(422);
    expect(future.json.error).toBe('seed_not_published');
    const old = addUtcDays(today, -2);
    const expired = await submit({ ...run, seed_date: old, seed: (await seedForDate(SEED_SECRET, old)).seed });
    expect(expired.status).toBe(422);
    expect(expired.json.error).toBe('seed_expired');
    const mismatch = await submit({ ...run, seed: (run.seed + 1) >>> 0 });
    expect(mismatch.status).toBe(422);
    expect(mismatch.json.error).toBe('seed_mismatch');
  });

  it('enforces the score ceiling and duration bounds (422) and flags outliers off the board', async () => {
    // Each submission below gets its own client_id: this test exercises bounds
    // checking, not rate limiting, and the client limit in tests (3/min, see
    // vitest.config.ts) would otherwise trip on the 4th of these 5 calls before
    // the bounds check is ever reached (rate limit is checked first in app.ts).
    const run = await validRun();
    const impossible = await submit({ ...run, client_id: fresh('client'), score: 30_001 });
    expect(impossible.status).toBe(422);
    expect(impossible.json).toMatchObject({ error: 'score_implausible', max_plausible_score: 30_000 });
    expect((await submit({ ...run, client_id: fresh('client'), duration_ms: 631_000 })).json.error).toBe('duration_too_long');
    expect((await submit({ ...run, client_id: fresh('client'), duration_ms: 999 })).json.error).toBe('duration_too_short');
    expect((await submit({ ...run, client_id: fresh('client'), version: '0.0.1' })).json.error).toBe('version_unsupported');
    const outlier = await submit({ ...run, client_id: fresh('client'), score: 29_000 });
    expect(outlier.status).toBe(201);
    expect(outlier.json.run).toMatchObject({ flagged: true, flag_reason: 'score_outlier' });
    expect((await get(`/board/${run.seed}`)).json.entries).toHaveLength(0);
  });

  it('normalises handles and never trusts the raw string', async () => {
    const run = await validRun({ handle: '  <b>Mallory</b>     the-Great!!! extra words beyond limit ' });
    const r = await submit(run);
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    expect(r.json.run.handle).toBe('bMalloryb the-Gr');
    // No handle at all: the client signs with handle '' and the server stores 'anon'.
    const noHandle = await submit(await validRun({ handle: '' }), { omitHandle: true });
    expect(noHandle.status, JSON.stringify(noHandle.json)).toBe(201);
    expect(noHandle.json.run.handle).toBe('anon');
    // Signed with a handle but sent without one: the signature no longer covers what arrived.
    const stripped = await submit(await validRun({ handle: 'james' }), { omitHandle: true });
    expect(stripped.status).toBe(401);
  });

  it('rate-limits per client (3/min in tests) with Retry-After', async () => {
    const client = fresh('client');
    const codes = [];
    for (let i = 0; i < 4; i++) codes.push((await submit(await validRun({ client_id: client }), { ip: '203.0.113.50' })).status);
    expect(codes).toEqual([201, 201, 201, 429]);
    const last = await submit(await validRun({ client_id: client }), { ip: '203.0.113.50' });
    expect(last.json).toMatchObject({ error: 'rate_limited', scope: 'client' });
    expect(Number(last.headers.get('retry-after'))).toBeGreaterThan(0);
  });

  it('rate-limits per IP (5/min in tests) across different clients, and other IPs are unaffected', async () => {
    const codes = [];
    for (let i = 0; i < 6; i++) codes.push((await submit(await validRun(), { ip: '198.51.100.7' })).status);
    expect(codes).toEqual([201, 201, 201, 201, 201, 429]);
    expect((await submit(await validRun(), { ip: '198.51.100.8' })).status).toBe(201);
  });
});

describe('GET /board/:seed', () => {
  it('ranks best-per-client by score, then shorter duration, then earlier submission, honouring limit', async () => {
    const seed = (await seedForDate(SEED_SECRET, yesterday)).seed;
    const alice = fresh('alice');
    const bob = fresh('bob');
    const carol = fresh('carol');
    expect((await submit(await validRun({ client_id: alice, score: 1000, duration_ms: 300_000, handle: 'alice' }), { ip: '203.0.113.1' })).status).toBe(201);
    expect((await submit(await validRun({ client_id: alice, score: 1200, duration_ms: 400_000, handle: 'alice' }), { ip: '203.0.113.1' })).status).toBe(201);
    expect((await submit(await validRun({ client_id: bob, score: 1200, duration_ms: 350_000, handle: 'bob' }), { ip: '203.0.113.2' })).status).toBe(201);
    expect((await submit(await validRun({ client_id: carol, score: 900, duration_ms: 100_000, handle: 'carol' }), { ip: '203.0.113.3' })).status).toBe(201);
    const board = await get(`/board/${seed}`);
    expect(board.status).toBe(200);
    expect(board.json.total_clients).toBe(3);
    expect(board.json.entries.map((e: { handle: string; rank: number; score: number }) => [e.rank, e.handle, e.score])).toEqual([[1, 'bob', 1200], [2, 'alice', 1200], [3, 'carol', 900]]);
    const limited = await get(`/board/${seed}?limit=2`);
    expect(limited.json.entries).toHaveLength(2);
    expect(limited.json.limit).toBe(2);
    expect(limited.headers.get('cache-control')).toBe('public, max-age=15');
  });

  it('rejects bad seeds and limits (400) and returns an empty board for an unknown seed', async () => {
    expect((await get('/board/abc')).status).toBe(400);
    expect((await get('/board/-1')).status).toBe(400);
    expect((await get('/board/1?limit=0')).status).toBe(400);
    expect((await get('/board/1?limit=101')).status).toBe(400);
    expect((await get('/board/1?limit=ten')).status).toBe(400);
    const empty = await get('/board/4294967295');
    expect(empty.status).toBe(200);
    expect(empty.json).toMatchObject({ seed: 4294967295, limit: 20, total_clients: 0, entries: [] });
  });
});
