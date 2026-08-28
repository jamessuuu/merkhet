# Licence and asset ledger

Every asset, dependency and generated artefact merkhet ships or builds with, its licence,
where the licence text lives, and whether AI produced it. The **AI-generated** column is
the disclosure itch.io and Steam ask for; it is answered per row, never in aggregate. A
row's *Evidence* is a file path or command, not a badge. Update this file in the same
commit that adds the thing.

## Status legend

`shipped` — in a build players receive · `tooling` — repo-only, never in a build ·
`pending` — planned, not yet in the repo · `placeholder` — in the repo, must be replaced
before release.

## Ledger

| # | Item | Path | Origin | Licence | Evidence | AI-generated? | Status | Notes |
|---|---|---|---|---|---|---|---|---|
| 1 | merkhet source (tooling, backend, docs) | repo root | this project | MIT | `LICENSE` | **Yes** — tooling, backend, CI and docs were written by Claude (agent) under James's direction, 2026-08-28 | tooling | Code, not game content. Game code (core loop) will be James's; its rows get added as it lands with AI = No. |
| 2 | Godot Engine 4.7.2 stable | installed via winget; not vendored | godotengine.org | MIT (engine) + third-party notices | `godot --help` › licence via Help › About › Third-party Licenses; official text at https://godotengine.org/license/ | No | pending (ships with every export) | Godot's MIT terms require the licence text in the game's credits/about screen: "This game uses Godot Engine, available under the following license: …" plus the bundled third-party notices. Add to the credits scene and the itch page before release. |
| 3 | Godot export templates 4.7.2 | not installed | godotengine.org release asset | as #2 | `Godot_v4.7.2-stable_export_templates.tpz` (219 MB, GitHub release `4.7.2-stable`) | No | pending | Install step in `docs/GAME.md` §8. |
| 4 | GUT (Godot Unit Test) 9.7.1 | `addons/gut/` (to vendor after Session 0) | github.com/bitwes/Gut, release v9.7.1 (2026-07-10), 2,704 stars, pushed 2026-08-18 | MIT per the file `addons/gut/LICENSE.md` | **`addons/gut/LICENSE.md`** — cite this path. GitHub's licence field for the repo is `null` (verified via the API 2026-08-28), so no badge exists to cite. | No | pending / tooling | Never in a player build (export presets exclude `addons/gut`). Closes the guild's "GUT licence unresolved" note. |
| 5 | `icon.svg` — Godot's default project icon | repo root, created by the New Project dialog at Session 0 | Godot Engine logo © Andrea Calabró | CC BY 4.0 | https://godotengine.org/press (logo licence) | No | placeholder | The Session 0 sprite. **Must not ship** as game art; replace and delete this row's placeholder status. |
| 6 | gdharness fixture (`mover.gd`, `hang.gd`, `*.tscn`, `project.godot`) | `tools/gdharness/fixture/` | this project | MIT | `LICENSE` | Yes (agent) | tooling | Not the game; never exported. |
| 7 | hono 4.13.5 | `backend/` dependency | github.com/honojs/hono | MIT | `node_modules/hono/LICENSE` | No | tooling (server-side) | Runs on Cloudflare, never in a build. |
| 8 | zod 4.4.3 | `backend/` dependency | github.com/colinhacks/zod | MIT | `node_modules/zod/LICENSE` | No | tooling (server-side) | |
| 9 | wrangler 4.127.0 (+ 4.124.0 via the test pool), workerd, miniflare | dev dependencies | Cloudflare | MIT OR Apache-2.0 (wrangler, workers-types) · Apache-2.0 (workerd) · MIT (miniflare, vitest-pool-workers) | `package.json` `license` fields of each installed package (`pnpm licenses list` reproduces the table) | No | tooling | Dev/test only. |
| 10 | vitest 4.1.11 | dev dependency | vitest-dev | MIT | `node_modules/vitest/LICENSE.md` | No | tooling | |
| 11 | Playwright 1.62.1 | root dev dependency | Microsoft | Apache-2.0 | `node_modules/playwright/LICENSE` | No | tooling | Smoke tests only. |
| 12 | TypeScript 5.9.3 | dev dependency | Microsoft | Apache-2.0 | `node_modules/typescript/LICENSE.txt` | No | tooling | |
| 13 | @types/node 22.18.10 | `backend/` dev dependency | DefinitelyTyped | MIT | `node_modules/@types/node/LICENSE` | No | tooling | Added this session to fix `pnpm --filter merkhet-backend typecheck` (vitest.config.ts uses `node:url`); pinned to the Node 22 major to match `engines.node` in the root `package.json`. |
| 14 | Game art (character, enemies, arena) | — | — | — | — | to be declared per asset | pending | None exists. Every asset row must state whether it was AI-generated; the itch page repeats the answer. |
| 15 | Audio (SFX, music) | — | — | — | — | to be declared per asset | pending | Composed music is cut from scope; SFX rows come with the assets. |
| 16 | Fonts | — | — | — | — | — | pending | Godot's default theme font (Noto Sans, OFL) ships unless replaced; add the row when the UI theme is chosen. |
| 17 | Brand assets (glyph, favicon, OG, capsule) | `public/brand/` (week 8) | James Lorenz Santos | **All rights reserved** — not covered by the MIT grant | `LICENSE` carve-out | to be declared | pending | Per BRAND-KIT.md: brand assets are carved out of the code licence. |

## How to reproduce the dependency rows

```
pnpm licenses list            # every installed package with its declared licence
```

Rows 7–12 were checked on 2026-08-28 by reading each installed package's `package.json`
`license` field and listing its LICENSE file; the wrangler-family packages declare a
licence in `package.json` but ship no LICENSE file in the npm tarball.
