// Anti-cheat bounds. The server never trusts a score it cannot bound.
//
// What it CAN bound with no gameplay knowledge at all:
//   - a run cannot be longer than the game's maximum run, nor shorter than a
//     minimum worth recording;
//   - a run cannot have lasted longer than the time since its seed was
//     published (a run "on today's seed" submitted 30 s after midnight cannot
//     have lasted ten minutes);
//   - a score cannot exceed MAX_SCORE_PER_SECOND * seconds — a ceiling that is
//     a scaffold guess until James's scoring exists (docs/LIMITATIONS.md).
// What it flags but keeps: scores above OUTLIER_FRACTION of the ceiling.
// What it cannot do: tell a real run from a well-formed fake inside the
// ceiling. That needs a replayable input log verified against the seeded
// sim — future work, and the reason gdharness exists.

import type { Config } from './config';
import { seedPublishedAt } from './seed';

export type BoundsVerdict =
  | { ok: true; flagged: boolean; flag_reason: string | null; max_plausible_score: number }
  | { ok: false; code: 'version_unsupported' | 'duration_too_short' | 'duration_too_long' | 'run_predates_seed' | 'score_implausible'; detail: string; max_plausible_score?: number };

export interface BoundsInput {
  seed_date: string;
  score: number;
  duration_ms: number;
  version: string;
}

/** Compare two semver strings numerically on major.minor.patch (pre-release tags ignored). Returns -1/0/1. */
export function compareSemver(a: string, b: string): number {
  const parse = (v: string) => v.split(/[-+]/)[0]!.split('.').map((n) => Number(n) || 0);
  const [pa, pb] = [parse(a), parse(b)];
  for (let i = 0; i < 3; i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d < 0 ? -1 : 1;
  }
  return 0;
}

export function maxPlausibleScore(cfg: Config, durationMs: number): number {
  return Math.ceil(durationMs / 1000) * cfg.maxScorePerSecond;
}

export function evaluateRunBounds(cfg: Config, run: BoundsInput, now: Date): BoundsVerdict {
  if (compareSemver(run.version, cfg.gameVersionMin) < 0) {
    return { ok: false, code: 'version_unsupported', detail: `client ${run.version} is older than the minimum ${cfg.gameVersionMin}` };
  }
  if (run.duration_ms < cfg.minRunMs) {
    return { ok: false, code: 'duration_too_short', detail: `${run.duration_ms} ms is under the ${cfg.minRunMs} ms minimum` };
  }
  if (run.duration_ms > cfg.maxRunMs) {
    return { ok: false, code: 'duration_too_long', detail: `${run.duration_ms} ms exceeds the ${cfg.maxRunMs} ms maximum run` };
  }
  const elapsedSincePublish = now.getTime() - seedPublishedAt(run.seed_date);
  if (run.duration_ms > elapsedSincePublish) {
    return { ok: false, code: 'run_predates_seed', detail: `a ${run.duration_ms} ms run cannot fit in the ${Math.max(0, elapsedSincePublish)} ms since seed ${run.seed_date} was published` };
  }
  const ceiling = maxPlausibleScore(cfg, run.duration_ms);
  if (run.score > ceiling) {
    return { ok: false, code: 'score_implausible', detail: `score ${run.score} exceeds the ${ceiling} ceiling for a ${run.duration_ms} ms run`, max_plausible_score: ceiling };
  }
  const flagged = ceiling > 0 && run.score > cfg.outlierFraction * ceiling;
  return { ok: true, flagged, flag_reason: flagged ? 'score_outlier' : null, max_plausible_score: ceiling };
}
