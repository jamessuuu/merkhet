-- merkhet backend: initial schema.
-- runs        every accepted submission (idempotent by nonce; flagged rows stay off the board)
-- rate_limits fixed-window counters keyed by scope + key + window start

CREATE TABLE IF NOT EXISTS runs (
  id            TEXT PRIMARY KEY,
  nonce         TEXT NOT NULL UNIQUE,
  seed          INTEGER NOT NULL,
  seed_date     TEXT NOT NULL,
  score         INTEGER NOT NULL,
  duration_ms   INTEGER NOT NULL,
  version       TEXT NOT NULL,
  client_id     TEXT NOT NULL,
  handle        TEXT NOT NULL DEFAULT 'anon',
  payload_hash  TEXT NOT NULL,
  flagged       INTEGER NOT NULL DEFAULT 0,
  flag_reason   TEXT,
  ip_hash       TEXT NOT NULL,
  received_at   TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_runs_board ON runs (seed, flagged, score DESC, duration_ms ASC, received_at ASC);
CREATE INDEX IF NOT EXISTS idx_runs_client_seed ON runs (client_id, seed);

CREATE TABLE IF NOT EXISTS rate_limits (
  bucket        TEXT PRIMARY KEY,
  count         INTEGER NOT NULL DEFAULT 0,
  window_start  INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_rate_limits_window ON rate_limits (window_start);
