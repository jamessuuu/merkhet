#!/usr/bin/env bash
# Shared gate for the Godot-project CI steps. Source it, then call
#   require_project            -> exits 0 with a logged SKIPPED line until project.godot exists at the repo root
#   require_file <path> <why>  -> same, for later prerequisites (export preset, GUT, a web build)
# The skip is deliberate and loud: these steps must never fake-pass. Once the
# gated file exists the step runs for real and its exit code is the truth.
set -uo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."

require_project() {
  if [ ! -f project.godot ]; then
    echo "SKIPPED: no project.godot yet — Session 0 pending (James creates the Godot project at the repo root; see docs/SESSION-0.md)"
    exit 0
  fi
}

require_file() {
  local path="$1" why="$2"
  if [ ! -e "$path" ]; then
    echo "SKIPPED: $path missing — $why"
    exit 0
  fi
}

godot_bin() {
  if [ -n "${GODOT:-}" ]; then echo "$GODOT"; elif command -v godot >/dev/null 2>&1; then echo "godot"; else
    echo "BLOCKED: no Godot binary (set GODOT=<path> or put godot on PATH)" >&2
    exit 1
  fi
}
