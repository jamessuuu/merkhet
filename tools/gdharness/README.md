# gdharness v0.1

Run a Godot 4 scene headless with scripted input on a fixed frame schedule,
assert at named checkpoints, and get a machine-readable verdict. Built to make
"run the game and see if it works" a single reproducible command that an agent
can run without a human watching, against **James's game** once it exists and
against its own **fixture** today.

```
node tools/gdharness/run.mjs --project <dir> --scenario <file> --out <dir>
      [--godot <exe>] [--timeout-ms 120000] [--fixed-fps 60] [--seed <n>] [--json] [--quiet]
```

Exit codes: `0` PASS · `1` FAIL · `2` BLOCKED (no trustworthy run could be
produced) · `3` usage error. Node built-ins only; nothing to install.

It is deliberately v0.1: `run` + checkpoints + `result.json`. `diff`,
`baseline`, `--record` and screenshot capture are specified in
`guilds/game-guild/tools/gdharness.md` and deferred until this version has
caught a real regression on real work (the tool spec's own graduation rule).

## How it runs

```
run.mjs ──validates + expands──▶ <out>/resolved-scenario.json
       ──spawns────────────────▶ godot --path <project> --headless --fixed-fps N --quit-after N+61
                                       --script tools/gdharness/runner/harness_runner.gd
                                       -- --scenario=<abs> --result=<abs> --seed=<n>
       ◀─reads─────────────────  <out>/runner-result.json  (+ captured stdout/stderr → <out>/godot.log)
       ──writes────────────────▶ <out>/result.json
```

`harness_runner.gd` extends `SceneTree` and becomes the engine's main loop, so
the project's main scene is **not** auto-started; the runner instances the
scenario's `scene` itself. Autoloads still load. The script is passed by
absolute filesystem path, which Godot 4.7 accepts — so one copy of the runner
serves any project, including the one that will live at this repo's root.

### Frame model (measured on 4.7.2, headless, `--fixed-fps 60`)

| Engine iteration | What happens |
|---|---|
| 0 | scene instanced and added under `root`; `current_scene` set |
| frame `F` (1…`max_frames`) | physics for `F` has already run → inputs scheduled for `F` are injected (`Input.parse_input_event` + `flush_buffered_events`) → checkpoints scheduled for `F` are read → run ends when `F == max_frames` |

Consequences, verified by `fixture/scenarios/move-and-jump.json`:

- An input injected at frame `F` is visible to node `_process` **in frame F**
  and to `_physics_process` **from frame F+1**. `hold move_right` from frame 1
  for 30 frames moves the fixture's 120 px/s node exactly 60 px by frame 31.
- `is_action_just_pressed` fires once per `tap`.
- Raw `key` events are built as `InputEventKey` with both `keycode` and
  `physical_keycode` set, so they resolve through the project's InputMap.
- Headless runs do not sleep between frames: 90 frames take ~4 ms of engine
  time. `frame_time_*` numbers in headless mode measure scripting cost only —
  they are **not** a rendering performance measurement (that needs a windowed
  run; see LIMITATIONS).

### Determinism

- The global RNG is seeded with the scenario's `seed` before the scene
  exists (`seed(n)`). `Engine.get_meta("gdharness_seed")` and the user argument
  `--seed=<n>` carry the same value for games that keep their own
  `RandomNumberGenerator` objects.
- Seed 42 makes the fixture's first `randi() % 1000` draw **617**, on Windows
  and (CI re-measures) on Linux. Two runs of the same scenario must produce
  identical checkpoint state; the self-test asserts it.
- No wall-clock reads drive logic. `Time.get_ticks_usec()` is read only to
  report timings.

## Scenario file

```jsonc
{
  "name": "fixture-move-and-jump",
  "description": "free text",
  "scene": "res://main.tscn",          // required, res:// path inside --project
  "seed": 42,                          // required, non-negative integer
  "fixed_fps": 60,                     // default 60; 1..240
  "max_frames": 90,                    // required; the run always ends here
  "stop_on_fail": false,               // default false: keep going so every checkpoint reports
  "fail_on_engine_errors": true,       // default true: any SCRIPT ERROR / ERROR in the log fails a PASS
  "inputs": [
    { "frame": 1,  "hold": "move_right", "frames": 30 },   // press at 1, release at 31
    { "frame": 40, "tap": "jump" },                          // press at 40, release at 41
    { "frame": 60, "hold_key": "Right", "frames": 10 },     // raw key by Godot key name
    { "frame": 5,  "press": "dash", "strength": 0.5 },       // action press with analog strength
    { "frame": 9,  "release": "dash" },
    { "frame": 12, "action": "dash", "pressed": true },      // raw form
    { "frame": 15, "key": "Space", "pressed": false }
  ],
  "checkpoints": [
    {
      "name": "held_right_30_frames",   // required, unique
      "frame": 31,                      // 1..max_frames
      "node": "/root/Main/Mover",       // absolute node path (required when expect/state present)
      "expect": [
        { "prop": "position:x", "op": "approx", "value": 60, "tol": 0.001 },
        { "prop": "physics_ticks", "op": "==", "value": 31 }
      ],
      "state": ["position", "lucky"]    // properties dumped into result.json for humans
    }
  ]
}
```

- `prop` is any `Node.get_indexed` path: `speed`, `position:x`, `stats:hp`.
- `op` ∈ `==` `!=` `>` `>=` `<` `<=` `approx` `between` (`value: [lo, hi]`)
  `truthy` `falsy` `is_null` `not_null`. Numeric `==`/`approx` use `tol`
  (default `0.0001`); JSON numbers arrive in Godot as floats, so compare
  ints with `==` and floats with `approx` + an explicit tolerance.
- Authoring mistakes are rejected before Godot starts (exit 3 / BLOCKED with
  the list): non-`res://` scene, missing seed, an input or checkpoint beyond
  `max_frames`, duplicate checkpoint names, unknown ops.

## `result.json`

```jsonc
{
  "harness":  { "name": "gdharness", "version": "0.1.0" },
  "verdict":  "PASS | FAIL | BLOCKED",
  "reason":   "human-readable, empty on PASS",
  "scenario": { "name", "path", "scene", "seed", "fixed_fps", "max_frames", "inputs", "checkpoints" },
  "engine":   { "version": "4.7.2-stable (official)", "hash": "<40 hex>", "platform": "Windows|Linux",
                "display_server": "headless", "rendering_method": "gl_compatibility", "physics_ticks_per_second": 60 },
  "godot":    { "binary", "source": "--godot | GODOT env | PATH", "via_shell", "version_string": "4.7.2.stable.official.ed1daf0bf" },
  "process":  { "command": [...], "cwd", "exit_code", "signal", "timed_out", "timeout_ms", "started_at", "ended_at", "wall_ms" },
  "frames":   { "run": 90, "max": 90 },
  "timing":   { "wall_ms", "frame_time_p50_ms", "frame_time_p95_ms", "frame_time_max_ms", "frames_measured" },
  "checkpoints": [ { "name", "frame", "reached", "passed", "node", "node_found",
                     "checks": [ { "prop", "op", "expected", "actual", "ok", "reason?" } ],
                     "state": { "position": { "x": 60, "y": 0 } },
                     "wall_ms", "frame_time_p50_ms", "frame_time_p95_ms", "frame_time_max_ms", "frames_measured" } ],
  "errors":   [ { "kind": "scene | input | checkpoint | engine", "message", "frame?", "at?" } ],
  "warnings": [ { "kind", "message", "at" } ],
  "log_tail": [ "last 40 lines of Godot output" ],
  "artifacts": { "result", "log", "resolved_scenario", "runner_result" }
}
```

Verdict rules: **BLOCKED** when the project, scenario, Godot binary, scene or
runner result is missing, or the wall-clock bound killed the engine (a
soft-lock is BLOCKED, not FAIL, because nothing was measured). **FAIL** when any
checkpoint expectation is false, any runner-recorded error exists (unknown
action, unknown key), or — with `fail_on_engine_errors` — any `SCRIPT ERROR` /
`ERROR` line appeared in the log. **PASS** otherwise. Checkpoints after an early
end carry `reached: false`. Frame-time percentiles are nearest-rank over the
frames since the previous checkpoint (per checkpoint) or over the whole run
(top level).

## Godot binary resolution

`--godot <exe>` → `GODOT` env → `godot`/`godot4` on `PATH` (Windows also
`.exe`/`.cmd`/`.bat`). A `.cmd`/`.bat` shim is run through `cmd.exe`; the
process tree is killed with `taskkill /t` on timeout so a hung engine cannot
outlive the bound. The binary's `--version` line is recorded in every result.

## The fixture (`tools/gdharness/fixture/`)

An agent-owned Godot project — one `Node2D` that moves at 120 px/s under the
`move_*` actions, counts physics ticks, process frames and `jump` presses, and
takes one seeded random draw. It is **not** merkhet and must never grow into
gameplay; it exists so the harness can be proven and CI can run it on Linux.
Scenarios: `move-and-jump.json` (PASS), `must-fail.json` (must FAIL — if it
ever passes the harness is lying), `missing-scene.json` (BLOCKED),
`hang.json` (a `_ready()` that never returns; BLOCKED by timeout).

```
pnpm run test:harness        # node --test: 10 real engine runs (skips with a reason if no Godot)
pnpm run harness:fixture     # writes runs/fixture/result.json
pnpm run harness:fixture:fail
```

## Using it on merkhet (after Session 0)

`project.godot` will live at the repo root, so `--project .` and
`res://tools/gdharness/...` both resolve. Scenarios for the game go in
`scenarios/` at the root; each James session opens by reading the previous
`runs/<scenario>/result.json` (the protocol in `docs/GAME.md`). Games that use
their own RNG read the seed from `Engine.get_meta("gdharness_seed")`.

## Limitations (v0.1, honest)

- **No pixels.** Headless has no rendering context, so nothing is captured;
  frame timings are scripting cost, not GPU cost. Visual proof comes from the
  exported web build via Playwright (`tools/ci/web-smoke.mjs`), per the Brief.
- **Property assertions only.** No method calls, no signals, no scene-tree
  shape assertions yet — `state` dumps plus `Node.get_indexed` covered every
  fixture case; add more when a real scenario needs it.
- **Engine-error detection is textual** (`SCRIPT ERROR:` / `ERROR:` lines).
  Godot has no error signal; if its log format changes, `extractEngineDiagnostics`
  needs updating and the self-test will show it.
- **Frame ordering is engine-defined.** The model above was measured on 4.7.2;
  the fixture's exact-value checkpoints will fail loudly if a future engine
  changes it, which is the intended alarm.
