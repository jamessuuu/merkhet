// gdharness self-test: runs the CLI against the agent-owned fixture project.
// node --test tools/gdharness/test/   (no dependencies beyond Node built-ins)
//
// These are real engine runs, not mocks. They need a Godot 4.7 binary
// (--godot / GODOT env / PATH); if none is found the suite skips with a logged
// reason rather than pretending to pass.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { extractEngineDiagnostics, normalizeScenario, resolveGodot } from '../run.mjs';

const ROOT = resolve(import.meta.dirname, '..');
const CLI = join(ROOT, 'run.mjs');
const FIXTURE = join(ROOT, 'fixture');
const SCENARIOS = join(FIXTURE, 'scenarios');
const godot = resolveGodot(process.env.GODOT);
// node:test reports a test as skipped whenever the skip option is present at all,
// so the option is only spread in when there is an actual reason.
const ENGINE = godot.error ? { skip: `SKIPPED: ${godot.error}` } : {};

const outRoot = mkdtempSync(join(tmpdir(), 'gdharness-test-'));
process.on('exit', () => { try { rmSync(outRoot, { recursive: true, force: true }); } catch { /* best effort */ } });

function runCli(scenarioFile, outName, extra = []) {
  const out = join(outRoot, outName);
  const r = spawnSync(process.execPath, [CLI, '--project', FIXTURE, '--scenario', join(SCENARIOS, scenarioFile), '--out', out, ...extra], { encoding: 'utf8', timeout: 180_000 });
  const resultPath = join(out, 'result.json');
  const result = existsSync(resultPath) ? JSON.parse(readFileSync(resultPath, 'utf8')) : null;
  return { code: r.status, stdout: r.stdout, stderr: r.stderr, result, out };
}

// ---- pure parts (always run) ------------------------------------------------

test('normalizeScenario expands hold/tap/hold_key sugar into press+release events in frame order', () => {
  const n = normalizeScenario({ scene: 'res://x.tscn', seed: 3, max_frames: 100, inputs: [
    { frame: 40, tap: 'jump' }, { frame: 1, hold: 'move_right', frames: 30 }, { frame: 60, hold_key: 'Right', frames: 10 }, { frame: 50, key: 'Space', pressed: false },
  ] });
  assert.equal(n.ok, true, n.errors.join('; '));
  assert.deepEqual(n.scenario.inputs.map((i) => [i.frame, i.action ?? i.key, i.pressed]), [
    [1, 'move_right', true], [31, 'move_right', false], [40, 'jump', true], [41, 'jump', false], [50, 'Space', false], [60, 'Right', true], [70, 'Right', false],
  ]);
  assert.equal(n.scenario.fixed_fps, 60);
  assert.equal(n.scenario.fail_on_engine_errors, true);
});

test('normalizeScenario rejects the authoring mistakes that would otherwise fail silently', () => {
  const bad = normalizeScenario({ scene: 'main.tscn', max_frames: 10, inputs: [{ frame: 5, hold: 'x', frames: 20 }], checkpoints: [
    { name: 'a', frame: 11, node: '/root/X', expect: [{ prop: 'p', op: 'nope', value: 1 }] }, { name: 'a', frame: 2 }, { frame: 1, node: '/root/X', expect: [{ prop: 'p', op: 'between', value: 3 }] },
  ] });
  assert.equal(bad.ok, false);
  const text = bad.errors.join('\n');
  for (const needle of ['res://', 'seed must be', 'beyond max_frames 10', 'unknown op "nope"', 'duplicate checkpoint name "a"', 'name is required', 'between needs value [lo, hi]']) {
    assert.match(text, new RegExp(needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), `expected an error mentioning: ${needle}`);
  }
});

test('extractEngineDiagnostics pairs Godot error lines with their "at:" location and skips runner-recorded ones', () => {
  const { errors, warnings } = extractEngineDiagnostics([
    'Godot Engine v4.7.2.stable.official.ed1daf0bf - https://godotengine.org',
    'SCRIPT ERROR: Invalid call. Nonexistent function "boom" in base "Node2D".',
    '   at: _process (res://mover.gd:21)',
    'USER ERROR: gdharness [input] frame 3: unknown action "nope"',
    'WARNING: something minor',
    '   at: somewhere (core/x.cpp:1)',
  ]);
  assert.deepEqual(errors, [{ kind: 'SCRIPT ERROR', message: 'Invalid call. Nonexistent function "boom" in base "Node2D".', at: '_process (res://mover.gd:21)' }]);
  assert.deepEqual(warnings, [{ kind: 'WARNING', message: 'something minor', at: 'somewhere (core/x.cpp:1)' }]);
});

