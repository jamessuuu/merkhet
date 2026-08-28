#!/usr/bin/env node
// gdharness v0.1 — run one scenario against a Godot 4 project, headless, and
// emit a machine-readable verdict. Node built-ins only; no install step.
//
//   node tools/gdharness/run.mjs --project <dir> --scenario <file> --out <dir>
//         [--godot <exe>] [--timeout-ms 120000] [--fixed-fps 60] [--seed <n>] [--json] [--quiet]
//
// Exit codes: 0 PASS · 1 FAIL · 2 BLOCKED (could not produce a trustworthy run) · 3 usage.
// The contract for scenario files and result.json is in tools/gdharness/README.md.

import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, delimiter as PATH_DELIMITER, dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import process from 'node:process';

export const HARNESS_VERSION = '0.1.0';
export const EXIT = Object.freeze({ PASS: 0, FAIL: 1, BLOCKED: 2, USAGE: 3 });

const HERE = dirname(fileURLToPath(import.meta.url));
export const RUNNER_PATH = resolve(HERE, 'runner', 'harness_runner.gd');
const LOG_TAIL_LINES = 40;
const QUIT_AFTER_MARGIN = 61; // iteration 0 mounts the scene; the rest is slack before Godot's own --quit-after fires
const OPS = new Set(['==', '!=', '>', '>=', '<', '<=', 'approx', 'between', 'truthy', 'falsy', 'is_null', 'not_null']);

// ---------------------------------------------------------------------------
// Scenario validation + normalisation
// ---------------------------------------------------------------------------

const isInt = (v) => Number.isInteger(v);
const isNonEmptyString = (v) => typeof v === 'string' && v.length > 0;

/**
 * Validate a raw scenario object and expand the input sugar (hold/tap/press/
 * release/hold_key) into the flat {frame, action|key, pressed} events the
 * GDScript runner consumes. Returns { ok, errors, scenario }.
 */
