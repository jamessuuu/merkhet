// D1 access for runs and the board. SQL lives here and nowhere else.

export interface RunRow {
  id: string;
  nonce: string;
  seed: number;
  seed_date: string;
  score: number;
  duration_ms: number;
  version: string;
  client_id: string;
  handle: string;
  payload_hash: string;
  flagged: number;
  flag_reason: string | null;
  ip_hash: string;
  received_at: string;
}

export interface BoardEntry {
  rank: number;
  id: string;
  handle: string;
  score: number;
  duration_ms: number;
  version: string;
  received_at: string;
}

export async function findRunByNonce(db: D1Database, nonce: string): Promise<RunRow | null> {
  return db.prepare('SELECT * FROM runs WHERE nonce = ?1').bind(nonce).first<RunRow>();
}

export async function insertRun(db: D1Database, row: RunRow): Promise<void> {
  await db
    .prepare(
      `INSERT INTO runs (id, nonce, seed, seed_date, score, duration_ms, version, client_id, handle, payload_hash, flagged, flag_reason, ip_hash, received_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14)`,
    )
    .bind(row.id, row.nonce, row.seed, row.seed_date, row.score, row.duration_ms, row.version, row.client_id, row.handle, row.payload_hash, row.flagged, row.flag_reason, row.ip_hash, row.received_at)
    .run();
}

/** Best unflagged run per client for a seed, ranked by score desc, then shorter duration, then earlier submission. */
export async function topRuns(db: D1Database, seed: number, limit: number): Promise<{ entries: BoardEntry[]; total_clients: number }> {
  const [rows, total] = await db.batch([
    db
      .prepare(
        `WITH ranked AS (
           SELECT id, handle, score, duration_ms, version, received_at,
                  ROW_NUMBER() OVER (PARTITION BY client_id ORDER BY score DESC, duration_ms ASC, received_at ASC) AS rn
           FROM runs WHERE seed = ?1 AND flagged = 0
         )
         SELECT id, handle, score, duration_ms, version, received_at FROM ranked WHERE rn = 1
         ORDER BY score DESC, duration_ms ASC, received_at ASC LIMIT ?2`,
      )
      .bind(seed, limit),
    db.prepare('SELECT COUNT(DISTINCT client_id) AS n FROM runs WHERE seed = ?1 AND flagged = 0').bind(seed),
  ]);
  const entries = ((rows?.results ?? []) as Omit<BoardEntry, 'rank'>[]).map((r, i) => ({ rank: i + 1, ...r }));
  const n = (total?.results?.[0] as { n?: number } | undefined)?.n ?? 0;
  return { entries, total_clients: n };
}

export function publicRun(row: RunRow) {
  return {
    id: row.id,
    seed: row.seed,
    seed_date: row.seed_date,
    score: row.score,
    duration_ms: row.duration_ms,
    version: row.version,
    handle: row.handle,
    flagged: row.flagged === 1,
    flag_reason: row.flag_reason,
    received_at: row.received_at,
  };
}
