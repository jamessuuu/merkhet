import { describe, expect, it } from 'vitest';
import { addUtcDays, isDateKey, nextRotationAt, retainedDates, seedForDate, seedPublishedAt, seedStatus, utcDateKey } from '../src/seed';

const T = new Date('2026-08-28T13:45:00Z');

describe('date keys', () => {
  it('derives the UTC date key and steps across month and year boundaries', () => {
    expect(utcDateKey(T)).toBe('2026-08-28');
    expect(utcDateKey(new Date('2026-08-28T23:59:59.999Z'))).toBe('2026-08-28');
    expect(addUtcDays('2026-08-31', 1)).toBe('2026-09-01');
    expect(addUtcDays('2026-01-01', -1)).toBe('2025-12-31');
    expect(addUtcDays('2028-02-28', 1)).toBe('2028-02-29');
  });

  it('accepts only real calendar dates', () => {
    expect(isDateKey('2026-08-28')).toBe(true);
    expect(isDateKey('2026-02-30')).toBe(false);
    expect(isDateKey('2026-13-01')).toBe(false);
    expect(isDateKey('26-08-28')).toBe(false);
    expect(isDateKey('2026-08-28T00:00:00Z')).toBe(false);
  });

  it('publishes at 00:00 UTC and rotates 24h later', () => {
    expect(seedPublishedAt('2026-08-28')).toBe(Date.parse('2026-08-28T00:00:00Z'));
    expect(nextRotationAt(T)).toBe('2026-08-29T00:00:00.000Z');
  });
});

describe('seedForDate', () => {
  it('is deterministic, date-sensitive, secret-sensitive and fits in u32', async () => {
    const a = await seedForDate('secret-A', '2026-08-28');
    const again = await seedForDate('secret-A', '2026-08-28');
    const otherDay = await seedForDate('secret-A', '2026-08-29');
    const otherSecret = await seedForDate('secret-B', '2026-08-28');
    expect(a).toEqual(again);
    expect(a.seed).not.toBe(otherDay.seed);
    expect(a.seed).not.toBe(otherSecret.seed);
    expect(Number.isInteger(a.seed) && a.seed >= 0 && a.seed <= 0xffffffff).toBe(true);
    expect(a.seed_hex).toMatch(/^[0-9a-f]{8}$/);
    expect(parseInt(a.seed_hex, 16)).toBe(a.seed);
    expect(a.published_at).toBe('2026-08-28T00:00:00.000Z');
  });

  it('rejects malformed dates instead of hashing garbage', async () => {
    await expect(seedForDate('s', '2026-02-30')).rejects.toThrow(/invalid date key/);
  });
});

describe('publication window', () => {
  it('classifies today / retained / expired / unpublished against the grace window', () => {
    expect(seedStatus('2026-08-28', T, 1)).toBe('today');
    expect(seedStatus('2026-08-27', T, 1)).toBe('retained');
    expect(seedStatus('2026-08-26', T, 1)).toBe('expired');
    expect(seedStatus('2026-08-26', T, 2)).toBe('retained');
    expect(seedStatus('2026-08-29', T, 1)).toBe('unpublished');
    expect(seedStatus('2027-01-01', T, 7)).toBe('unpublished');
  });

  it('lists the retained dates newest first', () => {
    expect(retainedDates(T, 1)).toEqual(['2026-08-27']);
    expect(retainedDates(T, 3)).toEqual(['2026-08-27', '2026-08-26', '2026-08-25']);
    expect(retainedDates(T, 0)).toEqual([]);
  });
});
