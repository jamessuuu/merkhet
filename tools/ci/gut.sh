#!/usr/bin/env bash
# GUT unit tests, headless. Env-gated (see gate.sh) until the Godot project and
# the vendored GUT addon exist. GUT 9.7.1 CLI reference:
# https://gut.readthedocs.io/en/latest/Command-Line.html
source "$(dirname "$0")/gate.sh"
require_project
require_file addons/gut/gut_cmdln.gd "GUT is vendored into addons/gut after Session 0 (docs/LICENSES.md lists it)"
require_file test "no test/ directory of GUT tests yet"

GODOT_BIN="$(godot_bin)"
mkdir -p runs/gut
set -x
"$GODOT_BIN" --headless --path . -s res://addons/gut/gut_cmdln.gd -gdir=res://test -ginclude_subdirs -gexit -gjunit_xml_file=res://runs/gut/results.xml
