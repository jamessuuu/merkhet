#!/usr/bin/env bash
# Run gdharness against its own fixture: the passing scenario must PASS (exit 0)
# and the must-fail scenario must FAIL (exit 1). Both result.json files land in
# runs/ for the CI artifact. Anything else is a harness bug.
set -uo pipefail
cd "$(dirname "$0")/../.."

node tools/gdharness/run.mjs --project tools/gdharness/fixture --scenario tools/gdharness/fixture/scenarios/move-and-jump.json --out runs/fixture
pass_code=$?
if [ "$pass_code" -ne 0 ]; then
  echo "harness-fixture: expected exit 0 from move-and-jump.json, got $pass_code"
  exit 1
fi

node tools/gdharness/run.mjs --project tools/gdharness/fixture --scenario tools/gdharness/fixture/scenarios/must-fail.json --out runs/fixture-fail
fail_code=$?
if [ "$fail_code" -ne 1 ]; then
  echo "harness-fixture: expected exit 1 from must-fail.json (the harness must be able to fail), got $fail_code"
  exit 1
fi

echo "harness-fixture: PASS scenario exited 0 and FAIL scenario exited 1 — the harness can tell them apart"
