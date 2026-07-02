-- Jetons d'API personnels (pour le client Java, sans cookie de navigateur).
-- Pas d'expiration glissante : un jeton reste valide jusqu'à révocation explicite.
CREATE TABLE api_tokens (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  label TEXT NOT NULL DEFAULT 'Client YOH',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  last_used_at TEXT
);
CREATE INDEX idx_api_tokens_user ON api_tokens(user_id);