export function normalizeScenario(raw, overrides = {}) {
  const errors = [];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, errors: ['scenario must be a JSON object'], scenario: null };
  }
  const name = isNonEmptyString(raw.name) ? raw.name : overrides.defaultName ?? 'scenario';
  if (!isNonEmptyString(raw.scene) || !raw.scene.startsWith('res://')) {
    errors.push("scene must be a res:// path (e.g. \"res://main.tscn\")");
  }
  const seed = overrides.seed ?? raw.seed;
  if (!isInt(seed) || seed < 0) errors.push('seed must be a non-negative integer (explicit — determinism is the point)');
  const fixedFps = overrides.fixedFps ?? raw.fixed_fps ?? 60;
  if (!isInt(fixedFps) || fixedFps < 1 || fixedFps > 240) errors.push('fixed_fps must be an integer in [1, 240]');
  const maxFrames = raw.max_frames;
  if (!isInt(maxFrames) || maxFrames < 1) errors.push('max_frames must be a positive integer');
  if (raw.stop_on_fail !== undefined && typeof raw.stop_on_fail !== 'boolean') errors.push('stop_on_fail must be a boolean');
  if (raw.fail_on_engine_errors !== undefined && typeof raw.fail_on_engine_errors !== 'boolean') {
    errors.push('fail_on_engine_errors must be a boolean');
  }

  const inputs = [];
  const rawInputs = raw.inputs ?? [];
  if (!Array.isArray(rawInputs)) errors.push('inputs must be an array');
  else {
    rawInputs.forEach((item, i) => {
      const where = `inputs[${i}]`;
      if (!item || typeof item !== 'object') { errors.push(`${where}: must be an object`); return; }
      const frame = item.frame;
      if (!isInt(frame) || frame < 1) { errors.push(`${where}: frame must be an integer >= 1`); return; }
      const strength = item.strength ?? 1.0;
      if (typeof strength !== 'number' || strength < 0 || strength > 1) errors.push(`${where}: strength must be in [0, 1]`);
      const push = (f, ev) => {
        if (isInt(maxFrames) && f > maxFrames) errors.push(`${where}: schedules an event at frame ${f}, beyond max_frames ${maxFrames}`);
        inputs.push({ frame: f, ...ev });
      };
      const dur = item.frames;
      if (isNonEmptyString(item.press)) push(frame, { action: item.press, pressed: true, strength });
      else if (isNonEmptyString(item.release)) push(frame, { action: item.release, pressed: false });
      else if (isNonEmptyString(item.tap)) { push(frame, { action: item.tap, pressed: true, strength }); push(frame + 1, { action: item.tap, pressed: false }); }
      else if (isNonEmptyString(item.hold)) {
        if (!isInt(dur) || dur < 1) errors.push(`${where}: hold needs "frames" >= 1`);
        else { push(frame, { action: item.hold, pressed: true, strength }); push(frame + dur, { action: item.hold, pressed: false }); }
      } else if (isNonEmptyString(item.hold_key)) {
        if (!isInt(dur) || dur < 1) errors.push(`${where}: hold_key needs "frames" >= 1`);
        else { push(frame, { key: item.hold_key, pressed: true }); push(frame + dur, { key: item.hold_key, pressed: false }); }
      } else if (isNonEmptyString(item.action)) {
        const pressed = item.pressed ?? true;
        if (typeof pressed !== 'boolean') errors.push(`${where}: pressed must be a boolean`);
        push(frame, pressed ? { action: item.action, pressed: true, strength } : { action: item.action, pressed: false });
      } else if (isNonEmptyString(item.key)) {
        const pressed = item.pressed ?? true;
        if (typeof pressed !== 'boolean') errors.push(`${where}: pressed must be a boolean`);
        push(frame, { key: item.key, pressed });
      } else {
        errors.push(`${where}: needs one of press / release / tap / hold / hold_key / action / key`);
      }
    });
  }
  inputs.sort((a, b) => a.frame - b.frame);

  const checkpoints = [];
  const rawCps = raw.checkpoints ?? [];
  if (!Array.isArray(rawCps)) errors.push('checkpoints must be an array');
  else {
    const seen = new Set();
    rawCps.forEach((cp, i) => {
      const where = `checkpoints[${i}]`;
      if (!cp || typeof cp !== 'object') { errors.push(`${where}: must be an object`); return; }
      if (!isNonEmptyString(cp.name)) errors.push(`${where}: name is required`);
      else if (seen.has(cp.name)) errors.push(`${where}: duplicate checkpoint name "${cp.name}"`);
      else seen.add(cp.name);
      if (!isInt(cp.frame) || cp.frame < 1) errors.push(`${where}: frame must be an integer >= 1`);
      else if (isInt(maxFrames) && cp.frame > maxFrames) errors.push(`${where}: frame ${cp.frame} is beyond max_frames ${maxFrames} (it could never be reached)`);
      const expect = cp.expect ?? [];
      const state = cp.state ?? [];
      if (!Array.isArray(expect)) errors.push(`${where}: expect must be an array`);
      if (!Array.isArray(state) || !state.every(isNonEmptyString)) errors.push(`${where}: state must be an array of property paths`);
      if ((expect.length > 0 || state.length > 0) && !isNonEmptyString(cp.node)) errors.push(`${where}: node path is required when expect/state are set`);
      if (Array.isArray(expect)) {
        expect.forEach((e, j) => {
          const w = `${where}.expect[${j}]`;
          if (!e || typeof e !== 'object') { errors.push(`${w}: must be an object`); return; }
          if (!isNonEmptyString(e.prop)) errors.push(`${w}: prop is required (e.g. "position:x")`);
          const op = e.op ?? '==';
          if (!OPS.has(op)) errors.push(`${w}: unknown op "${op}" (allowed: ${[...OPS].join(' ')})`);
          const needsValue = !['truthy', 'falsy', 'is_null', 'not_null'].includes(op);
          if (needsValue && e.value === undefined) errors.push(`${w}: value is required for op "${op}"`);
          if (op === 'between' && !(Array.isArray(e.value) && e.value.length === 2 && e.value.every((n) => typeof n === 'number'))) {
            errors.push(`${w}: between needs value [lo, hi]`);
          }
          if (e.tol !== undefined && !(typeof e.tol === 'number' && e.tol >= 0)) errors.push(`${w}: tol must be a non-negative number`);
        });
      }
      checkpoints.push({
        name: cp.name, frame: cp.frame, node: cp.node ?? '',
        expect: Array.isArray(expect) ? expect.map((e) => ({ prop: e.prop, op: e.op ?? '==', ...(e.value !== undefined ? { value: e.value } : {}), ...(e.tol !== undefined ? { tol: e.tol } : {}) })) : [],
        state: Array.isArray(state) ? state : [],
      });
    });
  }
  checkpoints.sort((a, b) => a.frame - b.frame);

  if (errors.length > 0) return { ok: false, errors, scenario: null };
  return {
    ok: true,
    errors: [],
    scenario: {
      name, description: typeof raw.description === 'string' ? raw.description : '',
      scene: raw.scene, seed, fixed_fps: fixedFps, max_frames: maxFrames,
      stop_on_fail: raw.stop_on_fail ?? false,
      fail_on_engine_errors: raw.fail_on_engine_errors ?? true,
      inputs, checkpoints,
    },
  };
}

