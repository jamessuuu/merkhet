# merkhet

*Everyone gets the same ten minutes and the same monsters today — whose build survives
longest?*

A single-screen wave-survivor where every run is a seed, the seed rotates daily at 00:00
UTC, and your run lands on a global leaderboard beside strangers who played the exact same
world — local 2-player co-op, one arena, ten minutes, real endings. Godot 4.7.2, GDScript,
browser and Windows delivery. Named for the ancient Egyptian night-time sighting instrument:
the sky is the same for every observer, only the reading differs.

## Status, 2026-08-28 — scaffold. Nothing is playable yet.

There is no `project.godot`, no scene, no sprite. What exists is the tooling that will
verify the game once it does: a headless test harness, a Cloudflare Workers backend for the
daily seed and leaderboard, CI, and the docs that hold the plan accountable. Read
`docs/LIMITATIONS.md` before trusting any other claim on this page. This is devlog entry
#0 — `docs/DRAFT-WRITEUP.md` is the fuller version, and `docs/PROGRESS.md` is the living
state.

## Why this exists, and the one rule that makes it real

This is James Lorenz Santos learning game development by building a real game himself.
**Agents never write a line of gameplay** — movement, damage, spawning, level-up, run end
are entirely his, typed by him, session by session (`docs/SESSION-0.md` is session one).
Agents own everything around the game: this harness, the backend, CI, export presets, docs.
The full protocol is in `CLAUDE.md`; the plan it enforces is `docs/GAME.md`.

## Finish line

**2026-10-31.** Date locked, scope not. Done means: itch.io page public, browser build
loads and plays, a Windows build runs on a machine that isn't this one, a ten-minute run has
real win and lose endings, the daily seed and leaderboard are live, five strangers have
playtested it with findings written down, and CI is green on GitHub Actions itself. Full
contract in `docs/GAME.md`.

## Repository layout

```
docs/               the contract (GAME.md), the plan (SESSION-0.md), the honesty layer
                     (DEVIATIONS.md, LIMITATIONS.md, PROGRESS.md, LICENSES.md)
tools/gdharness/     headless scenario test harness — proven on its own fixture,
                     not on the game (there is no game yet)
tools/ci/            script checks, the Godot installer, gated CI steps
backend/             Cloudflare Worker (Hono + D1): daily seed + leaderboard API
.github/workflows/   CI — never yet run on GitHub Actions (no remote; see DEVIATIONS #2)
```

`project.godot` will live at the repo root once James creates it at Session 0
(`docs/SESSION-0.md`). Until then, three CI steps print a `SKIPPED:` line naming exactly
what's missing and exit 0 — they never fake a pass; see `docs/DEVIATIONS.md`.

## Quick start

```
pnpm install
pnpm test                       # script checks + harness self-test + smoke tool + backend — all green
pnpm run harness:fixture        # gdharness against its own fixture — must PASS
pnpm run harness:fixture:fail   # the fixture's must-fail scenario — must FAIL
```

Needs Node 22+, pnpm, and Godot 4.7.2 (`godot` on `PATH` or `GODOT=<exe>`) for the harness
and script-check steps; everything else runs with Node alone. Godot export templates are a
separate one-time install, needed only once a project exists to export — see `docs/GAME.md`
§8.

## Docs

| File | What it is |
|---|---|
| `docs/GAME.md` | the Game Brief — the contract |
| `docs/SESSION-0.md` | the 90-minute script for James's first session |
| `docs/DEVIATIONS.md` | every place the repo departs from a spec, and why |
| `docs/LIMITATIONS.md` | what is not known, not measured, not built |
| `docs/PROGRESS.md` | current state and next steps, updated every session |
| `docs/LICENSES.md` | every asset and dependency, with AI-generated disclosure per row |
| `docs/SCAFFOLD-REPORT.md` | this scaffold session's verification evidence |
| `docs/DRAFT-WRITEUP.md` | devlog #0, staged for James to post |
| `tools/gdharness/README.md` | the harness contract |
| `backend/README.md` | the API and the deploy runbook |
| `CLAUDE.md` | the full agent protocol for this repo |

## License

Code is MIT (`LICENSE`). Game assets and brand assets are ledgered separately in
`docs/LICENSES.md`; anything marked "all rights reserved" there is carved out of the MIT
grant.

---

Part of the [Agent James](https://agentjames.vercel.app) portfolio — built with an agent
ecosystem that owns the tooling and never the game. Full brand assets (glyph, favicon, OG
image) are a week-8 deliverable, once the game has something to show; see
`docs/DEVIATIONS.md` #8.

---

<!-- attribution-kit v1 -->
<p>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/brand/agentjames-mark-inv.svg">
    <img src="docs/brand/agentjames-mark.svg" alt="Agent James" width="24" height="24">
  </picture>
  Built by <a href="https://agentjames.vercel.app">James Lorenz Santos</a> · <a href="https://www.linkedin.com/in/james-lorenz-santos-720776251/">LinkedIn</a>
</p>
