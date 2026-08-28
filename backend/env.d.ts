// Bindings the Worker sees. Mirrors wrangler.toml ([[d1_databases]] + [vars])
// plus the three secrets set with `wrangler secret put`. Kept by hand instead
// of `wrangler types` so the secrets are typed too.
declare namespace Cloudflare {
  interface Env {
    DB: D1Database;
    SEED_SECRET: string;
    RUN_SIGNING_KEY: string;
    IP_HASH_SALT: string;
    ALLOWED_ORIGINS?: string;
    GAME_VERSION_MIN?: string;
    MAX_RUN_MS?: string;
    MIN_RUN_MS?: string;
    MAX_SCORE_PER_SECOND?: string;
    OUTLIER_FRACTION?: string;
    RATE_LIMIT_IP_PER_MIN?: string;
    RATE_LIMIT_CLIENT_PER_MIN?: string;
    SEED_GRACE_DAYS?: string;
  }
}

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
interface Env extends Cloudflare.Env {}
