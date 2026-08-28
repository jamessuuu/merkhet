# Session 0 — 90 minutes, James at the keyboard

The first session of merkhet. Its only outputs: a Godot project at this repo's root with
the **Compatibility** renderer, the build record filled in `docs/GAME.md` §8, one sprite
that moves under eight lines of GDScript **James typed**, and a commit. Nothing else.

**The rule for the whole session:** James types every character of every `.gd` file.
The agent's entire job is reading errors back and explaining what a scene tree and a
physics tick are. The agent does not "just fix it".

## Before sitting down (already done by the scaffold, verify in 60 seconds)

```
godot --version            # 4.7.2.stable.official.ed1daf0bf
pnpm test                  # script checks, harness self-test, smoke tool, backend — all green
ls tools/.gdignore backend/.gdignore docs/.gdignore node_modules/.gdignore   # all exist
```

Export templates are **not** needed today. Nothing gets exported in Session 0.

## 0:00 – 0:10 · Create the project at the repo root

1. Launch Godot (Start menu "Godot Engine" or `godot` in a terminal). The Project
   Manager opens.
2. **New** (Create New Project):
   - **Project Name:** `merkhet`
   - **Project Path:** `C:\Users\admin\merkhet` — this repository's root, on purpose.
     Godot 4 warns *"The selected path is not empty. Choosing an empty folder is highly
     recommended."* — that warning is expected; proceed. (If the Create button is disabled
     on this version, use the fallback below.)
   - **Renderer:** **Compatibility**. Not Forward+, not Mobile. This is the one decision
     that cannot be changed cheaply later; it is what lets the game reach a browser.
   - **Version Control Metadata:** **None** (the repo already has its own `.gitignore`).
   - Create & Edit.
3. The editor opens. `project.godot` and `icon.svg` now exist at the repo root.

*Fallback if the dialog refuses a non-empty folder:* create the project in
`C:\Users\admin\merkhet-tmp`, close Godot, move `project.godot` and `icon.svg` from there
into `C:\Users\admin\merkhet`, delete the temp folder, reopen via Project Manager › Import.

**Agent, in this window:** confirm in *Project › Project Settings › Rendering › Renderer*
that `rendering_method` is `gl_compatibility`; confirm `.godot/` appeared and is ignored
by git (`git status` must not list it); confirm the editor's FileSystem dock does **not**
show `node_modules`, `tools`, `backend` or `docs` (the `.gdignore` markers). If it shows
any of them, stop and fix the marker before anything else.

## 0:10 – 0:20 · Record the build (docs/GAME.md §8)

James fills the empty rows of the build record. Two commands, one dialog:

```powershell
# PowerShell, no admin needed
Get-CimInstance Win32_VideoController | Select-Object Name, DriverVersion, DriverDate
```

- **GPU / driver version / driver date** → from that output.
- **AMD Adrenalin version** → AMD Software › Settings (gear) › System › "Software Version",
  or the same PowerShell line if Adrenalin is not installed as a separate app.
- **Godot hash** → already recorded (`ed1daf0bf…`), cross-check against *Help › About*.

Why this matters enough to spend ten minutes on: Godot-vs-AMD driver regressions recur on
new silicon, and the fix for "the game renders wrong today" is knowing what changed. Every
future driver update gets a row in the driver-update log and a harness re-run.

## 0:20 – 0:35 · The ten-minute brief (agent talks, James listens, then asks)

The agent explains, with the editor open, in this order and no more than this:

1. **The scene tree.** A scene is a tree of nodes; a node is one responsibility
   (`Node2D` = a position in 2D space, `Sprite2D` = a texture at that position). Scenes
   nest by instancing. Signals go up, calls go down — a child never reaches into a parent
   by path.
2. **The frame vs the physics tick.** `_process(delta)` runs once per rendered frame
   (variable rate); `_physics_process(delta)` runs at a fixed rate (60/s by default) and
   is where movement lives so it is identical on every machine. `delta` is the seconds
   since the last call; multiply speeds by it. This is also why the harness runs at
   `--fixed-fps 60`: same ticks, same result, every run.
3. **What `@export` and static types buy him.** `@export var speed: float = 300.0` shows
   up in the Inspector as a tunable and makes `speed = "fast"` a parse error instead of
   a runtime mystery.

Stop there. Level-up systems, spawning, damage — not today, and never from the agent.

## 0:35 – 1:05 · One sprite moves (James types all of it)

