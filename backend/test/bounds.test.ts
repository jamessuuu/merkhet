import { describe, expect, it } from 'vitest';
import { compareSemver, evaluateRunBounds, maxPlausibleScore } from '../src/bounds';
import { DEFAULTS, configFrom } from '../src/config';

// Fixed clock: 13:45 UTC, so today's seed has been out for 49,500,000 ms.
const NOW = new Date('2026-08-28T13:45:00Z');
const cfg = DEFAULTS;
const base = { seed_date: '2026-08-28', score: 1000, duration_ms: 600_000, version: '0.1.0' };

describe('evaluateRunBounds', () => {
  it('accepts a plausible run and reports the ceiling it was checked against', () => {
    const v = evaluateRunBounds(cfg, base, NOW);
    expect(v).toEqual({ ok: true, flagged: false, flag_reason: null, max_plausible_score: 600 * 50 });
  });

  it('rejects clients older than GAME_VERSION_MIN', () => {
    const v = evaluateRunBounds({ ...cfg, gameVersionMin: '0.2.0' }, base, NOW);
    expect(v).toMatchObject({ ok: false, code: 'version_unsupported' });
  });

  it('rejects runs shorter than the minimum or longer than the maximum run', () => {
    expect(evaluateRunBounds(cfg, { ...base, duration_ms: 500 }, NOW)).toMatchObject({ ok: false, code: 'duration_too_short' });
    expect(evaluateRunBounds(cfg, { ...base, duration_ms: cfg.maxRunMs + 1 }, NOW)).toMatchObject({ ok: false, code: 'duration_too_long' });
  });

  it('rejects a run that could not fit between seed publication and now', () => {
    const justAfterMidnight = new Date('2026-08-28T00:05:00Z'); // 300,000 ms since publish
    expect(evaluateRunBounds(cfg, { ...base, duration_ms: 300_001 }, justAfterMidnight)).toMatchObject({ ok: false, code: 'run_predates_seed' });
    expect(evaluateRunBounds(cfg, { ...base, duration_ms: 300_000 }, justAfterMidnight)).toMatchObject({ ok: true });
  });

  it('rejects scores above the per-second ceiling and flags scores near it', () => {
    const ceiling = maxPlausibleScore(cfg, 600_000);
    expect(ceiling).toBe(30_000);
    expect(evaluateRunBounds(cfg, { ...base, score: ceiling + 1 }, NOW)).toMatchObject({ ok: false, code: 'score_implausible', max_plausible_score: ceiling });
    expect(evaluateRunBounds(cfg, { ...base, score: ceiling }, NOW)).toMatchObject({ ok: true, flagged: true, flag_reason: 'score_outlier' });
    expect(evaluateRunBounds(cfg, { ...base, score: Math.floor(ceiling * 0.8) }, NOW)).toMatchObject({ ok: true, flagged: false });
  });

  it('rounds duration up to whole seconds so a 1 ms overshoot cannot buy a free second', () => {
    expect(maxPlausibleScore(cfg, 1_001)).toBe(100);
    expect(maxPlausibleScore(cfg, 1_000)).toBe(50);
  });
});

describe('compareSemver', () => {
  it('orders numerically per component and ignores pre-release tags', () => {
    expect(compareSemver('0.1.0', '0.1.0')).toBe(0);
    expect(compareSemver('0.10.0', '0.9.9')).toBe(1);
    expect(compareSemver('1.0.0-rc.1', '1.0.0')).toBe(0);
    expect(compareSemver('0.0.9', '0.1.0')).toBe(-1);
  });
});

describe('configFrom', () => {
  it('parses string vars with defaults and rejects garbage loudly', () => {
    expect(configFrom({})).toEqual(DEFAULTS);
    expect(configFrom({ MAX_SCORE_PER_SECOND: '12.5', ALLOWED_ORIGINS: 'https://a.example, https://b.example' })).toMatchObject({ maxScorePerSecond: 12.5, allowedOrigins: ['https://a.example', 'https://b.example'] });
    expect(() => configFrom({ MAX_RUN_MS: 'ten minutes' })).toThrow(/MAX_RUN_MS must be a number/);
    expect(() => configFrom({ OUTLIER_FRACTION: '1.5' })).toThrow(/<= 1/);
    expect(() => configFrom({ MIN_RUN_MS: '5000', MAX_RUN_MS: '4000' })).toThrow(/MIN_RUN_MS must be <= MAX_RUN_MS/);
  });
});
