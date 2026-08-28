#!/usr/bin/env bash
# Playwright smoke against the exported web build: serves build/web with the
# cross-origin-isolation headers itch.io can provide, opens it in Chromium,
# and requires the Godot shell to reach "engine started" with zero page errors.
# Env-gated until a web export exists (export-web.sh runs first).
source "$(dirname "$0")/gate.sh"
require_project
require_file build/web/index.html "no web export yet (tools/ci/export-web.sh produces it)"

if [ "${CI:-}" = "true" ]; then
  pnpm exec playwright install --with-deps chromium
fi
node tools/ci/web-smoke.mjs --dir build/web --out runs/web-smoke