test('CLI usage errors exit 3 without touching Godot', () => {
  const r = spawnSync(process.execPath, [CLI, '--project', FIXTURE], { encoding: 'utf8' });
  assert.equal(r.status, 3);
  assert.match(r.stderr, /missing required flag/);
});

// ---- real engine runs (skip with a logged reason if no Godot) ---------------

test('passing scenario: PASS, exit 0, every checkpoint reached and green, engine identity recorded', ENGINE, () => {
  const { code, result, stdout } = runCli('move-and-jump.json', 'pass');
  assert.ok(result, 'result.json was written');
  assert.equal(result.verdict, 'PASS', `verdict: ${result.reason}\n${stdout}`);
  assert.equal(code, 0);
  assert.equal(result.checkpoints.length, 5);
  assert.ok(result.checkpoints.every((c) => c.reached && c.passed), 'all checkpoints reached and passed');
  assert.equal(result.frames.run, 90);
  assert.match(result.engine.version, /^4\.7\.2/);
  assert.match(result.engine.hash, /^[0-9a-f]{40}$/);
  assert.match(result.godot.version_string, /^4\.7\.2/);
  assert.equal(result.engine.display_server, 'headless');
  assert.equal(result.scenario.seed, 42);
  assert.deepEqual(result.errors, []);
  assert.equal(typeof result.timing.frame_time_p95_ms, 'number');
  assert.match(stdout, /verdict: PASS/);
});

test('determinism: two runs of the same seed produce identical checkpoint state', ENGINE, () => {
  const a = runCli('move-and-jump.json', 'det-a').result;
  const b = runCli('move-and-jump.json', 'det-b').result;
  const strip = (r) => r.checkpoints.map((c) => ({ name: c.name, frame: c.frame, passed: c.passed, state: c.state, checks: c.checks }));
  assert.deepEqual(strip(a), strip(b));
  assert.equal(a.checkpoints[0].state.lucky, 617, 'seed 42 first draw');
});

test('a different seed changes the seeded draw (the RNG really is scenario-seeded)', ENGINE, () => {
  const r = runCli('move-and-jump.json', 'seed-override', ['--seed', '43']).result;
  assert.equal(r.scenario.seed, 43);
  // the lucky==617 expectation is written for seed 42, so this run must FAIL on exactly that check
  assert.equal(r.verdict, 'FAIL');
  const mounted = r.checkpoints.find((c) => c.name === 'mounted');
  const lucky = mounted.checks.find((k) => k.prop === 'lucky');
  assert.equal(lucky.ok, false);
  assert.notEqual(lucky.actual, 617);
});

test('failing scenario: FAIL, exit 1, the wrong checkpoints report actual vs expected, the right one passes', ENGINE, () => {
  const { code, result, stdout } = runCli('must-fail.json', 'fail');
  assert.equal(result.verdict, 'FAIL', stdout);
  assert.equal(code, 1);
  const byName = Object.fromEntries(result.checkpoints.map((c) => [c.name, c]));
  assert.equal(byName.this_one_passes.passed, true);
  assert.equal(byName.impossible_distance.passed, false);
  assert.equal(byName.impossible_distance.checks[0].actual, 60);
  assert.equal(byName.jumps_never_happened.passed, false);
  assert.equal(byName.jumps_never_happened.checks[0].actual, 0);
  assert.ok(result.checkpoints.every((c) => c.reached), 'the run continued past the first failure so every checkpoint reported');
  assert.match(result.reason, /impossible_distance/);
  assert.match(stdout, /FAIL {2}f31/);
});

test('missing scene: BLOCKED, exit 2, unreached checkpoints are marked reached=false', ENGINE, () => {
  const { code, result } = runCli('missing-scene.json', 'blocked');
  assert.equal(result.verdict, 'BLOCKED');
  assert.equal(code, 2);
  assert.match(result.reason, /does-not-exist\.tscn/);
  assert.equal(result.checkpoints[0].reached, false);
});

test('soft-lock: the wall-clock bound kills a hung engine and reports BLOCKED with timed_out', ENGINE, () => {
  const { code, result } = runCli('hang.json', 'hang', ['--timeout-ms', '4000']);
  assert.equal(result.verdict, 'BLOCKED');
  assert.equal(code, 2);
  assert.equal(result.process.timed_out, true);
  assert.match(result.reason, /wall-clock bound/);
  assert.ok(result.process.wall_ms >= 4000 && result.process.wall_ms < 60_000, `wall ${result.process.wall_ms} ms`);
});
