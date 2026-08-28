# merkhet — Game Brief

Transcribed 2026-08-28 from the games-track research (`workshop/research/games-track.md` §5–§7,
`game-director`, PERSONAL world) for this repository. The brief is the contract; where a
later decision changes it, `docs/DEVIATIONS.md` records why. Dates are locked, scope is not.

## Name

**`merkhet`** — the ancient Egyptian timekeeping instrument: a plumb line sighted against a
fixed bar, used at night to read the hour off the same stars everyone else could see. Every
night the sky is identical for every observer; only the reading differs. That is the game.
Lowercase trade-instrument name per the house BRAND-KIT.

Rename note: the working title in the research was `gnomon` (the sundial rod). The
npm/GitHub/itch collision sweep **failed `gnomon`** and `merkhet` replaced it on
2026-08-28. Nothing in this repo has ever been named gnomon; the research file still
says it and is left as written (it is a dated record, not a live doc).

## 1. Rung

**Rung 1** — a finished game on itch.io, released to strangers. Rung 0 (3–5 jam entries,
the prerequisite that proves "can finish") is **not satisfied**: James has zero jam
entries. It is compressed into weeks 1–2 of this project with a tripwire, recorded as
`docs/DEVIATIONS.md` #1 on day one. Every ladder rung is unreached; nothing in the game
guild has shipped. Every estimate below is a first-timer's estimate and is treated as one.

## 2. Pitch and finish line

> *"Everyone gets the same ten minutes and the same monsters today — whose build survives
> longest?"*

A single-screen wave-survivor where every run is a seed, the seed rotates daily, and your
run lands on a global board beside strangers who played the identical world.

**Finish line — 2026-10-31.** Done means all of:

- itch.io page public;
- the browser build loads and plays;
- the Windows build runs on a machine that is not this one;
- a ten-minute run has real win and lose endings;
- daily seed and leaderboard live;
- settings, save and first-run onboarding exist;
- five non-James humans have played it and their findings are written down
  (`docs/playtests/`);
- CI green on GitHub Actions itself;
- every asset licence in `docs/LICENSES.md`.

**Date locked, scope not.** Assumed 6–8 h/week ≈ 60–75 hours total; if the hours are
wrong the scope changes, never the date.

## 3. Engine and stack

| Layer | Decision | Why |
|---|---|---|
| Engine | **Godot 4.7.2 stable**, standard build (`GodotEngine.GodotEngine` via winget) | text project (`.tscn`/`.tres`/`.gd` are diffable and agent-legible); complete CLI; self-contained install |
| Language | **GDScript**, statically typed everywhere | Godot 4 C# projects cannot export to the web; no .NET SDK here; hot reload; where AI assistance is strongest for a driver who is not yet fluent |
| Renderer | **Compatibility** (OpenGL/WebGL2) — chosen at project creation, never retrofitted | the only renderer that reaches a browser; Forward+/Mobile would cost a lighting pass later |
| Backend | Cloudflare Workers (Hono) + D1 — `backend/` | seed publication + leaderboard over plain HTTP; no sockets, no real-time state; effectively free at this scale |
| Delivery | itch.io (500 MB extracted / 200 MB per file / 1,000 files) + a Cloudflare Pages mirror | free; **house budget: web build under 40 MB** because load time is the first playtest failure |
| Desktop | Windows `.exe` from the same project | the "runs on a machine that is not this one" line |

