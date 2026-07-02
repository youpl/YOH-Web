import { Hono } from 'hono';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import type { AppEnv, UserRow } from '../lib/db';
import { createSession, destroySession } from '../middleware/session';
import { checkRateLimit } from '../middleware/ratelimit';
import { hashPassword, verifyPassword } from '../services/password';
import { discordAuthorizeUrl, discordAvatarUrl, exchangeDiscordCode } from '../services/discord';

const auth = new Hono<AppEnv>();

const USERNAME_RE = /^[\w-]{3,24}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function clientIp(c: { req: { header: (h: string) => string | undefined } }): string {
  return c.req.header('cf-connecting-ip') ?? 'unknown';
}

auth.post('/register', async (c) => {
  if (!(await checkRateLimit(c.env.DB, `register:${clientIp(c)}`, 5, 3600)))
    return c.json({ error: 'Trop de tentatives, réessayez plus tard' }, 429);

  const body = await c.req.json<{ username?: string; email?: string; password?: string }>().catch(() => null);
  if (!body) return c.json({ error: 'Requête invalide' }, 400);
  const { username, email, password } = body;

  if (!username || !USERNAME_RE.test(username))
    return c.json({ error: "Nom d'utilisateur invalide (3-24 caractères alphanumériques, - ou _)" }, 400);
  if (!email || !EMAIL_RE.test(email)) return c.json({ error: 'Email invalide' }, 400);
  if (!password || password.length < 8)
    return c.json({ error: 'Mot de passe trop court (8 caractères minimum)' }, 400);

  const existing = await c.env.DB.prepare(
    `SELECT id FROM users WHERE username = ? OR email = ?`
  )
    .bind(username, email)
    .first();
  if (existing) return c.json({ error: "Nom d'utilisateur ou email déjà utilisé" }, 409);

  const id = crypto.randomUUID();
  await c.env.DB.prepare(
    `INSERT INTO users (id, username, display_name, email, password_hash) VALUES (?, ?, ?, ?, ?)`
  )
    .bind(id, username, username, email, await hashPassword(password))
    .run();

  await createSession(c, id);
  return c.json({ ok: true }, 201);
});

auth.post('/login', async (c) => {
  if (!(await checkRateLimit(c.env.DB, `login:${clientIp(c)}`, 10, 900)))
    return c.json({ error: 'Trop de tentatives, réessayez plus tard' }, 429);

  const body = await c.req.json<{ login?: string; password?: string }>().catch(() => null);
  if (!body?.login || !body.password) return c.json({ error: 'Identifiants requis' }, 400);

  const user = await c.env.DB.prepare(
    `SELECT * FROM users WHERE (email = ? OR username = ?) AND password_hash IS NOT NULL`
  )
    .bind(body.login, body.login)
    .first<UserRow>();

  if (!user || !user.password_hash || !(await verifyPassword(body.password, user.password_hash)))
    return c.json({ error: 'Identifiants incorrects' }, 401);
  if (user.banned_at) return c.json({ error: `Compte banni : ${user.ban_reason ?? 'sans motif'}` }, 403);

  await createSession(c, user.id);
  return c.json({ ok: true });
});

auth.post('/logout', async (c) => {
  await destroySession(c);
  return c.json({ ok: true });
});

// --- OAuth Discord ---

auth.get('/discord', (c) => {
  const state = crypto.randomUUID();
  setCookie(c, 'oauth_state', state, {
    httpOnly: true,
    secure: true,
    sameSite: 'Lax',
    path: '/api/auth',
    maxAge: 600,
  });
  return c.redirect(discordAuthorizeUrl(c.env, state));
});

auth.get('/discord/callback', async (c) => {
  const { code, state } = c.req.query();
  const cookieState = getCookie(c, 'oauth_state');
  deleteCookie(c, 'oauth_state', { path: '/api/auth' });
  if (!code || !state || state !== cookieState) return c.redirect('/login?error=oauth_state');

  const discordUser = await exchangeDiscordCode(c.env, code);
  if (!discordUser) return c.redirect('/login?error=oauth_failed');

  let user = await c.env.DB.prepare(`SELECT * FROM users WHERE discord_id = ?`)
    .bind(discordUser.id)
    .first<UserRow>();

  if (!user && discordUser.email && discordUser.verified) {
    // Liaison à un compte email existant (email vérifié côté Discord uniquement)
    const byEmail = await c.env.DB.prepare(`SELECT * FROM users WHERE email = ?`)
      .bind(discordUser.email)
      .first<UserRow>();
    if (byEmail) {
      await c.env.DB.prepare(`UPDATE users SET discord_id = ?, discord_avatar = ? WHERE id = ?`)
        .bind(discordUser.id, discordAvatarUrl(discordUser), byEmail.id)
        .run();
      user = byEmail;
    }
  }

  if (!user) {
    // Création : username unique dérivé du pseudo Discord
    const base = (discordUser.username || 'joueur').replace(/[^\w-]/g, '').slice(0, 20) || 'joueur';
    let username = base;
    for (let i = 0; i < 5; i++) {
      const taken = await c.env.DB.prepare(`SELECT id FROM users WHERE username = ?`).bind(username).first();
      if (!taken) break;
      username = `${base}${Math.floor(Math.random() * 10000)}`;
    }
    const id = crypto.randomUUID();
    await c.env.DB.prepare(
      `INSERT INTO users (id, username, display_name, email, discord_id, discord_avatar)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
      .bind(
        id,
        username,
        discordUser.global_name ?? discordUser.username,
        discordUser.verified ? discordUser.email : null,
        discordUser.id,
        discordAvatarUrl(discordUser)
      )
      .run();
    user = await c.env.DB.prepare(`SELECT * FROM users WHERE id = ?`).bind(id).first<UserRow>();
  }

  if (!user) return c.redirect('/login?error=oauth_failed');
  if (user.banned_at) return c.redirect('/login?error=banned');

  await createSession(c, user.id);
  return c.redirect('/');
});

export default auth;
