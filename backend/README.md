# merkhet backend

Cloudflare Worker (Hono 4 + D1) that publishes the **daily seed** and keeps the
**leaderboard**. Plain HTTP, no sockets, no real-time state. Agents built and test it;
**James deploys it** (nothing here has ever run on Cloudflare).

```
pnpm --filter merkhet-backend test        # Vitest inside workerd, real local D1, migrations applied
pnpm --filter merkhet-backend typecheck
pnpm --filter merkhet-backend dev         # wrangler dev (needs backend/.dev.vars, see .dev.vars.example)
```

## Routes

| Route | Purpose | Notes |
|---|---|---|
| `GET /` | route index | |
| `GET /health` | liveness | `{ ok, service, version, now }` |
| `GET /seed/today` | today's seed and the retained previous day(s) | rotates at 00:00 UTC; `Cache-Control: public, max-age≤300` |
| `GET /seed/:date` | one published seed | `404 seed_not_published` for the future, `410 seed_expired` past the grace window, `400 invalid_date` |
| `POST /runs` | submit a signed run summary | `201` stored · `200` idempotent replay · see errors below |
| `GET /board/:seed?limit=20` | top runs for a seed | best unflagged run per client; `limit` 1..100; `Cache-Control: public, max-age=15` |

### The daily seed

`seed = first 4 bytes of HMAC-SHA256(SEED_SECRET, "merkhet-seed:v1:" + YYYY-MM-DD)` as an
unsigned 32-bit integer — deterministic, never stored, and unknowable for future dates
without the secret. Godot's `seed(int)` takes it directly. The previous day's seed stays
accepted for `SEED_GRACE_DAYS` (default 1) so a run that crosses midnight still lands.

```json
GET /seed/today
{
  "today":    { "date": "2026-08-28", "seed": 1867123456, "seed_hex": "6f4a2b40", "published_at": "2026-08-28T00:00:00.000Z" },
  "retained": [ { "date": "2026-08-27", "seed": 3021554322, "seed_hex": "b41d1a92", "published_at": "2026-08-27T00:00:00.000Z" } ],
  "grace_days": 1,
  "next_rotation_at": "2026-08-29T00:00:00.000Z"
}
```

(Values illustrative — the real ones depend on `SEED_SECRET`.)

### Submitting a run

```json
POST /runs
{
  "seed": 3021554322,
  "seed_date": "2026-08-27",
  "score": 2500,
  "duration_ms": 600000,
  "version": "0.1.0",
  "client_id": "c0ffee-8-to-64-urlsafe-chars",
  "nonce": "n0nce-16-to-64-urlsafe-chars",
  "handle": "james",
  "signature": "<hex HMAC-SHA256>"
}
```

**Signature** = `HMAC-SHA256(RUN_SIGNING_KEY, canonical)` where

```
canonical = "merkhet-run:v1" + "|" + seed + "|" + seed_date + "|" + score + "|" + duration_ms
          + "|" + version + "|" + client_id + "|" + nonce + "|" + handle_as_sent
```

`handle_as_sent` is the exact string in the JSON (empty string when omitted). The server
sanitises the handle for storage only (`[A-Za-z0-9 _.-]`, ≤ 16 chars, `anon` if empty),
so clients never replicate the sanitiser to sign. `client_id` is a random per-install id
the client keeps in its save file; `nonce` is random per submission. Both are never shown.

Order of checks and the error you get back:

| Status | `error` | Why |
|---|---|---|
| 429 | `rate_limited` (`scope: ip`) | more than `RATE_LIMIT_IP_PER_MIN` POSTs from one IP this minute; `Retry-After` set |
| 400 | `invalid_json` / `validation_failed` (`issues[]`) | body shape (Zod) |
| 429 | `rate_limited` (`scope: client`) | more than `RATE_LIMIT_CLIENT_PER_MIN` from one `client_id` |
| 401 | `bad_signature` | HMAC does not match |
| 422 | `seed_not_published` / `seed_expired` / `seed_mismatch` | date outside the window, or `seed` is not that date's seed |
| 422 | `version_unsupported` | below `GAME_VERSION_MIN` |
| 422 | `duration_too_short` / `duration_too_long` | outside `[MIN_RUN_MS, MAX_RUN_MS]` |
| 422 | `run_predates_seed` | the run is longer than the time since its seed was published |
| 422 | `score_implausible` (`max_plausible_score`) | `score > ceil(duration_s) × MAX_SCORE_PER_SECOND` |
| 409 | `nonce_reuse` | same nonce, different summary |
| 200 | — (`idempotent: true`) | same nonce, same summary: the stored run is returned again |
| 201 | — | stored; `flagged: true` with `flag_reason: score_outlier` above `OUTLIER_FRACTION` of the ceiling (kept, hidden from the board) |

What this does and does not prove is spelled out in `docs/LIMITATIONS.md` (the signing key
ships in the client; the ceiling is a guess until scoring exists; a well-formed fake inside
the ceiling is undetectable without replay verification).

### Board

```json
GET /board/3021554322?limit=3
{ "seed": 3021554322, "limit": 3, "total_clients": 3,
  "entries": [ { "rank": 1, "id": "…uuid…", "handle": "bob", "score": 1200, "duration_ms": 350000, "version": "0.1.0", "received_at": "…" }, … ] }
```

Ranking: score desc, then shorter `duration_ms`, then earlier `received_at`; one row per
`client_id` (its best); flagged runs excluded.

## Configuration

`wrangler.toml` `[vars]` hold the tunables (all strings; parsed and validated per request by
`src/config.ts`, which throws on garbage). Secrets are never in the file:

```
wrangler secret put SEED_SECRET        # rotating this changes every future seed (and invalidates today's)
wrangler secret put RUN_SIGNING_KEY    # must match the key compiled into the client build
wrangler secret put IP_HASH_SALT
```

Local: copy `.dev.vars.example` to `.dev.vars`.

## Deploy runbook (James; agents never run these)

```
cd backend
wrangler login
wrangler d1 create merkhet                       # paste the printed database_id into wrangler.toml
wrangler d1 migrations apply merkhet --remote    # applies migrations/0001_init.sql
wrangler secret put SEED_SECRET
wrangler secret put RUN_SIGNING_KEY
wrangler secret put IP_HASH_SALT
wrangler deploy
curl https://merkhet-api.<account>.workers.dev/health
curl https://merkhet-api.<account>.workers.dev/seed/today
```

Then set `ALLOWED_ORIGINS` to the itch embed origin and the Pages mirror, redeploy, and
record the live URLs in `docs/PROGRESS.md`. `compatibility_date` must stay ≤ the workerd
bundled by the pinned wrangler; bump both together.

## Layout

```
src/app.ts        routes + middleware          src/config.ts     typed vars
src/seed.ts       HMAC daily seed              src/signature.ts  canonical form + HMAC verify
src/schema.ts     Zod validation               src/bounds.ts     anti-cheat bounds
src/ratelimit.ts  D1 fixed-window counters     src/runs.ts       SQL for runs + board
migrations/       D1 migrations                test/             Vitest (workerd) suites
```
