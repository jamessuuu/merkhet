#!/usr/bin/env node
// pnpm postinstall: drop a .gdignore into every node_modules directory in the
// workspace. Once project.godot lives at the repo root, the Godot editor scans
// everything under it; without this marker it would index tens of thousands of
// dependency files (and try to import any images in them) on every launch.
// Source directories that are not part of the game carry a committed .gdignore
// (tools/, backend/, docs/); generated ones get theirs here or from the tool
// that creates them (runs/ via gdharness, build/ via export-web.sh).
import { existsSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const targets = ['node_modules', join('backend', 'node_modules')].map((p) => join(ROOT, p)).filter(existsSync);
for (const dir of targets) {
  const marker = join(dir, '.gdignore');
  if (!existsSync(marker)) writeFileSync(marker, '');
}
console.log(`write-gdignore: ${targets.length} node_modules director${targets.length === 1 ? 'y' : 'ies'} marked`);
