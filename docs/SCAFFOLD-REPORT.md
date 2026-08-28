# Scaffold report — verification evidence, 2026-08-28

What this is: the exact commands run and their real output, resuming the agent-owned
scaffold from the salvaged commit `6d80273` ("wip: scaffold in progress ... UNVERIFIED",
left by a provider session limit that killed the previous builder). Nothing below is
asserted without a command behind it. Machine: Windows 11, Node `v24.15.0`, pnpm `9.15.4`,
Godot `4.7.2.stable.official.ed1daf0bf`.

## Starting state

`git show --stat 6d80273` listed 64 files (docs, `backend/`, `tools/gdharness/`,
`tools/ci/`, `.github/workflows/ci.yml`) with the commit message itself flagged
UNVERIFIED. Per the handoff, the suite was run cold rather than trusted.

## Bugs found and fixed

Full detail and reasoning in `docs/PROGRESS.md`'s 2026-08-28 session-log entry; summary:

1. **`backend/test/api.test.ts`** — the bounds test reused one `client_id` across 5
   submissions against the test config's 3/min per-client rate limit (`vitest.config.ts`).
   Rate limiting runs before the bounds check in `app.ts`, so the 4th call returned
   `rate_limited` instead of the `version_unsupported` it meant to assert. Fixed: each
   submission in that test now gets its own `client_id` (commit `2138bb5`).
2. **`pnpm --filter merkhet-backend typecheck`** — a CI step, not part of `pnpm test` —
   failed cold: `Cannot find module 'node:url'` / `Property 'url' does not exist on type
   'ImportMeta'` in `vitest.config.ts`. `@types/node` was not a dependency and
   `tsconfig.json`'s explicit `types` allowlist had no `"node"` entry. Fixed: added
   `@types/node@22.18.10` (pinned to the Node 22 major, matching `engines.node`) and
   `"node"` to the `types` array; ledgered in `docs/LICENSES.md` row 13 (commit `2138bb5`).

Neither bug touched gameplay — there is none. Both were in tooling agents own.

## `pnpm test` — full suite, clean tree, final run

```
> pnpm run check && pnpm run test:harness && pnpm run test:smoke-tool && pnpm run test:backend

check-scripts: 67 files under C:\Users\admin\merkhet
check-scripts: 22 ok, 0 failed, 0 skipped (GDScript via ../AppData/Roaming/npm/godot.cmd)

node --test tools/gdharness/test/harness.test.mjs
  10 passing (normalizeScenario sugar-expansion and rejection, engine-diagnostic
  extraction, CLI usage errors, a real PASS run, determinism across two same-seed runs,
  a different seed changing the draw, a real FAIL run with per-checkpoint actual/expected,
  BLOCKED on a missing scene, BLOCKED-by-timeout on a hung engine)
ℹ tests 10  ℹ pass 10  ℹ fail 0  ℹ cancelled 0  ℹ skipped 0  ℹ todo 0

node --test tools/ci/test/web-smoke.test.mjs
  4 passing (a shell that hides its overlay counts as started; a stuck overlay times out;
  an uncaught page error fails even if the overlay would have hidden; a directory with no
  index.html fails, not passes)
ℹ tests 4  ℹ pass 4  ℹ fail 0  ℹ cancelled 0  ℹ skipped 0  ℹ todo 0

pnpm --filter merkhet-backend test  (Vitest inside workerd, real local D1, migrated fresh)
 Test Files  5 passed (5)
      Tests  35 passed (35)
   Duration  3.82s
```

**Exit code 0.** 22 + 10 + 4 + 35 = **71 checks/tests, 0 failures, 0 skips** across the
whole non-Godot-project suite.

## Backend typecheck (a CI step, run separately from `pnpm test`)

```
> pnpm --filter merkhet-backend typecheck
> tsc --noEmit
```

No output, exit 0 — clean under `strict`, `noUncheckedIndexedAccess`,
`noImplicitOverride`, `noFallthroughCasesInSwitch`, `isolatedModules`,
`verbatimModuleSyntax`.

## gdharness proven live against its fixture (not the game — there is no game)

Both scenarios re-run fresh after `rm -rf runs`, immediately before this report:

```
$ pnpm run harness:fixture
gdharness 0.1.0 · fixture-move-and-jump · seed=42 fps=60 frames=90/90 · 4.7.2.stable.official.ed1daf0bf
  PASS  f1     mounted                  position:x == 0, physics_ticks == 1, lucky == 617
  PASS  f31    held_right_30_frames     position:x approx 60, position:y == 0
  PASS  f45    released_stays_put_and_jumped_once position:x approx 60, jumps == 1
  PASS  f71    raw_key_moves_too        position:x approx 80
  PASS  f90    run_end                  physics_ticks == 90, process_frames == 90, position:x between [79.999,80.001]
verdict: PASS (wall 259 ms)
-> C:\Users\admin\merkhet\runs\fixture\result.json
EXIT=0

$ pnpm run harness:fixture:fail
gdharness 0.1.0 · fixture-must-fail · seed=42 fps=60 frames=60/60 · 4.7.2.stable.official.ed1daf0bf
  PASS  f1     this_one_passes          physics_ticks == 1
  FAIL  f31    impossible_distance      position:x > 1000 (actual 60)
  FAIL  f60    jumps_never_happened     jumps == 5 (actual 0)
verdict: FAIL — checkpoint(s) failed: impossible_distance, jumps_never_happened (wall 257 ms)
-> C:\Users\admin\merkhet\runs\fixture-fail\result.json
EXIT=1
```