// ---------------------------------------------------------------------------
// Godot binary resolution (explicit flag > GODOT env > PATH)
// ---------------------------------------------------------------------------

const WIN = process.platform === 'win32';
const CANDIDATES = WIN
  ? ['godot.exe', 'godot4.exe', 'godot.cmd', 'godot.bat', 'godot']
  : ['godot', 'godot4', 'godot4-stable'];

function isFile(p) { try { return statSync(p).isFile(); } catch { return false; } }

export function resolveGodot(explicit) {
  const tryPath = (p, source) => {
    if (!p) return null;
    if (isFile(p)) return { path: resolve(p), source, viaShell: WIN && /\.(cmd|bat)$/i.test(p) };
    if (!isAbsolute(p) && !p.includes('/') && !p.includes('\\')) return searchPath(p, source);
    return null;
  };
  const fromFlag = tryPath(explicit, '--godot');
  if (explicit && !fromFlag) return { error: `--godot "${explicit}" is not a file and was not found on PATH` };
  if (fromFlag) return fromFlag;
  const fromEnv = tryPath(process.env.GODOT, 'GODOT env');
  if (process.env.GODOT && !fromEnv) return { error: `GODOT="${process.env.GODOT}" is not a file and was not found on PATH` };
  if (fromEnv) return fromEnv;
  for (const c of CANDIDATES) { const hit = searchPath(c, 'PATH'); if (hit) return hit; }
  return { error: 'no Godot binary found: pass --godot <exe>, set GODOT=<exe>, or put godot on PATH' };
}

function searchPath(name, source) {
  const dirs = (process.env.PATH ?? '').split(PATH_DELIMITER).filter(Boolean);
  const names = WIN && !/\.(exe|cmd|bat)$/i.test(name) ? [`${name}.exe`, `${name}.cmd`, `${name}.bat`, name] : [name];
  for (const dir of dirs) {
    for (const n of names) {
      const full = join(dir, n);
      if (isFile(full)) return { path: full, source, viaShell: WIN && /\.(cmd|bat)$/i.test(full) };
    }
  }
  return null;
}

