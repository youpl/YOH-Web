import type { Context, MiddlewareHandler } from 'hono';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import type { AppEnv, UserRow } from '../lib/db';

const COOKIE_NAME = 'yoh_session';
const SESSION_DAYS = 30;
// Renouvellement glissant : on prolonge quand il reste moins de 15 jours
const RENEW_THRESHOLD_MS = 15 * 24 * 3600 * 1000;

async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function randomToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function createSession(c: Context<AppEnv>, userId: string): Promise<void> {
  const token = randomToken();
  const tokenHash = await sha256Hex(token);
  const expires = new Date(Date.now() + SESSION_DAYS * 24 * 3600 * 1000);
  await c.env.DB.prepare(
    `INSERT INTO sessions (id, user_id, token_hash, expires_at, user_agent, ip)
     VALUES (?, ?, ?, ?, ?, ?)`
  )
    .bind(
      crypto.randomUUID(),
      userId,
      tokenHash,
      expires.toISOString(),
      c.req.header('user-agent') ?? null,
      c.req.header('cf-connecting-ip') ?? null
    )
    .run();
  setCookie(c, COOKIE_NAME, token, {
    httpOnly: true,
    secure: true,
    sameSite: 'Lax',
    path: '/',
    expires,
  });
}

export async function destroySession(c: Context<AppEnv>): Promise<void> {
  const token = getCookie(c, COOKIE_NAME);
  if (token) {
    const tokenHash = await sha256Hex(token);
    await c.env.DB.prepare(`DELETE FROM sessions WHERE token_hash = ?`).bind(tokenHash).run();
  }
  deleteCookie(c, COOKIE_NAME, { path: '/' });
}

/**
 * Charge l'utilisateur depuis le cookie de session (ou null).
 * Les sessions expirées et les utilisateurs bannis sont rejetés immédiatement.
 */
export const sessionMiddleware: MiddlewareHandler<AppEnv> = async (c, next) => {
  c.set('user', null);
  c.set('sessionId', null);
  const token = getCookie(c, COOKIE_NAME);
  if (token) {
    const tokenHash = await sha256Hex(token);
    const row = await c.env.DB.prepare(
      `SELECT s.id AS session_id, s.expires_at, u.*
       FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`
    )
      .bind(tokenHash)
      .first<UserRow & { session_id: string; expires_at: string }>();

    if (row) {
      const expiresAt = new Date(row.expires_at).getTime();
      if (expiresAt < Date.now() || row.banned_at !== null) {
        await c.env.DB.prepare(`DELETE FROM sessions WHERE id = ?`).bind(row.session_id).run();
        deleteCookie(c, COOKIE_NAME, { path: '/' });
      } else {
        const { session_id, expires_at, ...user } = row;
        c.set('user', user as UserRow);
        c.set('sessionId', session_id);
        if (expiresAt - Date.now() < RENEW_THRESHOLD_MS) {
          const newExpires = new Date(Date.now() + SESSION_DAYS * 24 * 3600 * 1000);
          c.executionCtx.waitUntil(
            c.env.DB.prepare(`UPDATE sessions SET expires_at = ? WHERE id = ?`)
              .bind(newExpires.toISOString(), session_id)
              .run()
          );
          setCookie(c, COOKIE_NAME, token, {
            httpOnly: true,
            secure: true,
            sameSite: 'Lax',
            path: '/',
            expires: newExpires,
          });
        }
      }
    }
  }
  await next();
};

/** Bloque les requêtes non authentifiées. */
export const requireAuth: MiddlewareHandler<AppEnv> = async (c, next) => {
  if (!c.get('user')) return c.json({ error: 'Authentification requise' }, 401);
  await next();
};
