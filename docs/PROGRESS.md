# merkhet — Progress & Handoff

> Living state + next steps. The contract is `docs/GAME.md`; the honesty layer is
> `docs/DEVIATIONS.md` + `docs/LIMITATIONS.md`. Update this file in the same session as the
> work, per `CLAUDE.md`.

**Last updated:** 2026-08-28 (scaffold-resume session, branch `wip/m0`)

---

## Where things stand

- **Not live anywhere.** No remote, no push, no deploy — local commits only. PERSONAL
  world, repo at `C:\Users\admin\merkhet`. This session promotes `wip/m0` to `main` once
  verified (this repo has never had a `main` branch); see `docs/SCAFFOLD-REPORT.md`.
- **Nothing is playable.** No `project.godot`, no scene, no gameplay code exists.
  `docs/SESSION-0.md` is written and queued — it's James's to run next.
- **The tooling layer is built, tested, and green.** `pnpm test` passes in full: script
  checks, the gdharness self-test (10 real headless Godot runs), the web-smoke tool's
  self-test (4 runs against a stand-in HTML shell), and the backend's Vitest suite (35
  tests) against a real local D1 inside workerd. Real run output and counts are in
  `docs/SCAFFOLD-REPORT.md`, not just asserted here.

## What's built

- **Docs**: `GAME.md` (Game Brief, transcribed from `workshop/research/games-track.md`),
  `SESSION-0.md` (the 90-minute script), `DEVIATIONS.md`, `LIMITATIONS.md`, `LICENSES.md`
  (asset ledger with a per-row AI-generated disclosure column), this file,
  `DRAFT-WRITEUP.md` (devlog #0, staged for James), `SCAFFOLD-REPORT.md`, `CLAUDE.md`,
  `README.md`.
- **`tools/gdharness/` v0.1**: a Node CLI (`run.mjs`) plus a GDScript runner
  (`runner/harness_runner.gd`) that drives a Godot scene headless on a fixed frame
  schedule, injects scripted input via `Input.parse_input_event()`, asserts at named
  checkpoints, and emits `result.json` with a PASS / FAIL / BLOCKED verdict. Proven
  against its own agent-owned fixture (`tools/gdharness/fixture/` — one node that moves
  under input, **not the game**): a passing scenario (`move-and-jump.json`), a scenario
  that must fail (`must-fail.json`, and does), and two BLOCKED cases (a missing scene, a
  hung `_ready()` killed by the wall-clock bound). 10/10 self-tests green; both fixture
  scenarios re-verified live this session with real `result.json` output.
- **`backend/`**: a Cloudflare Worker (Hono + D1) — `GET /seed/today` and `GET /seed/:date`
  (an HMAC-derived daily seed, the previous day retained), `POST /runs` (Zod-validated,
  HMAC-signed, idempotent by nonce, per-IP and per-client rate limited in D1, server-side
  plausibility bounds that reject impossible runs and flag outliers off the board),
  `GET /board/:seed` (ranked, one row per client). 35 Vitest tests green inside workerd
  against a migrated local D1. Never deployed — `wrangler.toml` holds placeholders;
  `backend/README.md` has the full deploy runbook, James-only.
- **`tools/ci/`**: static script checks (`node --check` / JSON / `godot --check-only` /
  `bash -n`, 22/22 ok), a Godot-for-Linux installer for CI, and three env-gated steps
  (GUT, web export, Playwright smoke) that print a logged `SKIPPED:` line naming the exact
  missing prerequisite and exit 0 until `project.godot` and their other prerequisites
  exist — verified to do exactly that on this machine this session.
- **`.github/workflows/ci.yml`**: runs all of the above on `ubuntu-latest`, caches the
  Godot Linux binary, uploads harness/export artifacts. Written and dry-run locally;
  **never executed on GitHub Actions** — there is no remote yet (`docs/DEVIATIONS.md` #2).

## What's not built (by design — this is the scaffold, not the game)

- The game itself: zero scenes, zero scripts, zero art. Session 0 is next.
- `addons/gut/` (GUT unit tests) — vendored after Session 0, once there's a project for it
  to live in.
- Export presets, the real web export, and the Playwright smoke run against a real build —
  all gated on `project.godot` existing.
- `balance-lab`, `ship-pipeline` (the itch half), `netroom` — specified in `docs/GAME.md`
  §6, scheduled for weeks 4-5, week 8, and game #2 respectively.
- Brand assets (per-project glyph, favicon, OG image, itch capsule) — week 8, per
  `docs/DEVIATIONS.md` #8. The README carries a text-only portfolio attribution for now.
- Any of James's own accounts, deploys, or publishing — itch.io, Cloudflare, the GitHub
  remote — all James-only stops per `CLAUDE.md`.

## Next (in order)

1. **Session 0** (`docs/SESSION-0.md`, James at the keyboard, ~90 min): create
   `project.godot` at the repo root with the **Compatibility** renderer, fill the build
   record in `docs/GAME.md` §8 (Godot hash already recorded; GPU and AMD Adrenalin version
   are James's to add), move one sprite with eight lines of GDScript he types himself,
   commit.
2. Vendor GUT into `addons/gut/` and add the "Web" export preset so the three gated CI
   steps go live for real (they are already correctly SKIPPED-and-honest until then).
3. James builds the core loop over the two-session-a-week cadence in `docs/GAME.md` §7.
   Agents write harness scenarios and keep CI/docs current alongside — never gameplay.
4. **Wk2 gate, 2026-09-11**: the rung-0 mini-jam artifact, playable by a stranger — the
   tripwire recorded in `docs/DEVIATIONS.md` #1. If it's not playable by then, the plan
   reverts to jams.
5. Once James is ready: create the GitHub remote, push, and verify Actions goes green on
   Actions itself — not just locally (the standing "green locally isn't green on Actions"
   lesson) — before treating any of this as shipped. Then the itch.io page. Both
   James-only.

## Session log

### 2026-08-28 — scaffold resume and verification (this session)

Resumed from a provider-session-limit interruption (commit `6d80273`, "wip: scaffold in
progress ... UNVERIFIED"). Ran the full suite cold rather than trusting the salvage, per
the handoff's own instruction, and found two real bugs — neither in `pnpm test`'s own
default path, both in a CI step the root `test` script doesn't invoke:

1. `backend/test/api.test.ts`'s bounds test reused a single `client_id` across 5
   submissions while the test config's per-client rate limit is 3/min
   (`vitest.config.ts`), and rate limiting is checked before the bounds check in `app.ts`
   by design — so the 4th call returned `rate_limited` instead of the `version_unsupported`
   it meant to assert. Fixed by giving each submission in that test its own `client_id`;
   that test isn't exercising rate limiting, two other tests already do that explicitly.
2. `pnpm --filter merkhet-backend typecheck` (a separate CI step, not part of `pnpm test`)
   failed: `backend/vitest.config.ts` uses `node:url`'s `fileURLToPath` and `import.meta.url`,
   but `backend/tsconfig.json`'s explicit `types` allowlist had no `"node"` entry and
   `@types/node` wasn't a dependency at all. Fixed by adding `@types/node@22.18.10` (pinned
   to the Node 22 major, matching `engines.node`) and adding `"node"` to the `types` array;
   ledgered in `docs/LICENSES.md` row 13.

Everything else in the salvaged commit checked out on first read and first run: `pnpm test`
green end to end (22 script checks, 10 harness self-tests, 4 smoke-tool self-tests, 35
backend tests), backend typecheck now clean, gdharness proven live against both fixture
scenarios with real `result.json` output (PASS and FAIL, correctly told apart), and all
three gated CI steps print the correct `SKIPPED:` reason and exit 0 on this machine. Added
the four deliverables that were missing from the salvage: this file, `README.md`,
`docs/DRAFT-WRITEUP.md`, `docs/SCAFFOLD-REPORT.md`. Full verification evidence — exact
commands, counts, and output — is in `docs/SCAFFOLD-REPORT.md`. `wip/m0` promoted to `main`
once this session's commits land.
