#!/usr/bin/env bash
# Web export (Compatibility renderer, HTML5). Env-gated until project.godot and
# the "Web" export preset exist. Export templates are required:
#   - on CI (CI=true) the official templates archive is downloaded and installed
#     into Godot's templates directory if it is not already there;
#   - on a dev machine the script refuses to download 219 MB silently and prints
#     the exact install step instead (docs/GAME.md "Export templates").
# Enforces the house budget: the exported web build must stay under 40 MB.
source "$(dirname "$0")/gate.sh"
require_project
require_file export_presets.cfg "agents add the Web export preset (named \"Web\") after Session 0"

VERSION="${GODOT_VERSION:-4.7.2}"
RELEASE="${GODOT_RELEASE:-stable}"
BUDGET_MB="${WEB_BUDGET_MB:-40}"
GODOT_BIN="$(godot_bin)"

case "$(uname -s)" in
  Linux*)  TEMPLATES_DIR="$HOME/.local/share/godot/export_templates/${VERSION}.${RELEASE}" ;;
  Darwin*) TEMPLATES_DIR="$HOME/Library/Application Support/Godot/export_templates/${VERSION}.${RELEASE}" ;;
  *)       TEMPLATES_DIR="${APPDATA:-$HOME/AppData/Roaming}/Godot/export_templates/${VERSION}.${RELEASE}" ;;
esac

if [ ! -f "$TEMPLATES_DIR/web_release.zip" ]; then
  if [ "${CI:-}" = "true" ]; then
    TPZ="Godot_v${VERSION}-${RELEASE}_export_templates.tpz"
    URL="https://github.com/godotengine/godot/releases/download/${VERSION}-${RELEASE}/${TPZ}"
    echo "export-web: installing export templates from $URL"
    tmp="$(mktemp -d)"
    curl -fsSL --retry 3 --retry-delay 5 -o "$tmp/templates.tpz" "$URL"
    unzip -oq "$tmp/templates.tpz" -d "$tmp"
    mkdir -p "$TEMPLATES_DIR"
    mv "$tmp"/templates/* "$TEMPLATES_DIR"/
    rm -rf "$tmp"
  else
    cat <<EOF
export-web: export templates for Godot ${VERSION}.${RELEASE} are not installed.
  Expected: $TEMPLATES_DIR/web_release.zip
  Install (one time, ~219 MB): in the Godot editor, Editor > Manage Export Templates > Download and Install,
  or download https://github.com/godotengine/godot/releases/download/${VERSION}-${RELEASE}/Godot_v${VERSION}-${RELEASE}_export_templates.tpz
  and unzip its templates/ folder into $TEMPLATES_DIR
EOF
    exit 1
  fi
fi

rm -rf build/web
mkdir -p build/web
touch build/.gdignore   # keep the editor from scanning exported builds
set -x
"$GODOT_BIN" --headless --path . --import
"$GODOT_BIN" --headless --path . --export-release "Web" build/web/index.html
set +x

test -f build/web/index.html || { echo "export-web: no build/web/index.html produced"; exit 1; }
size_bytes=$(du -sb build/web | cut -f1)
size_mb=$(( size_bytes / 1048576 ))
echo "export-web: build/web is ${size_mb} MB (${size_bytes} bytes); budget ${BUDGET_MB} MB"
if [ "$size_bytes" -gt $(( BUDGET_MB * 1048576 )) ]; then
  echo "export-web: OVER BUDGET — the web build must stay under ${BUDGET_MB} MB (docs/GAME.md)"
  exit 1
fi