1. *Scene › New Scene* › **2D Scene** (root is a `Node2D`). Rename the root to `Main`.
2. Right-click `Main` › *Add Child Node* › `Sprite2D`. Rename it `Player`.
3. With `Player` selected, drag `icon.svg` from the FileSystem dock onto the Inspector's
   **Texture** slot. (The Godot logo is a **placeholder** — `docs/LICENSES.md` row 5 —
   it must not ship.)
4. With `Player` selected, click the *Attach Script* icon (scroll-with-plus). Path
   `res://player.gd`, template **Empty**. Create.
5. Type this — every line, including the tabs (GDScript indents with tabs; the editor
   inserts them on Enter):

   ```gdscript
   extends Sprite2D

   @export var speed: float = 300.0


   func _physics_process(delta: float) -> void:
   	var direction: Vector2 = Input.get_vector("ui_left", "ui_right", "ui_up", "ui_down")
   	position += direction * speed * delta
   ```

   Eight lines. `ui_left`/`ui_right`/`ui_up`/`ui_down` are Godot's built-in actions
   (arrow keys and gamepad), so no InputMap editing today.
6. *Scene › Save Scene* as `res://main.tscn`.
7. **F5** (Run Project). Godot asks which scene is the main scene → *Select Current*.
   The icon moves with the arrow keys. If it does not, read the error in the Output/
   Debugger dock **aloud**; the agent explains what it means and James fixes it.

**Agent, in this window:** read every error back in plain words (e.g. *"Expected indented
block" means the line after `func` needs a tab in front of it"*; *"Invalid get index
'position'" means the script is attached to a node type that has no position — check the
`extends` line*). Explain `delta`, `Vector2`, `position` when asked. Do not type in the
editor. Do not paste. Do not open `player.gd` in another tool.

## 1:05 – 1:20 · Commit

```
git status                                   # expect: project.godot, icon.svg, main.tscn, player.gd, player.gd.uid, (maybe .gitattributes)
git add project.godot icon.svg main.tscn player.gd player.gd.uid
git commit -m "Session 0: Godot 4.7.2 project (Compatibility) at repo root; one sprite moves"
```

Godot 4.4+ writes a `player.gd.uid` sidecar next to every script — commit it (it is how
Godot keeps references stable when files move). `.godot/` must **not** be in the commit;
if `git status` shows it, the `.gitignore` is wrong — stop and fix it.

Then the agent runs, and James watches the output of:

```
pnpm run check      # player.gd is now parse-checked by the same tool CI runs
```

## 1:20 – 1:30 · First harness scenario (agent-owned; optional if time is short)

The agent writes `scenarios/session-0-moves.json` — a harness scenario, which is
verification tooling, not gameplay — that mounts `res://main.tscn`, holds `ui_right` for
30 frames and asserts `position:x` grew, then runs:

```
pnpm run harness -- --project . --scenario scenarios/session-0-moves.json --out runs/session-0
```

James reads `runs/session-0/result.json` together with the agent: verdict, the checkpoint
row, the engine hash matching §8. This is the ritual every future session opens with —
green or red before touching anything. Commit the scenario (not the run).

## What the agent must not do in Session 0

- Write, paste, autocomplete, or "tidy" any line of `player.gd` or any future gameplay
  script (movement, damage, spawning, level-up, run end). Explaining is the job;
  typing is not.
- Create scenes, nodes or resources in the editor on James's behalf.
- Install export templates, add GUT, add export presets, or touch the backend — those are
  agent jobs for **later** sessions, not this one.
- Push to any remote, create a remote, or deploy anything.
- Let the session end without the commit and the filled build record.

## Errors James is likely to meet, and what they mean

| Message | Meaning | The fix is James's |
|---|---|---|
| `Expected indented block after function declaration` | the body lines need a leading tab | add the tab |
| `Mixed use of tabs and spaces for indentation` | a space snuck in before a tab | delete the line's leading whitespace, press Tab |
| `Identifier "postion" not declared in the current scope` | a typo in a property name | spell it `position` |
| `Invalid operands "Vector2" and "float" for "*"` | multiplying in the wrong order or a missing `delta` type | `direction * speed * delta` |
| The project runs but nothing moves | the script is not attached, or `main.tscn` is not the main scene | check the script icon next to `Player`; *Project Settings › Run › Main Scene* |
| F5 opens an empty grey window | the scene was saved but the main scene prompt was dismissed | *Project Settings › Run › Main Scene* → `main.tscn` |
