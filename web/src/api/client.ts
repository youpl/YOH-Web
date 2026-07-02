export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function handle<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, (data as { error?: string }).error ?? `Erreur ${res.status}`);
  return data as T;
}

export function apiGet<T>(path: string): Promise<T> {
  return fetch(path, { credentials: 'same-origin' }).then((r) => handle<T>(r));
}

export function apiPost<T>(path: string, body?: unknown): Promise<T> {
  return fetch(path, {
    method: 'POST',
    credentials: 'same-origin',
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  }).then((r) => handle<T>(r));
}

export function apiUpload<T>(path: string, form: FormData): Promise<T> {
  return fetch(path, { method: 'POST', credentials: 'same-origin', body: form }).then((r) => handle<T>(r));
}

export function apiDelete<T>(path: string): Promise<T> {
  return fetch(path, { method: 'DELETE', credentials: 'same-origin' }).then((r) => handle<T>(r));
}

// --- Types partagés avec l'API ---

export type Role = 'admin' | 'moderator' | 'developer' | 'builder' | 'member';

export interface Me {
  id: string;
  username: string;
  display_name: string;
  email: string | null;
  discord_linked: boolean;
  discord_avatar: string | null;
  role: Role;
  created_at: string;
}

export interface Release {
  tag: string;
  name: string;
  body: string;
  prerelease: boolean;
  published_at: string;
  html_url: string;
  assets: { name: string; size: number; download_count: number; url: string }[];
}

export interface Asset {
  id: string;
  title: string;
  description: string;
  category: string;
  filename: string;
  size_bytes: number;
  sha256: string;
  status: string;
  download_count: number;
  created_at: string;
  published_at: string | null;
  uploader: string | null;
  tags: string[];
  scan: {
    verdict: string;
    positives: number;
    total_engines: number;
    permalink: string | null;
    scanned_at: string;
  } | null;
}

export interface AdminUser {
  id: string;
  username: string;
  display_name: string;
  email: string | null;
  discord_id: string | null;
  discord_avatar: string | null;
  role: Role;
  banned_at: string | null;
  ban_reason: string | null;
  created_at: string;
}
