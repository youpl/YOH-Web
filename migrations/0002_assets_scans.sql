-- Librairie d'assets + pipeline de scan VirusTotal
CREATE TABLE assets (
  id TEXT PRIMARY KEY,
  uploader_id TEXT NOT NULL REFERENCES users(id),
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL
    CHECK (category IN ('blueprint', 'schematic', 'litematic', 'kubejs', 'other')),
  filename TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  sha256 TEXT NOT NULL,
  r2_key TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'scanning_pending'
    CHECK (status IN ('scanning_pending', 'scanning', 'clean', 'pending_review',
                      'flagged', 'scan_unknown', 'published', 'rejected')),
  download_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  published_at TEXT
);
CREATE INDEX idx_assets_status ON assets(status);
CREATE INDEX idx_assets_category_status ON assets(category, status);
CREATE INDEX idx_assets_sha256 ON assets(sha256);
CREATE INDEX idx_assets_uploader ON assets(uploader_id);

CREATE TABLE asset_tags (
  asset_id TEXT NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
  tag TEXT NOT NULL COLLATE NOCASE,
  PRIMARY KEY (asset_id, tag)
);
CREATE INDEX idx_asset_tags_tag ON asset_tags(tag);

-- File d'attente traitée par le cron (scanner.ts)
CREATE TABLE scan_jobs (
  id TEXT PRIMARY KEY,
  asset_id TEXT NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
  state TEXT NOT NULL DEFAULT 'pending'
    CHECK (state IN ('pending', 'awaiting_analysis', 'done', 'error')),
  vt_analysis_id TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  next_attempt_at TEXT NOT NULL DEFAULT (datetime('now')),
  last_error TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_scan_jobs_due ON scan_jobs(state, next_attempt_at);

CREATE TABLE scan_results (
  id TEXT PRIMARY KEY,
  asset_id TEXT NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
  sha256 TEXT NOT NULL,
  vt_verdict TEXT NOT NULL
    CHECK (vt_verdict IN ('clean', 'suspicious', 'malicious', 'unknown')),
  positives INTEGER NOT NULL DEFAULT 0,
  total_engines INTEGER NOT NULL DEFAULT 0,
  vt_permalink TEXT,
  raw_stats_json TEXT,
  scanned_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_scan_results_sha256 ON scan_results(sha256, scanned_at);

-- Budget quotidien VirusTotal (500 requêtes/jour sur le tier gratuit)
CREATE TABLE vt_quota (
  day TEXT PRIMARY KEY,
  requests_used INTEGER NOT NULL DEFAULT 0
);
