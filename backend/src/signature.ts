// Signed run summaries. The client signs the canonical string of its summary
// with RUN_SIGNING_KEY; the server recomputes and compares in constant time.
//
// Honest scope (see docs/LIMITATIONS.md): the key ships inside the game, so
// this proves a payload was produced by *a* copy of the client with the key
// and was not altered in transit. It does not prove the run happened. The
// bounds in bounds.ts are what stop a fabricated score; the signature stops
// casual replays and tampering, and pins the version string.

import { constantTimeEqual, hmacSha256Hex } from './crypto';

export interface RunSummary {
  seed: number;
  seed_date: string;
  score: number;
  duration_ms: number;
  version: string;
  client_id: string;
  nonce: string;
  /** Signed exactly as sent; '' when the client sends no handle. Normalised server-side for storage only. */
  handle: string;
}

export const CANONICAL_PREFIX = 'merkhet-run:v1';

export function canonicalRun(run: RunSummary): string {
  return [CANONICAL_PREFIX, run.seed, run.seed_date, run.score, run.duration_ms, run.version, run.client_id, run.nonce, run.handle].join('|');
}

export function signRun(key: string, run: RunSummary): Promise<string> {
  return hmacSha256Hex(key, canonicalRun(run));
}

export async function verifyRun(key: string, run: RunSummary, signature: string): Promise<boolean> {
  const expected = await signRun(key, run);
  return constantTimeEqual(expected, signature.toLowerCase());
}
