# Deviations

Every place this repository departs from the Game Brief (`docs/GAME.md`), the
`gdharness` tool spec (`guilds/game-guild/tools/gdharness.md`) or BATCH-2-STANDARDS,
with the reasoning — so a future reader is never left guessing. Repo truth wins over
any doc; this file is the record of *why* the repo made the call.

## 1. Rung 0 is compressed into weeks 1–2 — with a tripwire (2026-08-28)

The capability ladder makes rung 1 (a finished itch.io game) depend on rung 0
(3–5 jam entries). James has **zero** jam entries. Rather than spend two months on jams
first, rung 0 runs *inside* this project: a **3-day self-imposed jam in weeks 1–2** (one
mechanic, one screen, playable by a stranger) plus **one real public jam submission**
during the window, so a genuine rung-0 artifact exists.

**Tripwire:** if by the week-2 gate (2026-09-11) the artifact does not exist *or* is not
playable by a stranger, merkhet stops and the plan reverts to jams. The prerequisite exists
to prove "can finish"; this tests the claim in week 2 instead of assuming it. The
deviation is deliberate, dated, and named here on day one so no later estimate can
pretend rung 0 was satisfied.

## 2. CI has never run on GitHub Actions (build-session rule)

`.github/workflows/ci.yml` is complete, but this repository has **no remote** by the
scaffold session's rules (local commits only; no push, no deploy). BATCH-2-STANDARDS
verification rule 2 — "green on GitHub Actions itself" — is therefore **unmet, not
claimed**. The verifier used throughout was `pnpm test` run locally on Windows, plus a
dry run of every CI shell step. The publish step (James creates the remote and pushes)
must watch the first Actions run and fix whatever differs on Ubuntu before this entry
can be closed. Known Linux-only unknowns: the official `linux.x86_64` Godot binary's
runtime library needs on the runner, and the 219 MB template download inside the gated
export step.

## 3. gdharness v0.1 diverges from its spec in shape, on purpose

The spec describes a GDScript-plus-shell harness vendored at `tools/harness/` with a
GDScript session API (`await step()`, `press()`, `hold()`, `checkpoint()`, `expect()`).
What was built:

- **JSON scenarios, not GDScript sessions.** The spec's own open question leaned toward
  "JSON emitted by an agent, GDScript for hand-authored complex cases"; v0.1 ships the
  JSON half only. Agents generate scenarios without writing code, and a scenario cannot
  contain gameplay logic — which also keeps the protocol boundary (agents never write
  gameplay) mechanically clean.
- **A Node CLI at `tools/gdharness/run.mjs` wraps the GDScript runner.** Godot cannot
  bound its own wall clock from inside a hung `_ready()`; a parent process can (proven by
  `fixture/scenarios/hang.json`). Node is already on the machine and in CI; the CLI has
  no dependencies.
- **The runner is passed by absolute path**, not `res://`, so one copy serves the fixture
  project and the game project at the repo root. Godot 4.7 accepts this (measured).
- **Deferred:** `diff`, `baseline`, `--record`, screenshot capture, the `proof.avi` clip.
  The spec's graduation rule is "catches a real regression on real work"; nothing more
  is built until that happens.
- **Property assertions only** (`Node.get_indexed`). No method calls or signal
  assertions; every fixture case fitted without them.

## 4. Rate limiting lives in D1, not in the Workers Rate Limiting binding

The Brief asks for per-IP and per-client limits. Cloudflare's rate-limit binding would
need provisioning per environment and behaves differently under Miniflare; D1 fixed-window
counters run identically in tests, `wrangler dev` and production with nothing to set up.
Trade-offs, stated in `docs/LIMITATIONS.md`: a client can burst up to 2× a limit across a
window boundary, and concurrent requests race on one row. Acceptable for a leaderboard
whose entire write volume is "one POST per finished ten-minute run".

## 5. The run payload carries a `handle` the Brief did not list

The Brief names seed, score, duration, version and nonce. A board of anonymous rows is
useless to the strangers it exists for, so an optional **`handle`** (≤ 16 chars,
`[A-Za-z0-9 _.-]`, defaults to `anon`) was added. It is covered by the signature exactly
as sent, sanitised server-side for storage only, and is the only display field.
`client_id` is never exposed.

## 6. TypeScript 5.9.3, not the npm-latest 7.0.2

7.x is the native (Go) compiler rewrite. The backend pins 5.9.3, the newest established
line, for the same reason graticule did: no rough edges in a strict-mode build against
tooling that targets the 5.x compiler API. Revisit when Vitest/wrangler publish 7.x
support notes.

## 7. Playwright is a root devDependency and the smoke test was proven on a stand-in

No web export exists (no project, no templates), so `tools/ci/web-smoke.mjs` was verified
against `tools/ci/fixtures/fake-godot-shell/` — a page that mimics the two signals the
default Godot 4 HTML shell gives (a `<canvas>` and a `#status` overlay hidden once the
engine starts) with started / stuck / crashing variants. The tool is real; its first run
against a real export happens in CI once `export-web.sh` produces one. The fixture is
clearly marked NOT A GAME BUILD.

## 8. Brand kit not applied yet

BRAND-KIT.md requires a per-project glyph, favicon, OG image and `scripts/brand.mjs` in
every public repo. merkhet's public surface is the itch page and the Pages mirror, neither
of which exists until week 8 (`ship-pipeline`). The README carries the portfolio
attribution footer now; the glyph, capsule and OG image are week-8 deliverables and are
tracked in `docs/PROGRESS.md`.

## 9. Harness output is git-ignored; graduation evidence will be committed by hand

`runs/` and `*.log` are ignored so every session's harness run does not litter the
history. The one run record that matters — the first real regression gdharness catches —
gets copied into `docs/evidence/` explicitly, with the commit it caught, because that is
the artifact the tool's own spec requires before it counts as built.

## 10. Every non-game directory carries a `.gdignore`

Not in any spec: once `project.godot` lives at the repo root, the Godot editor scans the
whole tree, including `node_modules` (tens of thousands of files, some images it would
try to import). `tools/`, `backend/` and `docs/` carry a committed `.gdignore`;
`pnpm install`'s postinstall writes one into each `node_modules`; gdharness and
`export-web.sh` write one into `runs/*` and `build/`. Dot-prefixed dirs (`.github`,
`.wrangler`) are skipped by Godot already.
