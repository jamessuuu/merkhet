#!/usr/bin/env node
// Smoke-test a Godot 4 web export the way a player receives it: serve the
// directory over HTTP (with COOP/COEP so SharedArrayBuffer-based builds work),
// open index.html in headless Chromium, and require:
//   1. no uncaught page errors and no console errors,
//   2. the Godot HTML shell reaching "started" — its #status overlay is hidden
//      once the engine's main loop is running (default 4.x shell behaviour),
//   3. a screenshot written for humans (runs/web-smoke/started.png).
// Writes runs/web-smoke/result.json and exits 1 on any failure.
//
//   node tools/ci/web-smoke.mjs --dir build/web [--out runs/web-smoke] [--timeout-ms 60000]

import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import process from 'node:process';
import { chromium } from 'playwright';

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.wasm': 'application/wasm',
  '.pck': 'application/octet-stream', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.json': 'application/json',
  '.css': 'text/css', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain', '.worker.js': 'text/javascript', '.audio.worklet.js': 'text/javascript',
};

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) continue;
    const next = argv[i + 1];
    if (next !== undefined && !next.startsWith('--')) { out[a.slice(2)] = next; i++; } else out[a.slice(2)] = true;
  }
  return out;
}

export function serveDirectory(dir) {
  const root = resolve(dir);
  const server = createServer((req, res) => {
    const urlPath = decodeURIComponent(new URL(req.url ?? '/', 'http://localhost').pathname);
    const file = normalize(join(root, urlPath === '/' ? 'index.html' : urlPath));
    if (!file.startsWith(root) || !existsSync(file) || !statSync(file).isFile()) { res.writeHead(404); res.end('not found'); return; }
    res.writeHead(200, {
      'Content-Type': MIME[extname(file).toLowerCase()] ?? 'application/octet-stream',
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'require-corp',
      'Cache-Control': 'no-store',
    });
    res.end(readFileSync(file));
  });
  return new Promise((ok) => server.listen(0, '127.0.0.1', () => ok({ server, url: `http://127.0.0.1:${server.address().port}/` })));
}

export async function smoke({ dir, out, timeoutMs = 60_000 }) {
  mkdirSync(out, { recursive: true });
  const result = { ok: false, dir: resolve(dir), url: null, started: false, cross_origin_isolated: null, console_errors: [], page_errors: [], failed_requests: [], screenshot: null, wall_ms: 0, reason: '' };
  const startedAt = Date.now();
  if (!existsSync(join(dir, 'index.html'))) { result.reason = `no index.html in ${dir}`; return finish(); }
  const { server, url } = await serveDirectory(dir);
  result.url = url;
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    page.on('console', (m) => { if (m.type() === 'error') result.console_errors.push(m.text()); });
    page.on('pageerror', (e) => result.page_errors.push(String(e?.message ?? e)));
    page.on('requestfailed', (r) => result.failed_requests.push(`${r.url()} (${r.failure()?.errorText ?? 'failed'})`));
    await page.goto(url + 'index.html', { waitUntil: 'load', timeout: timeoutMs });
    result.cross_origin_isolated = await page.evaluate(() => globalThis.crossOriginIsolated === true);
    try {
      await page.waitForFunction(() => {
        const status = document.getElementById('status');
        const canvas = document.querySelector('canvas');
        if (!canvas) return false;
        if (!status) return true; // custom shell without the overlay: a live canvas is the best signal we have
        return getComputedStyle(status).visibility === 'hidden' || status.style.display === 'none';
      }, null, { timeout: timeoutMs });
      result.started = true;
    } catch {
      result.reason = `the Godot shell never reported "started" within ${timeoutMs} ms (status overlay still visible or no canvas)`;
    }
    const shot = join(out, 'started.png');
    await page.screenshot({ path: shot, fullPage: false });
    result.screenshot = shot;
  } finally {
    await browser.close();
    server.close();
  }
  if (result.started && result.page_errors.length === 0 && result.console_errors.length === 0) result.ok = true;
  else if (!result.reason) result.reason = `${result.page_errors.length} page error(s), ${result.console_errors.length} console error(s)`;
  return finish();

  function finish() {
    result.wall_ms = Date.now() - startedAt;
    writeFileSync(join(out, 'result.json'), JSON.stringify(result, null, 2) + '\n');
    return result;
  }
}

const invokedDirectly = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) {
  const args = parseArgs(process.argv.slice(2));
  if (typeof args.dir !== 'string') { console.error('usage: node tools/ci/web-smoke.mjs --dir <export dir> [--out <dir>] [--timeout-ms <ms>]'); process.exit(3); }
  const r = await smoke({ dir: args.dir, out: typeof args.out === 'string' ? args.out : 'runs/web-smoke', timeoutMs: args['timeout-ms'] ? Number(args['timeout-ms']) : 60_000 });
  console.log(`web-smoke: ${r.ok ? 'OK' : 'FAIL'} started=${r.started} crossOriginIsolated=${r.cross_origin_isolated} pageErrors=${r.page_errors.length} consoleErrors=${r.console_errors.length} (${r.wall_ms} ms)${r.reason ? `\n  ${r.reason}` : ''}`);
  for (const e of [...r.page_errors, ...r.console_errors]) console.log(`  ${e}`);
  process.exit(r.ok ? 0 : 1);
}
