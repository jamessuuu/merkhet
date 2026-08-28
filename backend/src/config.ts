// Typed, validated view of the Worker's vars. Every number is parsed once per
// request from the string bindings wrangler gives us; a malformed var fails
// loudly instead of silently becoming NaN.

export interface Config {
  allowedOrigins: string[];
  gameVersionMin: string;
  maxRunMs: number;
  minRunMs: number;
  maxScorePerSecond: number;
  outlierFraction: number;
  rateLimitIpPerMin: number;
  rateLimitClientPerMin: number;
  seedGraceDays: number;
}

export const DEFAULTS: Config = {
  allowedOrigins: ['*'],
  gameVersionMin: '0.1.0',
  maxRunMs: 630_000,
  minRunMs: 1_000,
  maxScorePerSecond: 50,
  outlierFraction: 0.8,
  rateLimitIpPerMin: 30,
  rateLimitClientPerMin: 6,
  seedGraceDays: 1,
};

/** The string vars (everything in Env except the D1 binding). */
export type VarSource = Partial<Omit<Cloudflare.Env, 'DB'>>;

function num(source: VarSource, key: keyof VarSource, fallback: number, opts: { integer?: boolean; min?: number; max?: number } = {}): number {
  const raw = source[key];
  if (raw === undefined || raw === '') return fallback;
  const n = Number(raw);
  if (!Number.isFinite(n)) throw new Error(`config: ${key} must be a number, got "${raw}"`);
  if (opts.integer && !Number.isInteger(n)) throw new Error(`config: ${key} must be an integer, got "${raw}"`);
  if (opts.min !== undefined && n < opts.min) throw new Error(`config: ${key} must be >= ${opts.min}, got ${n}`);
  if (opts.max !== undefined && n > opts.max) throw new Error(`config: ${key} must be <= ${opts.max}, got ${n}`);
  return n;
}

export function configFrom(env: VarSource): Config {
  const origins = (env.ALLOWED_ORIGINS ?? '*').split(',').map((s) => s.trim()).filter(Boolean);
  const cfg: Config = {
    allowedOrigins: origins.length ? origins : ['*'],
    gameVersionMin: env.GAME_VERSION_MIN?.trim() || DEFAULTS.gameVersionMin,
    maxRunMs: num(env, 'MAX_RUN_MS', DEFAULTS.maxRunMs, { integer: true, min: 1 }),
    minRunMs: num(env, 'MIN_RUN_MS', DEFAULTS.minRunMs, { integer: true, min: 0 }),
    maxScorePerSecond: num(env, 'MAX_SCORE_PER_SECOND', DEFAULTS.maxScorePerSecond, { min: 0 }),
    outlierFraction: num(env, 'OUTLIER_FRACTION', DEFAULTS.outlierFraction, { min: 0, max: 1 }),
    rateLimitIpPerMin: num(env, 'RATE_LIMIT_IP_PER_MIN', DEFAULTS.rateLimitIpPerMin, { integer: true, min: 1 }),
    rateLimitClientPerMin: num(env, 'RATE_LIMIT_CLIENT_PER_MIN', DEFAULTS.rateLimitClientPerMin, { integer: true, min: 1 }),
    seedGraceDays: num(env, 'SEED_GRACE_DAYS', DEFAULTS.seedGraceDays, { integer: true, min: 0, max: 7 }),
  };
  if (cfg.minRunMs > cfg.maxRunMs) throw new Error('config: MIN_RUN_MS must be <= MAX_RUN_MS');
  return cfg;
}
