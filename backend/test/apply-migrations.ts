// Runs once per test file before any test: applies backend/migrations/*.sql to
// the local D1 so every test sees the real schema, then wipes both tables
// before each test. This pool version shares D1 storage across the tests of a
// file (no per-test isolation), so isolation is explicit here and files run
// sequentially (vitest.config.ts: fileParallelism false).
import { applyD1Migrations, env } from 'cloudflare:test';
import type { D1Migration } from '@cloudflare/vitest-pool-workers';
import { beforeEach } from 'vitest';

const migrations = (env as unknown as { TEST_MIGRATIONS: D1Migration[] }).TEST_MIGRATIONS;
await applyD1Migrations(env.DB, migrations);

beforeEach(async () => {
  await env.DB.batch([env.DB.prepare('DELETE FROM runs'), env.DB.prepare('DELETE FROM rate_limits')]);
});