*Rejected:* real-time netcode in game #1 (the documented way a first multiplayer game
dies); the daily-seed board delivers most of the social value over HTTP at near-zero risk
**and** produces the deterministic seeded sim that game #2's netcode will require.
Unity (C#-only inverts the web problem), Unreal (binary assets break agent verification),
Phaser/pure web (what James ruled out).

Fallback if 4.7.2 misbehaves on this GPU: 4.6.3, unpatched from here on.

## 4. Verification loop (decided before feature one)

| Check | Command | Status 2026-08-28 |
|---|---|---|
| Scripts parse | `pnpm run check` → `node --check`, JSON, `godot --headless --check-only --script`, `bash -n` | built, green |
| Harness | `pnpm run harness -- --project . --scenario scenarios/<name>.json --out runs/<name>` | **gdharness v0.1 built**, proven on its fixture (`tools/gdharness/README.md`) |
| Unit tests | GUT 9.7.1 headless: `bash tools/ci/gut.sh` | gated until `addons/gut/` is vendored after Session 0 |
| Backend | `pnpm run test:backend` (Vitest inside workerd, real local D1) | built, green |
| Web export | `bash tools/ci/export-web.sh` (imports, exports preset "Web", enforces < 40 MB) | gated until `project.godot` + `export_presets.cfg`; templates not installed here (see §8) |
| Visual proof | `bash tools/ci/web-smoke.sh` → Playwright loads the export, requires "engine started" + zero page errors, screenshots | tool built and self-tested on a stand-in shell; real run gated on an export |
| CI | `.github/workflows/ci.yml` on every push: all of the above | written; never executed on Actions (no remote yet — DEVIATIONS #2) |
| Post-deploy | HTTP + content assertions against the live itch embed and the Pages mirror | not written (week 8, `ship-pipeline`) |

Determinism rules the harness enforces: `--fixed-fps 60`; every RNG seeded with a logged
seed; input injected via `Input.parse_input_event()` on a fixed frame schedule; assertions
at named checkpoints; `result.json` emitted. Headless has no rendering context, so
screenshots come from the **exported web build via Playwright** — which also verifies the
artifact players actually receive.

**Session ritual.** Every James session *opens* by reading the previous `runs/<name>/result.json`
— green or red before touching anything — and *ends* with a commit and a harness run.

## 5. Scope contract

**In:** one character · three weapons · four enemy types · one arena · a ten-minute run
with a real ending · level-up choices · local 2P co-op (keyboard + gamepad, shared screen) ·
daily seed · global leaderboard · run-history save · full settings · first-run onboarding ·
pause / game-over / victory / credits.

**Cut:** meta-progression and unlocks · multiple arenas · story · composed music · mobile
touch · real-time online · achievements · Steam.

**The one thing that reopens the cut list:** five playtesters independently say the run is
fun but they have no reason to play it twice — the only finding that justifies
meta-progression, and only by trading a cut item back out.

**Week-5 tripwire:** if a ten-minute run is not playable end to end by **2026-10-02**, the
daily-seed layer drops to a local high-score table and the game ships 2026-10-31 anyway.

**Gates.** Wk2 (by 2026-09-11) mini-jam artifact playable by a stranger · Wk5 (2026-10-02)
ten-minute run end to end · Wk7 (2026-10-16) daily seed live · Wk9 (2026-10-31) release.

## 6. Tooling gap list

| Tool | Status | When |
|---|---|---|
| `gdharness` v0.1 (`run` + checkpoints + `result.json`) | **built** 2026-08-28, fixture-proven; graduates to "built" in the guild's sense only when it catches a real regression unit tests missed, run record committed | now |
| `gdharness` `diff` / `baseline` / `--record` / capture | deferred by design | after graduation |
| `balance-lab` | specified, not built | weeks 4–5, once 3 weapons × 4 enemies makes hand-tuning dishonest |
| `ship-pipeline` (itch half, butler) | specified, not built | week 8 |
| `asset-forge` | **deferred** — a handful of assets does not justify a pipeline | not for game #1 |
| `playbot` | **deferred** by its own spec until gdharness has run on real work | not for game #1 |
| `netroom` (Durable Object room + `WebSocketPeer` client + soak harness) | gap surfaced by this plan; spec not written | game #2 |

**James-only (constitutional stops):** itch.io account, publishing the page, Cloudflare
deploys, Oracle account, any public release, pushing this repo to a remote.

## 7. The protocol

James writes **every line of the core loop** — movement, damage, spawning, level-up, run
end. Agents own everything that is not gameplay: CI, harness, export presets, the Workers
backend, art pipeline, docs, itch page scaffolding. If an agent writes a gameplay system
because it was faster, that session failed regardless of the commit. Cadence: two
~90-minute sessions a week. `mentor`/`/learn` give a ten-minute concept brief at the start
of each new subsystem and a written lesson at the end of each week — never mid-build.
`game-designer` diagnoses a boring prototype; `playtest-engineer` reports PASS/FAIL/BLOCKED;
`game-director` issues SHIP/POLISH/RESCOPE/CUT at each gate.

"Production grade" for a first game (BATCH-2-STANDARDS plus what games add): real states
everywhere (menu, pause, game over, victory, settings, credits, onboarding, corrupt-save
recovery) · feel (input buffering, forgiveness windows, hit-stop, shake with an intensity
slider, audio on every verb) · onboarding to the core verb in 20 seconds, measured ·
settings (window mode, three volume buses, full rebinding, reduced-motion, no-flash) · save
with a tested round-trip **and a tested mid-write interruption** · accessibility as
engineering (keyboard- and gamepad-complete, ≥ 4.5:1 UI contrast, no colour-only
information) · 60 fps at 1080p with p95 frame time ≤ 16.7 ms as a committed results
artifact CI drift-checks · web build < 40 MB · licence ledger with AI disclosure · itch
page with capsule, 3+ screenshots, a GIF of the core verb, controls, honest known issues ·
≥ 5 stranger playtests under the silent-rule protocol · `DEVIATIONS.md`, `LIMITATIONS.md`,
`DRAFT-WRITEUP.md`.

## 8. Build record — James fills this at Session 0

The standing rule from the engine research: **record the Godot build hash and the AMD
Adrenalin driver version here, and re-run the harness after every driver update.** RDNA4
is new silicon and Godot-vs-AMD regressions recur (godot#109378: broken 25.8.1/25.9.1,
fixed 25.9.2, regressed 25.11.1, re-fixed 25.12.1).

| Field | Value | Source |
|---|---|---|
| Godot version string | `4.7.2.stable.official.ed1daf0bf` | `godot --version`, measured 2026-08-28 |
| Godot build hash | `ed1daf0bf001b61586d9930840f2f1394092c079` | `Engine.get_version_info().hash` via gdharness, 2026-08-28 |
| Godot binary | `%LOCALAPPDATA%\Microsoft\WinGet\Packages\GodotEngine.GodotEngine_Microsoft.Winget.Source_8wekyb3d8bbwe\Godot_v4.7.2-stable_win64_console.exe` (shim `godot` on PATH) | this machine |
| Renderer chosen at project creation | Compatibility | James, Session 0 — confirm from Project Settings › Rendering › Renderer |
| GPU | ______________________ | James, Session 0 (`Get-CimInstance Win32_VideoController \| Select-Object Name, DriverVersion, DriverDate`) |
| AMD Adrenalin version | ______________________ | James, Session 0 (AMD Software › Settings › System, or the PowerShell line above) |
| Driver date | ______________________ | James, Session 0 |
| Export templates installed | **No** (`%APPDATA%\Godot\export_templates\` is empty as of 2026-08-28) | see below |

**Driver update log** (append a row every time Adrenalin changes, then run `pnpm run harness:fixture` and the game scenarios):

| Date | Adrenalin | Harness result | Notes |
|---|---|---|---|
| | | | |

**Export templates** (needed only for exports, not for Session 0). One-time, ~219 MB:
Godot editor › *Editor › Manage Export Templates › Download and Install*, or download
`https://github.com/godotengine/godot/releases/download/4.7.2-stable/Godot_v4.7.2-stable_export_templates.tpz`
and unzip its `templates/` folder into `%APPDATA%\Godot\export_templates\4.7.2.stable\`.
`tools/ci/export-web.sh` prints exactly this when templates are missing on a dev machine;
on CI (`CI=true`) it downloads them itself.

## Alternates considered

`tocsin` — 4-player asymmetric hide-and-seek in one house; best feel payoff, but demands
level design and AI a first Godot project should not carry. `vernier` — daily seeded
turn-based puzzle-roguelite; cheapest to build and free to host at any scale, least
aligned with "trending multiplayer". Genre note: "survivors-like is trending" is
low-confidence; the structural case (one screen, no level design, content-as-data,
deterministic by construction, short honest path to co-op) stands on its own.
