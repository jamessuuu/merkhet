// Daily seed derivation. Deterministic from (secret, UTC date): nothing is
// stored, nothing can drift, and tomorrow's seed is unknowable without the
// secret — which is the whole anti-precompute argument.

import { hmacSha256 } from './crypto';

const DATE_KEY = /^(\d{4})-(\d{2})-(\d{2})$/;
export const DAY_MS = 86_400_000;

export function utcDateKey(now: Date): string {
  return now.toISOString().slice(0, 10);
}

export function isDateKey(value: string): boolean {
  const m = DATE_KEY.exec(value);
  if (!m) return false;
  const ms = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isFinite(ms) && utcDateKey(new Date(ms)) === value;
}

/** Epoch ms at 00:00:00 UTC on the given date key — the moment that seed was published. */
export function seedPublishedAt(dateKey: string): number {
  const m = DATE_KEY.exec(dateKey);
  if (!m) throw new Error(`invalid date key: ${dateKey}`);
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

export function addUtcDays(dateKey: string, days: number): string {
  return utcDateKey(new Date(seedPublishedAt(dateKey) + days * DAY_MS));
}

export interface SeedRecord {
  date: string;
  seed: number;
  seed_hex: string;
  published_at: string;
}

/** HMAC-SHA256(secret, "merkhet-seed:v1:<date>") -> first 4 bytes, big-endian, as an unsigned 32-bit int. */
export async function seedForDate(secret: string, dateKey: string): Promise<SeedRecord> {
  if (!isDateKey(dateKey)) throw new Error(`invalid date key: ${dateKey}`);
  const mac = await hmacSha256(secret, `merkhet-seed:v1:${dateKey}`);
  const seed = ((mac[0]! << 24) | (mac[1]! << 16) | (mac[2]! << 8) | mac[3]!) >>> 0;
  return { date: dateKey, seed, seed_hex: seed.toString(16).padStart(8, '0'), published_at: new Date(seedPublishedAt(dateKey)).toISOString() };
}

export type SeedStatus = 'today' | 'retained' | 'expired' | 'unpublished';

/** Where a date sits relative to the publication window: today, within the grace window, older, or in the future. */
export function seedStatus(dateKey: string, now: Date, graceDays: number): SeedStatus {
  const today = utcDateKey(now);
  if (dateKey === today) return 'today';
  const dayDiff = Math.round((seedPublishedAt(today) - seedPublishedAt(dateKey)) / DAY_MS);
  if (dayDiff < 0) return 'unpublished';
  return dayDiff <= graceDays ? 'retained' : 'expired';
}

export function retainedDates(now: Date, graceDays: number): string[] {
  const today = utcDateKey(now);
  const out: string[] = [];
  for (let d = 1; d <= graceDays; d++) out.push(addUtcDays(today, -d));
  return out;
}

export function nextRotationAt(now: Date): string {
  return new Date(seedPublishedAt(utcDateKey(now)) + DAY_MS).toISOString();
}
