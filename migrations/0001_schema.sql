-- Schema for the HOA issues board.
-- Homes are a house number plus a street. Emails, when sign-in is on, are stored as hashes.

CREATE TABLE IF NOT EXISTS issues (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'approved' CHECK (status IN ('pending', 'approved', 'hidden')),
  is_example INTEGER NOT NULL DEFAULT 0,
  source_note TEXT NOT NULL DEFAULT '',
  suggested_by TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS homes (
  home_key TEXT PRIMARY KEY,
  house_number TEXT NOT NULL,
  street TEXT NOT NULL,
  is_other INTEGER NOT NULL DEFAULT 0,
  review_status TEXT NOT NULL DEFAULT 'ok' CHECK (review_status IN ('ok', 'pending', 'rejected')),
  first_seen TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS votes (
  issue_id INTEGER NOT NULL REFERENCES issues(id) ON DELETE CASCADE,
  home_key TEXT NOT NULL REFERENCES homes(home_key),
  value INTEGER NOT NULL CHECK (value IN (1, -1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (issue_id, home_key)
);

-- Rate limits. key_hash is a salted hash of an IP or an email. The raw value is never stored.
CREATE TABLE IF NOT EXISTS rate_limits (
  key_hash TEXT NOT NULL,
  bucket INTEGER NOT NULL,
  action TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (key_hash, bucket, action)
);

-- One home can have several emails. The email itself is not stored, only a salted hash.
CREATE TABLE IF NOT EXISTS member_emails (
  email_hash TEXT PRIMARY KEY,
  home_key TEXT REFERENCES homes(home_key),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS email_codes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email_hash TEXT NOT NULL,
  code_hash TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  used INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  email_hash TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_votes_home ON votes(home_key);
CREATE INDEX IF NOT EXISTS idx_issues_status ON issues(status);
CREATE INDEX IF NOT EXISTS idx_email_codes_lookup ON email_codes(email_hash, used, id);
CREATE INDEX IF NOT EXISTS idx_sessions_email ON sessions(email_hash);
