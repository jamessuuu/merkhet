import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-pool-workers';

// Tests run inside workerd (Miniflare) against a real local D1. Every test file
// applies the migrations in test/apply-migrations.ts, which also wipes the
// tables before each test (this pool version does not isolate storage per test).
export default defineConfig(async () => {
  const migrations = await readD1Migrations(fileURLToPath(new URL('./migrations', import.meta.url)));
  return {
    plugins: [
      cloudflareTest({
        wrangler: { configPath: './wrangler.toml' },
        miniflare: {
          bindings: {
            TEST_MIGRATIONS: migrations,
            // Test-only secrets and tightened limits (production values come from
            // `wrangler secret put` and wrangler.toml [vars]).
            SEED_SECRET: 'test-seed-secret',
            RUN_SIGNING_KEY: 'test-signing-key',
            IP_HASH_SALT: 'test-salt',
            RATE_LIMIT_IP_PER_MIN: '5',
            RATE_LIMIT_CLIENT_PER_MIN: '3',
          },
        },
      }),
    ],
    test: {
      setupFiles: ['./test/apply-migrations.ts'],
      include: ['test/**/*.test.ts'],
      // One D1 for the whole run: files must not interleave their wipes.
      fileParallelism: false,
    },
  };
});