function quoteForCmd(arg) {
  if (/["\r\n]/.test(arg)) throw new Error(`argument contains a double quote or newline, which cmd.exe cannot pass safely: ${arg}`);
  return /[\s&|<>^()]/.test(arg) ? `"${arg}"` : arg;
}

/** Spawn Godot (directly, or through cmd.exe for .cmd/.bat shims) and collect output with a wall-clock bound. */
function runGodot(godot, args, { cwd, timeoutMs }) {
  return new Promise((done) => {
    const startedAt = Date.now();
    let child;
    if (godot.viaShell) {
      const line = [godot.path, ...args].map(quoteForCmd).join(' ');
      child = spawn('cmd.exe', ['/d', '/s', '/c', `"${line}"`], { cwd, windowsVerbatimArguments: true, stdio: ['ignore', 'pipe', 'pipe'] });
    } else {
      child = spawn(godot.path, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
    }
    const lines = [];
    let carry = { out: '', err: '' };
    const feed = (stream, chunk) => {
      carry[stream] += chunk;
      const parts = carry[stream].split(/\r?\n/);
      carry[stream] = parts.pop();
      for (const p of parts) lines.push(p);
    };
    child.stdout.setEncoding('utf8').on('data', (c) => feed('out', c));
    child.stderr.setEncoding('utf8').on('data', (c) => feed('err', c));
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; killTree(child); }, timeoutMs);
    child.on('error', (err) => { clearTimeout(timer); lines.push(`gdharness: spawn error: ${err.message}`); done({ exitCode: null, signal: null, timedOut, lines, wallMs: Date.now() - startedAt, spawnError: err.message }); });
    child.on('close', (code, signal) => {
      clearTimeout(timer);
      for (const k of ['out', 'err']) if (carry[k]) lines.push(carry[k]);
      done({ exitCode: code, signal, timedOut, lines, wallMs: Date.now() - startedAt, spawnError: null });
    });
  });
}

function killTree(child) {
  if (!child.pid) return;
  if (WIN) spawnSync('taskkill', ['/pid', String(child.pid), '/t', '/f'], { stdio: 'ignore' });
  else { try { child.kill('SIGKILL'); } catch { /* already gone */ } }
}

function godotVersionString(godot) {
  const r = godot.viaShell
    ? spawnSync('cmd.exe', ['/d', '/s', '/c', `"${quoteForCmd(godot.path)} --version"`], { windowsVerbatimArguments: true, encoding: 'utf8', timeout: 30_000 })
    : spawnSync(godot.path, ['--version'], { encoding: 'utf8', timeout: 30_000 });
  const text = `${r.stdout ?? ''}${r.stderr ?? ''}`.trim().split(/\r?\n/).filter(Boolean);
  return text.length ? text[text.length - 1].trim() : '';
}

// ---------------------------------------------------------------------------
// Log parsing — Godot prints "ERROR: msg" / "SCRIPT ERROR: msg" followed by "   at: ..." lines
// ---------------------------------------------------------------------------

export function extractEngineDiagnostics(lines) {
  const errors = [];
  const warnings = [];
  let current = null;
  for (const line of lines) {
    const m = /^(SCRIPT ERROR|USER SCRIPT ERROR|USER ERROR|ERROR|WARNING|USER WARNING):\s?(.*)$/.exec(line);
    if (m) {
      const kind = m[1];
      const message = m[2];
      current = { kind, message, at: null };
      if (message.startsWith('gdharness ')) { current = null; continue; } // already recorded structurally by the runner
      (kind.includes('WARNING') ? warnings : errors).push(current);
      continue;
    }
    const at = /^\s+at:\s*(.*)$/.exec(line);
    if (at && current) { current.at = at[1]; current = null; continue; }
    if (line.trim() === '') current = null;
  }
  return { errors, warnings };
}

// ---------------------------------------------------------------------------
// Orchestration
// ---------------------------------------------------------------------------

export async function runScenario(opts) {
  const startedAt = new Date();
  const projectDir = resolve(opts.project);
  const scenarioPath = resolve(opts.scenario);
  const outDir = resolve(opts.out);
  const timeoutMs = opts.timeoutMs ?? 120_000;
  mkdirSync(outDir, { recursive: true });
  // Output dirs usually live inside the game repo; a .gdignore keeps the Godot editor from scanning them.
  try { if (!existsSync(join(outDir, '.gdignore'))) writeFileSync(join(outDir, '.gdignore'), ''); } catch { /* not fatal */ }

  const result = {
    harness: { name: 'gdharness', version: HARNESS_VERSION },
    verdict: 'BLOCKED', reason: '',
    scenario: null, engine: null,
    godot: null,
    process: { command: null, cwd: projectDir, exit_code: null, signal: null, timed_out: false, timeout_ms: timeoutMs, started_at: startedAt.toISOString(), ended_at: null, wall_ms: 0 },
    frames: null, timing: null, checkpoints: [], errors: [], warnings: [], log_tail: [],
    artifacts: { result: 'result.json', log: 'godot.log', resolved_scenario: 'resolved-scenario.json', runner_result: 'runner-result.json' },
  };
  const finish = (verdict, reason) => {
    result.verdict = verdict; result.reason = reason ?? '';
    result.process.ended_at = new Date().toISOString();
    result.process.wall_ms = Date.now() - startedAt.getTime();
    writeFileSync(join(outDir, 'result.json'), JSON.stringify(result, null, 2) + '\n');
    return result;
  };

  if (!existsSync(join(projectDir, 'project.godot'))) return finish('BLOCKED', `no project.godot in ${projectDir}`);
  if (!isFile(scenarioPath)) return finish('BLOCKED', `scenario file not found: ${scenarioPath}`);
  let raw;
  try { raw = JSON.parse(readFileSync(scenarioPath, 'utf8')); } catch (e) { return finish('BLOCKED', `scenario is not valid JSON: ${e.message}`); }
  const norm = normalizeScenario(raw, { seed: opts.seed, fixedFps: opts.fixedFps, defaultName: basename(scenarioPath).replace(/\.json$/i, '') });
  if (!norm.ok) { result.errors = norm.errors.map((m) => ({ kind: 'scenario', message: m })); return finish('BLOCKED', `scenario invalid: ${norm.errors[0]}${norm.errors.length > 1 ? ` (+${norm.errors.length - 1} more)` : ''}`); }
  const scenario = norm.scenario;
  result.scenario = { name: scenario.name, path: scenarioPath, scene: scenario.scene, seed: scenario.seed, fixed_fps: scenario.fixed_fps, max_frames: scenario.max_frames, inputs: scenario.inputs.length, checkpoints: scenario.checkpoints.length };
  const resolvedPath = join(outDir, 'resolved-scenario.json');
  writeFileSync(resolvedPath, JSON.stringify(scenario, null, 2) + '\n');

  const godot = resolveGodot(opts.godot);
  if (godot.error) return finish('BLOCKED', godot.error);
  result.godot = { binary: godot.path, source: godot.source, via_shell: godot.viaShell, version_string: godotVersionString(godot) };
  if (!isFile(RUNNER_PATH)) return finish('BLOCKED', `runner script missing: ${RUNNER_PATH}`);

  const runnerResultPath = join(outDir, 'runner-result.json');
  try { if (existsSync(runnerResultPath)) writeFileSync(runnerResultPath, ''); } catch { /* best effort */ }
  const args = [
    '--path', projectDir, '--headless',
    '--fixed-fps', String(scenario.fixed_fps),
    '--quit-after', String(scenario.max_frames + QUIT_AFTER_MARGIN),
    '--script', RUNNER_PATH,
    '--', `--scenario=${resolvedPath}`, `--result=${runnerResultPath}`, `--seed=${scenario.seed}`,
  ];
  result.process.command = [godot.path, ...args];
  const run = await runGodot(godot, args, { cwd: projectDir, timeoutMs });
  writeFileSync(join(outDir, 'godot.log'), run.lines.join('\n') + '\n');
  result.process.exit_code = run.exitCode; result.process.signal = run.signal; result.process.timed_out = run.timedOut;
  result.log_tail = run.lines.slice(-LOG_TAIL_LINES);
  const diag = extractEngineDiagnostics(run.lines);
  result.warnings = diag.warnings;
  if (run.spawnError) return finish('BLOCKED', `could not start Godot: ${run.spawnError}`);
  if (run.timedOut) return finish('BLOCKED', `wall-clock bound hit: Godot was killed after ${timeoutMs} ms (soft-lock or hang; see godot.log)`);

  let runner = null;
  if (isFile(runnerResultPath)) {
    const text = readFileSync(runnerResultPath, 'utf8');
    if (text.trim()) { try { runner = JSON.parse(text); } catch (e) { return finish('BLOCKED', `runner-result.json is not valid JSON: ${e.message}`); } }
  }
  if (!runner) {
    result.errors = diag.errors;
    return finish('BLOCKED', `runner produced no result (exit ${run.exitCode}${run.signal ? `, signal ${run.signal}` : ''}); see godot.log`);
  }
  result.engine = runner.engine ?? null;
  result.frames = runner.frames ?? null;
  result.timing = runner.timing ?? null;
  result.checkpoints = runner.checkpoints ?? [];
  result.errors = [...(runner.errors ?? []), ...diag.errors.map((e) => ({ kind: 'engine', message: `${e.kind}: ${e.message}`, at: e.at }))];
  if (runner.verdict === 'BLOCKED') return finish('BLOCKED', runner.reason || 'runner reported BLOCKED');
  if (runner.verdict === 'FAIL') {
    const failed = result.checkpoints.filter((c) => !c.passed).map((c) => c.name);
    return finish('FAIL', runner.reason || (failed.length ? `checkpoint(s) failed: ${failed.join(', ')}` : 'runner reported FAIL'));
  }
  if (scenario.fail_on_engine_errors && diag.errors.length > 0) {
    return finish('FAIL', `${diag.errors.length} engine/script error(s) in the log (first: ${diag.errors[0].kind}: ${diag.errors[0].message})`);
  }
  return finish('PASS', '');
}

export function summarize(result) {
  const pad = (s, n) => String(s).padEnd(n);
  const lines = [];
  const sc = result.scenario ?? {};
  const gv = result.godot?.version_string || result.engine?.version || 'godot ?';
  lines.push(`gdharness ${HARNESS_VERSION} · ${sc.name ?? '?'} · seed=${sc.seed ?? '?'} fps=${sc.fixed_fps ?? '?'} frames=${result.frames?.run ?? '?'}/${sc.max_frames ?? '?'} · ${gv}`);
  for (const c of result.checkpoints) {
    const tag = !c.reached ? '----' : c.passed ? 'PASS' : 'FAIL';
    const detail = !c.reached ? '(not reached)' : (c.checks ?? []).map((k) => `${k.prop} ${k.op}${k.expected !== undefined && k.expected !== null ? ' ' + JSON.stringify(k.expected) : ''}${k.ok ? '' : ` (actual ${JSON.stringify(k.actual)}${k.reason ? `; ${k.reason}` : ''})`}`).join(', ');
    lines.push(`  ${tag}  f${pad(c.frame, 5)} ${pad(c.name, 24)} ${detail}`);
  }
  for (const e of result.errors) lines.push(`  ERR   ${e.kind}: ${e.message}${e.at ? ` @ ${e.at}` : ''}`);
  lines.push(`verdict: ${result.verdict}${result.reason ? ` — ${result.reason}` : ''} (wall ${result.process?.wall_ms ?? '?'} ms)`);
  return lines.join('\n');
}

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------

function parseArgs(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) { out._.push(a); continue; }
    const eq = a.indexOf('=');
    if (eq !== -1) { out[a.slice(2, eq)] = a.slice(eq + 1); continue; }
    const key = a.slice(2);
    const next = argv[i + 1];
    if (next !== undefined && !next.startsWith('--')) { out[key] = next; i++; } else out[key] = true;
  }
  return out;
}

