// Request validation. Zod rejects shape and range; bounds.ts rejects
// plausibility; signature.ts rejects tampering. Three layers, three reasons.

import { z } from 'zod';

export const U32_MAX = 4_294_967_295;
const HANDLE_ALLOWED = /[^A-Za-z0-9 _.\-]/g;
export const HANDLE_MAX = 16;
export const DEFAULT_HANDLE = 'anon';

export const RunSubmission = z.strictObject({
  seed: z.number().int().min(0).max(U32_MAX),
  seed_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'expected YYYY-MM-DD (UTC)'),
  score: z.number().int().min(0).max(1_000_000_000),
  duration_ms: z.number().int().min(0).max(86_400_000),
  version: z.string().regex(/^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.\-]+)?$/, 'expected a semver string'),
  client_id: z.string().regex(/^[A-Za-z0-9_\-]{8,64}$/, 'expected 8-64 url-safe characters'),
  nonce: z.string().regex(/^[A-Za-z0-9_\-]{16,64}$/, 'expected 16-64 url-safe characters'),
  handle: z.string().max(64).optional(),
  signature: z.string().regex(/^[0-9a-fA-F]{64}$/, 'expected 64 hex characters (HMAC-SHA256)'),
});
export type RunSubmissionInput = z.infer<typeof RunSubmission>;

export const BoardQuery = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const SeedParam = z.coerce.number().int().min(0).max(U32_MAX);

/** Trim, collapse whitespace, strip everything outside [A-Za-z0-9 _.-], cap length; empty -> "anon". */
export function normalizeHandle(raw: string | undefined): string {
  if (!raw) return DEFAULT_HANDLE;
  const cleaned = raw.replace(HANDLE_ALLOWED, '').replace(/\s+/g, ' ').trim().slice(0, HANDLE_MAX).trim();
  return cleaned.length ? cleaned : DEFAULT_HANDLE;
}

export function issuesOf(error: z.ZodError): { path: string; message: string }[] {
  return error.issues.map((i) => ({ path: i.path.map(String).join('.') || '(root)', message: i.message }));
}
