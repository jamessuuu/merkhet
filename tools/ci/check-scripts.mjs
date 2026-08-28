#!/usr/bin/env node
// Static checks that need no test run: every script parses.
//   .mjs/.js/.cjs  -> node --check
//   .json          -> JSON.parse
//   .gd            -> godot --headless --check-only --script (when a Godot binary is available)
//   .sh            -> bash -n (when bash is available)
// Exit 1 on the first category with failures; prints one line per file checked.

import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, extname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveGodot } from '../gdharness/run.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SKIP_DIRS = new Set(['node_modules', '.git', '.godot', '.wrangler', 'runs', 'build', 'export', '.pnpm-store', 'dist']);

function* walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) yield* walk(join(dir, entry.name));
    } else {
      yield join(dir, entry.name);
    }
  }
}

function nearestProjectDir(file) {
  let dir = dirname(file);
  while (dir.startsWith(ROOT)) {
    try { statSync(join(dir, 'project.godot')); return dir; } catch { /* keep climbing */ }
    if (dir === ROOT) break;
    dir = dirname(dir);
  }
  return join(ROOT, 'tools', 'gdharness', 'fixture'); // any project works for a parse-only check
}

const files = [...walk(ROOT)];
const results = { ok: 0, failed: [], skipped: [] };
const rel = (f) => relative(ROOT, f).replace(/\\/g, '/');
const report = (file, ok, detail = '') => {
  if (ok) { results.ok += 1; console.log(`  ok    ${rel(file)}`); } else { results.failed.push(file); console.log(`  FAIL  ${rel(file)}${detail ? `\n        ${detail.trim().split('\n').join('\n        ')}` : ''}`); }
};

const godot = resolveGodot(process.env.GODOT);
const hasBash = spawnSync(process.platform === 'win32' ? 'bash.exe' : 'bash', ['--version'], { encoding: 'utf8' }).status === 0;

console.log(`check-scripts: ${files.length} files under ${ROOT}`);
for (const file of files) {
  const ext = extname(file).toLowerCase();
  if (['.mjs', '.js', '.cjs'].includes(ext)) {
    const r = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
    report(file, r.status === 0, r.stderr);
  } else if (ext === '.json') {
    try { JSON.parse(readFileSync(file, 'utf8')); report(file, true); } catch (e) { report(file, false, e.message); }
  } else if (ext === '.gd') {
    if (godot.error) { results.skipped.push(file); console.log(`  skip  ${rel(file)} (SKIPPED: ${godot.error})`); continue; }
    const r = runGodotCheck(godot, nearestProjectDir(file), file);
    report(file, r.status === 0, r.output);
  } else if (ext === '.sh') {
    if (!hasBash) { results.skipped.push(file); console.log(`  skip  ${rel(file)} (SKIPPED: bash not available on this machine)`); continue; }
    const r = spawnSync(process.platform === 'win32' ? 'bash.exe' : 'bash', ['-n', file], { encoding: 'utf8' });
    report(file, r.status === 0, r.stderr);
  }
}

function runGodotCheck(bin, projectDir, file) {
  const args = ['--headless', '--path', projectDir, '--check-only', '--script', file];
  const r = bin.viaShell
    ? spawnSync('cmd.exe', ['/d', '/s', '/c', `"${[bin.path, ...args].map((a) => (/\s/.test(a) ? `"${a}"` : a)).join(' ')}"`], { encoding: 'utf8', windowsVerbatimArguments: true, timeout: 60_000 })
    : spawnSync(bin.path, args, { encoding: 'utf8', timeout: 60_000 });
  const output = `${r.stdout ?? ''}${r.stderr ?? ''}`.split(/\r?\n/).filter((l) => /ERROR|error|at:/.test(l)).join('\n');
  return { status: r.status, output };
}

console.log(`check-scripts: ${results.ok} ok, ${results.failed.length} failed, ${results.skipped.length} skipped${godot.error ? '' : ` (GDScript via ${rel(godot.path) || godot.path})`}`);
process.exitCode = results.failed.length ? 1 : 0;
