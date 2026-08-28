// Proves tools/ci/web-smoke.mjs distinguishes started / stuck / crashed pages,
// using the fake Godot shell fixture (a real export is smoke-tested by CI once
// one exists). Needs Playwright's Chromium: `pnpm exec playwright install chromium`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { smoke } from '../web-smoke.mjs';

const FIXTURE = resolve(import.meta.dirname, '..', 'fixtures', 'fake-godot-shell');
const work = mkdtempSync(join(tmpdir(), 'merkhet-web-smoke-'));
process.on('exit', () => { try { rmSync(work, { recursive: true, force: true }); } catch { /* best effort */ } });

let chromiumReason = null;
try {
  const { chromium } = await import('playwright');
  const b = await chromium.launch();
  await b.close();
} catch (e) {
  chromiumReason = `SKIPPED: Playwright Chromium not launchable (${String(e.message).split('\n')[0]}); run: pnpm exec playwright install chromium`;
}
const BROWSER = chromiumReason ? { skip: chromiumReason } : {};

/** Copy the fixture with the mode baked in, since the smoke test always loads plain index.html. */
function variant(mode) {
  const dir = join(work, mode);
  mkdirSync(dir, { recursive: true });
  const html = readFileSync(join(FIXTURE, 'index.html'), 'utf8').replace("get('mode') || 'started'", `get('mode') || '${mode}'`);
  writeFileSync(join(dir, 'index.html'), html);
  return dir;
}

test('a shell that hides its status overlay counts as started, with a screenshot and no errors', BROWSER, async () => {
  const out = join(work, 'out-started');
  const r = await smoke({ dir: variant('started'), out, timeoutMs: 15_000 });
  assert.equal(r.ok, true, r.reason);
  assert.equal(r.started, true);
  assert.deepEqual(r.page_errors, []);
  assert.equal(r.cross_origin_isolated, true, 'COOP/COEP headers were served');
  assert.ok(existsSync(join(out, 'started.png')));
  assert.equal(JSON.parse(readFileSync(join(out, 'result.json'), 'utf8')).ok, true);
});

test('a shell stuck on its loading overlay fails with a timeout reason', BROWSER, async () => {
  const r = await smoke({ dir: variant('stuck'), out: join(work, 'out-stuck'), timeoutMs: 3_000 });
  assert.equal(r.ok, false);
  assert.equal(r.started, false);
  assert.match(r.reason, /never reported "started"/);
});

test('an uncaught page error fails even if the overlay would have hidden', BROWSER, async () => {
  const r = await smoke({ dir: variant('error'), out: join(work, 'out-error'), timeoutMs: 3_000 });
  assert.equal(r.ok, false);
  assert.ok(r.page_errors.some((e) => /fake engine crashed/.test(e)));
});

test('a directory without index.html is a failure, not a pass', async () => {
  const r = await smoke({ dir: join(work, 'empty'), out: join(work, 'out-empty') });
  assert.equal(r.ok, false);
  assert.match(r.reason, /no index\.html/);
});
