import { describe, expect, it } from 'vitest';
import { canonicalRun, signRun, verifyRun, type RunSummary } from '../src/signature';

const run: RunSummary = {
  seed: 305419896,
  seed_date: '2026-08-27',
  score: 1234,
  duration_ms: 600_000,
  version: '0.1.0',
  client_id: 'client-0123456789',
  nonce: 'nonce-0123456789abcdef',
  handle: 'james',
};

describe('run signatures', () => {
  it('round-trips with the same key and is a 64-char lowercase hex HMAC', async () => {
    const sig = await signRun('k', run);
    expect(sig).toMatch(/^[0-9a-f]{64}$/);
    expect(await verifyRun('k', run, sig)).toBe(true);
    expect(await verifyRun('k', run, sig.toUpperCase())).toBe(true);
  });

  it('rejects a different key, a tampered field, or a truncated signature', async () => {
    const sig = await signRun('k', run);
    expect(await verifyRun('other', run, sig)).toBe(false);
    expect(await verifyRun('k', { ...run, score: run.score + 1 }, sig)).toBe(false);
    expect(await verifyRun('k', { ...run, handle: 'mallory' }, sig)).toBe(false);
    expect(await verifyRun('k', { ...run, version: '0.0.9' }, sig)).toBe(false);
    expect(await verifyRun('k', run, sig.slice(0, 63))).toBe(false);
  });

  it('canonical form is stable and field-ordered (what a client must reproduce byte for byte)', () => {
    expect(canonicalRun(run)).toBe('merkhet-run:v1|305419896|2026-08-27|1234|600000|0.1.0|client-0123456789|nonce-0123456789abcdef|james');
  });
});
