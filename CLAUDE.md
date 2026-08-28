# merkhet — agent instructions

Seeded single-screen wave-survivor with a daily-seed global leaderboard. Godot 4.7.2,
GDScript, **Compatibility renderer**, Cloudflare Workers + D1 backend, itch.io + Pages
delivery. Finish line **2026-10-31** (date locked, scope not). PERSONAL world
(`C:\Users\admin`, identity `jamessuuu` / `jameslorenzsantos@gmail.com`).
The contract is `docs/GAME.md`; state is `docs/PROGRESS.md`; read both before acting.

## The hard rule

**Agents never write gameplay.** James writes every line of the core loop — movement,
damage, spawning, level-up, run end — and every scene/script under the game itself.
Agents own everything that is not gameplay: CI, `tools/gdharness`, export presets, the
Workers backend, art pipeline, docs, itch scaffolding, harness scenarios, GUT plumbing.
If an agent writes a gameplay system because it was faster, **the session failed
regardless of the commit**. When in doubt: explain, do not type. Agents may read game
code to write scenarios, explain errors, or review — never to change it.

## Layout

- `project.godot` at the **repo root** (created by James at Session 0, `docs/SESSION-0.md`).
  Until it exists, three CI steps print `SKIPPED: no project.godot yet — Session 0 pending`.
- `tools/gdharness/` — headless scenario harness v0.1 (`README.md` has the contract);
  `tools/gdharness/fixture/` is an agent-owned Godot project, **not the game**.
- `tools/ci/` — script checks, Godot installer, gated GUT/export/smoke steps.
- `backend/` — Hono + D1 Worker: `GET /seed/today`, `POST /runs`, `GET /board/:seed`.
- `scenarios/` (after Session 0) — harness scenarios for the game; `runs/` is git-ignored output.
- Every non-game directory carries a `.gdignore` so the Godot editor never scans it
  (`tools/`, `backend/`, `docs/` committed; `node_modules` via postinstall; `runs/`, `build/` generated).

## Commands

```
pnpm install                 # also writes node_modules/.gdignore
pnpm test                    # check + harness self-test + smoke tool + backend (all must be green before a commit)
pnpm run check               # node --check, JSON, godot --check-only on every .gd, bash -n
pnpm run harness -- --project . --scenario scenarios/<name>.json --out runs/<name>
pnpm run test:backend        # Vitest inside workerd against a migrated local D1
bash tools/ci/{gut,export-web,web-smoke}.sh   # the gated steps; SKIPPED lines are honest, not green
```

Godot: `godot` shim on PATH (4.7.2.stable.official.ed1daf0bf) or `GODOT=<exe>`.
Export templates are not installed; `docs/GAME.md` §8 has the one-time step. pnpm only.

## Conventions

- Typed GDScript everywhere; `@export` every tunable; `.tres` for data; signals up, calls
  down; `class_name` for cross-scene references; tabs for indentation.
- Harness scenarios are JSON, deterministic (explicit seed, `--fixed-fps 60`), and assert at
  named checkpoints. A scenario that cannot fail is not a scenario.
- Every James session opens by reading the previous `runs/<name>/result.json` and ends with
  a commit plus a harness run.
- Commit per milestone with a message that says what changed and what was verified.
- Docs are load-bearing: `DEVIATIONS.md` for every departure from the Brief,
  `LIMITATIONS.md` for what is not known or measured, `LICENSES.md` for every asset (AI
  disclosure per row), `PROGRESS.md` updated in the same session as the work.

## Stops (James-only)

Creating the remote and pushing · itch.io account and page · `wrangler deploy` and any
Cloudflare/D1 provisioning · Oracle account · any public release or post · rotating
secrets. Agents prepare, verify, and draft; they never submit.

## Failure contracts

- gdharness: `PASS` / `FAIL` / `BLOCKED` with exit 0/1/2; BLOCKED means nothing trustworthy
  was measured (timeout, missing scene, no binary) and is never reported as a pass.
- Gated CI steps exit 0 **only** while printing a `SKIPPED:` line naming the missing file;
  once the file exists their real exit code is the verdict.
- Backend: the server never trusts a score it cannot bound; rejections are 4xx with a
  named `error` code; the bounds are scaffold guesses until scoring exists.
- ≤ 2 distinct attempts on a repeating failure, then stop and report with evidence.
- Repo truth wins over any doc; update the doc in the same session you learn it is wrong.
