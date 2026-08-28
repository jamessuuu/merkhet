# Limitations

What this repository cannot do, does not know, and has not measured — as of the scaffold,
2026-08-28. Read this before trusting any claim in the README.

## The big one

**Nothing is playable.** There is no `project.godot`, no scene, no sprite, no gameplay.
Every statement about the game is a plan; the only running code is tooling (a harness and
its fixture), a backend that has never been deployed, and CI that has never run remotely.
By design — the protocol says James writes the first line of gameplay at Session 0
(`docs/SESSION-0.md`) — but it means the honest status of merkhet is "scaffold".

## gdharness v0.1

- **Headless means no pixels.** Nothing visual is captured; a scene can render garbage
  and still PASS if its properties are right. Visual proof is the web-smoke step, which
  only asserts "engine started, no page errors, here is a screenshot" — it does not judge
  what the screenshot shows.
- **Frame timings are scripting cost, not performance.** Headless Godot does not sleep
  between frames or touch a GPU (90 fixture frames run in ~4 ms). The 60 fps / p95 ≤
  16.7 ms budget in the Brief needs a windowed run on the real GPU; that measurement does
  not exist yet.
- **Engine errors are detected by grepping the log** for `SCRIPT ERROR:` / `ERROR:`.
  Godot exposes no error signal. A format change would silently stop detection; the
  self-test would catch it only if a fixture scenario produced an engine error, which
  none currently does on purpose.
- **Property assertions only**; no method calls, signals, or scene-tree shape checks.
- **Measured on Windows 11 + Godot 4.7.2 only.** CI re-measures on Ubuntu; macOS is
  untested. The frame-ordering model is engine-defined and could change in a future
  Godot; the fixture's exact-value checkpoints are the alarm.
- **Unproven on real work.** By its own spec it is not "built" until it catches a
  regression unit tests missed. It has caught nothing yet because nothing exists to break.

## Backend (never deployed; tests run in a local workerd)

- **The signing key ships inside the game.** A web build is readable; anyone who wants the
  key can have it. The signature proves a summary was produced by *a copy of the client*
  and was not altered in transit, and it pins the version string. It does **not** prove a
  run happened.
- **The score ceiling is a guess.** `MAX_SCORE_PER_SECOND = 50` was chosen before any
  scoring rule exists. It must be retuned from real run distributions once James's
  scoring lands, or it will either reject honest runs or admit fakes. Same for
  `OUTLIER_FRACTION = 0.8` and the 630 s maximum run.
- **A well-formed fake inside the ceiling is undetectable.** Real anti-cheat for a seeded
  deterministic game is a replayable input log re-simulated server-side (or by
  gdharness); that is future work and the reason the sim must stay deterministic.
- **Flagged runs are hidden, not reviewed.** There is no admin surface, no appeal, no
  unflag. `flag_reason` is stored so one can be built.
- **Rate limits are fixed windows in D1**: up to 2× burst at a window boundary; concurrent
  requests race on one counter (the `RETURNING count` read is per-statement, not a
  transaction across statements). Counters are keyed by a salted hash of
  `CF-Connecting-IP`; a request without that header (only possible outside Cloudflare)
  hashes `0.0.0.0` and shares one bucket.
- **Time is the Worker's clock.** Seed rotation and the run-predates-seed bound depend on
  it; skew between the client and the edge is not modelled beyond the one-day grace window.
- **Idempotency is exact-match**: the same nonce with a byte-different summary is a 409,
  not a merge.
- **No accounts, no moderation tools.** Handles are sanitised to a safe character set,
  which prevents markup and control characters but not offensive words. Anyone can be
  `anon`.
- **CORS defaults to `*`**; set `ALLOWED_ORIGINS` before the itch embed goes live.
- **Cold-start latency, D1 read/write cost at real volume, and free-tier headroom are not
  measured.** The research's "effectively free" is arithmetic on published limits.
- **Compatibility date 2026-08-01**: tests run on the workerd bundled with the pool's
  wrangler (1.20260815), not the newer one pinned for deploys (1.20260826). Both accept
  that date; the two are recorded in `docs/SCAFFOLD-REPORT.md`.

## CI

- **Never executed on GitHub Actions** (no remote). Green locally on Windows is not green
  on Actions (the swage lesson); `docs/DEVIATIONS.md` #2 owns this until James pushes.
- The Godot Linux binary, the template download, the GUT invocation and the export step
  have **not run anywhere yet** — they are gated behind files that do not exist. Their
  first real execution will find the first real bug.
- The Playwright smoke has run only against the fake shell fixture.

## Docs and plan

- The 2026-10-31 finish line is derived from an **assumed 6–8 h/week**; the number is
  unconfirmed by James.
- "Survivors-like is trending" is low-confidence market colour; the structural case is
  what the plan stands on.
- Export templates are not installed on the dev machine; exports are impossible here until
  the one-time install in `docs/GAME.md` §8.
