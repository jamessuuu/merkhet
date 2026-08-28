// merkhet API — Hono app. Routes:
//   GET  /              route index
//   GET  /health        liveness
//   GET  /seed/today    today's seed + the retained previous day(s)
//   GET  /seed/:date    one published seed (404 future, 410 expired)
//   POST /runs          submit a signed run summary (idempotent by nonce)
//   GET  /board/:seed   top runs for a seed (?limit=1..100)

import { Hono, type Context } from 'hono';
import { cors } from 'hono/cors';
import { evaluateRunBounds } from './bounds';
import { configFrom, type Config } from './config';
import { sha256Hex } from './crypto';
import { hitRateLimit, pruneRateLimits } from './ratelimit';
import { findRunByNonce, insertRun, publicRun, topRuns, type RunRow } from './runs';
import { BoardQuery, RunSubmission, SeedParam, issuesOf, normalizeHandle } from './schema';
import { isDateKey, nextRotationAt, retainedDates, seedForDate, seedStatus, utcDateKey } from './seed';
import { verifyRun } from './signature';

export const API_VERSION = '0.1.0';

type Variables = { cfg: Config; now: Date };
export type AppEnv = { Bindings: Env; Variables: Variables };

export function createApp(): Hono<AppEnv> {
  const app = new Hono<AppEnv>();

  app.use('*', async (c, next) => {
    c.set('cfg', configFrom(c.env));
    c.set('now', new Date());
    await next();
    c.header('X-Content-Type-Options', 'nosniff');
    c.header('X-Merkhet-Api', API_VERSION);
    if (!c.res.headers.has('Cache-Control')) c.header('Cache-Control', 'no-store');
  });

  app.use('*', (c, next) => {
    const allowed = c.get('cfg').allowedOrigins;
    return cors({
      origin: (origin) => (allowed.includes('*') || allowed.includes(origin) ? origin : ''),
      allowMethods: ['GET', 'POST', 'OPTIONS'],
      allowHeaders: ['Content-Type'],
      maxAge: 600,
    })(c, next);
  });

  app.onError((err, c) => {
    console.error('unhandled', err);
    return c.json({ error: 'internal', message: 'unexpected server error' }, 500);
  });
  app.notFound((c) => c.json({ error: 'not_found', message: `no route for ${c.req.method} ${new URL(c.req.url).pathname}` }, 404));

  app.get('/', (c) =>
    c.json({
      service: 'merkhet-api',
      version: API_VERSION,
      routes: ['GET /health', 'GET /seed/today', 'GET /seed/:date', 'POST /runs', 'GET /board/:seed?limit=20'],
    }),
  );

  app.get('/health', (c) => c.json({ ok: true, service: 'merkhet-api', version: API_VERSION, now: c.get('now').toISOString() }));

  app.get('/seed/today', async (c) => {
    const cfg = c.get('cfg');
    const now = c.get('now');
    const today = await seedForDate(c.env.SEED_SECRET, utcDateKey(now));
    const retained = await Promise.all(retainedDates(now, cfg.seedGraceDays).map((d) => seedForDate(c.env.SEED_SECRET, d)));
    const secondsToRotation = Math.max(1, Math.floor((Date.parse(nextRotationAt(now)) - now.getTime()) / 1000));
    c.header('Cache-Control', `public, max-age=${Math.min(300, secondsToRotation)}`);
    return c.json({ today, retained, grace_days: cfg.seedGraceDays, next_rotation_at: nextRotationAt(now) });
  });

  app.get('/seed/:date', async (c) => {
    const date = c.req.param('date');
    if (!isDateKey(date)) return c.json({ error: 'invalid_date', message: 'expected YYYY-MM-DD (UTC)' }, 400);
    const status = seedStatus(date, c.get('now'), c.get('cfg').seedGraceDays);
    if (status === 'unpublished') return c.json({ error: 'seed_not_published', message: `the seed for ${date} is not published yet`, date }, 404);
    if (status === 'expired') return c.json({ error: 'seed_expired', message: `the seed for ${date} is no longer accepting runs; its board is still readable`, date }, 410);
    const record = await seedForDate(c.env.SEED_SECRET, date);
    c.header('Cache-Control', 'public, max-age=300');
    return c.json({ ...record, status });
  });

  app.post('/runs', async (c) => {
    const cfg = c.get('cfg');
    const now = c.get('now');
    const ip = c.req.header('cf-connecting-ip') ?? '0.0.0.0';
    const ipHash = (await sha256Hex(`${c.env.IP_HASH_SALT}:${ip}`)).slice(0, 32);

    const ipLimit = await hitRateLimit(c.env.DB, 'ip', ipHash, cfg.rateLimitIpPerMin, now);
    if (!ipLimit.allowed) return rateLimited(c, ipLimit, 'ip');

    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: 'invalid_json', message: 'request body must be a JSON object' }, 400);
    }
    const parsed = RunSubmission.safeParse(body);
    if (!parsed.success) return c.json({ error: 'validation_failed', issues: issuesOf(parsed.error) }, 400);
    const input = parsed.data;

    const clientLimit = await hitRateLimit(c.env.DB, 'client', input.client_id, cfg.rateLimitClientPerMin, now);
    if (!clientLimit.allowed) return rateLimited(c, clientLimit, 'client');

    // The signature covers the handle exactly as sent ('' when omitted); the
    // server normalises it for storage only, so clients never have to
    // replicate the normalisation to sign correctly.
    const signed = {
      seed: input.seed,
      seed_date: input.seed_date,
      score: input.score,
      duration_ms: input.duration_ms,
      version: input.version,
      client_id: input.client_id,
      nonce: input.nonce,
      handle: input.handle ?? '',
    };
    if (!(await verifyRun(c.env.RUN_SIGNING_KEY, signed, input.signature))) {
      return c.json({ error: 'bad_signature', message: 'signature does not match the run summary' }, 401);
    }
    const summary = { ...signed, handle: normalizeHandle(input.handle) };

    if (!isDateKey(summary.seed_date)) return c.json({ error: 'validation_failed', issues: [{ path: 'seed_date', message: 'not a real UTC date' }] }, 400);
    const status = seedStatus(summary.seed_date, now, cfg.seedGraceDays);
    if (status === 'unpublished') return c.json({ error: 'seed_not_published', message: `the seed for ${summary.seed_date} is not published yet` }, 422);
    if (status === 'expired') return c.json({ error: 'seed_expired', message: `the seed for ${summary.seed_date} stopped accepting runs after ${cfg.seedGraceDays} day(s)` }, 422);
    const expectedSeed = await seedForDate(c.env.SEED_SECRET, summary.seed_date);
    if (expectedSeed.seed !== summary.seed) return c.json({ error: 'seed_mismatch', message: `seed ${summary.seed} is not the published seed for ${summary.seed_date}` }, 422);

    const bounds = evaluateRunBounds(cfg, summary, now);
    if (!bounds.ok) return c.json({ error: bounds.code, message: bounds.detail, ...(bounds.max_plausible_score !== undefined ? { max_plausible_score: bounds.max_plausible_score } : {}) }, 422);

    const payloadHash = await sha256Hex(JSON.stringify(summary));
    const existing = await findRunByNonce(c.env.DB, summary.nonce);
    if (existing) {
      if (existing.payload_hash === payloadHash) return c.json({ run: publicRun(existing), idempotent: true }, 200);
      return c.json({ error: 'nonce_reuse', message: 'this nonce was already used for a different run summary' }, 409);
    }

    const row: RunRow = {
      id: crypto.randomUUID(),
      nonce: summary.nonce,
      seed: summary.seed,
      seed_date: summary.seed_date,
      score: summary.score,
      duration_ms: summary.duration_ms,
      version: summary.version,
      client_id: summary.client_id,
      handle: summary.handle,
      payload_hash: payloadHash,
      flagged: bounds.flagged ? 1 : 0,
      flag_reason: bounds.flag_reason,
      ip_hash: ipHash,
      received_at: now.toISOString(),
    };
    try {
      await insertRun(c.env.DB, row);
    } catch (err) {
      // Two identical submissions racing: the UNIQUE(nonce) constraint wins; replay the stored one.
      const raced = await findRunByNonce(c.env.DB, summary.nonce);
      if (raced && raced.payload_hash === payloadHash) return c.json({ run: publicRun(raced), idempotent: true }, 200);
      throw err;
    }
    c.executionCtx.waitUntil(pruneRateLimits(c.env.DB, now));
    return c.json({ run: publicRun(row), idempotent: false, max_plausible_score: bounds.max_plausible_score, board: `/board/${row.seed}` }, 201);
  });

  app.get('/board/:seed', async (c) => {
    const seedParsed = SeedParam.safeParse(c.req.param('seed'));
    if (!seedParsed.success) return c.json({ error: 'validation_failed', issues: [{ path: 'seed', message: 'expected an unsigned 32-bit integer' }] }, 400);
    const queryParsed = BoardQuery.safeParse({ limit: c.req.query('limit') });
    if (!queryParsed.success) return c.json({ error: 'validation_failed', issues: issuesOf(queryParsed.error) }, 400);
    const { entries, total_clients } = await topRuns(c.env.DB, seedParsed.data, queryParsed.data.limit);
    c.header('Cache-Control', 'public, max-age=15');
    return c.json({ seed: seedParsed.data, limit: queryParsed.data.limit, total_clients, entries });
  });

  return app;
}

function rateLimited(c: Context<AppEnv>, r: { limit: number; reset_at: number }, scope: 'ip' | 'client'): Response {
  const retryAfter = Math.max(1, r.reset_at - Math.floor(Date.now() / 1000));
  c.header('Retry-After', String(retryAfter));
  c.header('X-RateLimit-Limit', String(r.limit));
  c.header('X-RateLimit-Reset', String(r.reset_at));
  return c.json({ error: 'rate_limited', scope, message: `too many submissions for this ${scope}; retry in ${retryAfter}s`, retry_after_seconds: retryAfter }, 429);
}