Both `runner-result.json`/`result.json` files record `engine.hash =
ed1daf0bf001b61586d9930840f2f1394092c079`, `engine.rendering_method =
gl_compatibility`, `godot.version_string = 4.7.2.stable.official.ed1daf0bf` — the same
build `docs/GAME.md` §8 already records. The PASS run's `timing`:
`frame_time_p50_ms: 0.002`, `frame_time_p95_ms: 0.021`, `frame_time_max_ms: 1.659`,
`wall_ms: 3.941` for 90 headless frames — scripting cost only, not a GPU measurement
(`docs/LIMITATIONS.md`). The FAIL run's checkpoints carry the exact `actual`/`expected`
pair per failed check (`position:x > 1000 (actual 60)`, `jumps == 5 (actual 0)`), which is
the thing that makes a FAIL actionable instead of a bare red X. `tools/ci/harness-fixture.sh`
(the exact script CI runs) was also run directly and produced the same two verdicts with
the same exit codes.

## Gated CI steps — SKIPPED correctly, honestly, exit 0

No `project.godot` exists yet (Session 0 is next), so these three CI steps must gate. Ran
each directly on this machine:

```
$ bash tools/ci/gut.sh
SKIPPED: no project.godot yet — Session 0 pending (James creates the Godot project at the repo root; see docs/SESSION-0.md)
EXIT=0

$ bash tools/ci/export-web.sh
SKIPPED: no project.godot yet — Session 0 pending (James creates the Godot project at the repo root; see docs/SESSION-0.md)
EXIT=0

$ bash tools/ci/web-smoke.sh
SKIPPED: no project.godot yet — Session 0 pending (James creates the Godot project at the repo root; see docs/SESSION-0.md)
EXIT=0
```

None fake a pass silently — each names the exact missing prerequisite and exits 0, which
is the contract `CLAUDE.md`'s failure-contracts section commits to.

## Export templates and driver state (facts recorded here, not decided here)

`%APPDATA%\Godot\export_templates\` is empty — confirmed by listing it (`.` and `..` only)
immediately before this report. Exports are impossible on this machine until the one-time
install `docs/GAME.md` §8 documents; CI downloads its own templates on `CI=true`
(`tools/ci/export-web.sh`) and was not exercised here (no `export_presets.cfg` yet, so the
gate above fires first). `docs/GAME.md` §8's Godot version/hash/binary rows are already
filled from this machine; the GPU/Adrenalin/driver-date rows are explicitly James's to fill
at Session 0 and were left untouched by this session (this machine reports an AMD Radeon RX
9060 XT, driver `32.0.22042.14002`, dated 2026-04-30, via `Get-CimInstance
Win32_VideoController` — recorded here as a fact for James's convenience, not written into
`GAME.md`, which the doc reserves for him to enter himself).

## What this report does not and cannot claim

- **CI has never run on GitHub Actions.** This repo has no remote (the task's hard rule:
  local commits only, no push, no deploy). `docs/DEVIATIONS.md` #2 owns this until James
  creates the remote and pushes; "green locally" is not "green on Actions" until that
  happens for real.
- **GUT, the real web export, and the real Playwright smoke run have not executed anywhere
  against an actual game** — all three are correctly gated on files that don't exist yet.
  Their tooling (`tools/ci/gut.sh`, `export-web.sh`, `web-smoke.sh`) is proven only to gate
  correctly and to be syntactically valid (`bash -n`, part of `check-scripts`); their real
  exit codes are unknown until Session 0 and later sessions produce their prerequisites.
- **No 60 fps / p95 frame-time measurement exists.** Headless Godot doesn't touch a GPU;
  that number needs a windowed run against real gameplay, which doesn't exist
  (`docs/LIMITATIONS.md`).
- **The backend has never been deployed.** All 35 backend tests run inside a local workerd
  sandbox against a migrated local D1; `wrangler.toml` still holds placeholder values.

## Final state

- Branch `wip/m0`, HEAD after this report's commit; the salvage (`6d80273`) plus two
  verification commits (`2138bb5` bug fixes, `a5896d7` missing docs) plus this report.
- 67 tracked files (up from 64 at the salvage: +3 for `README.md`, `docs/PROGRESS.md`,
  `docs/DRAFT-WRITEUP.md`; `docs/SCAFFOLD-REPORT.md` — this file — makes 68 once committed).
- `CLAUDE.md` is 73 lines (under the 100-line house limit) and states the no-gameplay rule
  explicitly.
- No remote configured; nothing pushed, deployed, or published. Per the task's rule, this
  branch is promoted to `main` (this repository has never had one) once this report's
  commit lands — recorded in `docs/PROGRESS.md` and confirmed by `git branch` at that point.
