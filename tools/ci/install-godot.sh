#!/usr/bin/env bash
# Install the official Godot headless-capable Linux binary for CI (or any Linux box).
# Idempotent: if $GODOT_HOME/godot already runs, nothing is downloaded (pairs with actions/cache).
# Exports GODOT=<binary> into $GITHUB_ENV when running under GitHub Actions.
set -euo pipefail

VERSION="${GODOT_VERSION:-4.7.2}"
RELEASE="${GODOT_RELEASE:-stable}"
DEST="${GODOT_HOME:-$HOME/godot}"
BIN="$DEST/godot"
ASSET="Godot_v${VERSION}-${RELEASE}_linux.x86_64.zip"
URL="https://github.com/godotengine/godot/releases/download/${VERSION}-${RELEASE}/${ASSET}"

if [ -x "$BIN" ] && "$BIN" --version >/dev/null 2>&1; then
  echo "install-godot: cached binary at $BIN"
else
  echo "install-godot: downloading $URL"
  mkdir -p "$DEST"
  tmp="$(mktemp -d)"
  curl -fsSL --retry 3 --retry-delay 5 -o "$tmp/godot.zip" "$URL"
  unzip -oq "$tmp/godot.zip" -d "$tmp"
  mv "$tmp/Godot_v${VERSION}-${RELEASE}_linux.x86_64" "$BIN"
  chmod +x "$BIN"
  rm -rf "$tmp"
fi

echo "install-godot: $("$BIN" --version)"
if [ -n "${GITHUB_ENV:-}" ]; then
  echo "GODOT=$BIN" >> "$GITHUB_ENV"
fi