const USAGE = `gdharness ${HARNESS_VERSION}
usage: node tools/gdharness/run.mjs --project <dir> --scenario <file> --out <dir>
         [--godot <exe>] [--timeout-ms <ms>] [--fixed-fps <n>] [--seed <n>] [--json] [--quiet]
exit codes: 0 PASS · 1 FAIL · 2 BLOCKED · 3 usage`;

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help || args.h) { console.log(USAGE); return EXIT.USAGE; }
  const missing = ['project', 'scenario', 'out'].filter((k) => typeof args[k] !== 'string');
  if (missing.length) { console.error(`missing required flag(s): ${missing.map((m) => '--' + m).join(', ')}\n${USAGE}`); return EXIT.USAGE; }
  const num = (k) => { if (args[k] === undefined) return undefined; const n = Number(args[k]); if (!Number.isInteger(n)) { throw new Error(`--${k} must be an integer`); } return n; };
  let timeoutMs, fixedFps, seed;
  try { timeoutMs = num('timeout-ms'); fixedFps = num('fixed-fps'); seed = num('seed'); } catch (e) { console.error(`${e.message}\n${USAGE}`); return EXIT.USAGE; }
  const result = await runScenario({ project: args.project, scenario: args.scenario, out: args.out, godot: typeof args.godot === 'string' ? args.godot : undefined, timeoutMs, fixedFps, seed });
  if (args.json) console.log(JSON.stringify(result, null, 2));
  else if (!args.quiet) console.log(summarize(result) + `\n-> ${join(resolve(args.out), 'result.json')}`);
  return EXIT[result.verdict] ?? EXIT.BLOCKED;
}

const invokedDirectly = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) {
  main().then((code) => { process.exitCode = code; }, (err) => { console.error(`gdharness: ${err.stack ?? err}`); process.exitCode = EXIT.BLOCKED; });
}
