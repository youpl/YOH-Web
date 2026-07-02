export type Role = 'admin' | 'moderator' | 'developer' | 'builder' | 'member';

export type AssetStatus =
  | 'scanning_pending'
  | 'scanning'
  | 'clean'
  | 'pending_review'
  | 'flagged'
  | 'scan_unknown'
  | 'published'
  | 'rejected';

export type AssetCategory = 'blueprint' | 'schematic' | 'litematic' | 'kubejs' | 'other';

export interface UserRow {
  id: string;
  username: string;
  display_name: string;
  email: string | null;
  password_hash: string | null;
  discord_id: string | null;
  discord_avatar: string | null;
  role: Role;
  banned_at: string | null;
  ban_reason: string | null;
  created_at: string;
}

export interface AssetRow {
  id: string;
  uploader_id: string;
  title: string;
  description: string;
  category: AssetCategory;
  filename: string;
  size_bytes: number;
  sha256: string;
  r2_key: string;
  status: AssetStatus;
  download_count: number;
  created_at: string;
  published_at: string | null;
}

export interface ScanJobRow {
  id: string;
  asset_id: string;
  state: 'pending' | 'awaiting_analysis' | 'done' | 'error';
  vt_analysis_id: string | null;
  attempts: number;
  next_attempt_at: string;
  last_error: string | null;
}

export interface ScanResultRow {
  id: string;
  asset_id: string;
  sha256: string;
  vt_verdict: 'clean' | 'suspicious' | 'malicious' | 'unknown';
  positives: number;
  total_engines: number;
  vt_permalink: string | null;
  scanned_at: string;
}

/** Utilisateur exposé aux clients (jamais de password_hash / email d'autrui). */
export function publicUser(u: UserRow) {
  return {
    id: u.id,
    username: u.username,
    display_name: u.display_name,
    discord_avatar: u.discord_avatar,
    role: u.role,
    banned: u.banned_at !== null,
    created_at: u.created_at,
  };
}

export type AppEnv = {
  Bindings: Env;
  Variables: {
    user: UserRow | null;
    sessionId: string | null;
  };
};
