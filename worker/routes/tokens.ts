import { Hono } from 'hono';
import type { AppEnv } from '../lib/db';
import { requireAuth } from '../middleware/session';
import { sha256Hex, randomToken } from '../lib/crypto';

const tokens = new Hono<AppEnv>();
tokens.use('*', requireAuth);

const MAX_TOKENS_PER_USER = 10;

tokens.get('/', async (c) => {
  const user = c.get('user')!;
  const rows = await c.env.DB.prepare(
    `SELECT id, label, created_at, last_used_at FROM api_tokens WHERE user_id = ? ORDER BY created_at DESC`
  )
    .bind(user.id)
    .all();
  return c.json({ tokens: rows.results });
});

tokens.post('/', async (c) => {
  const user = c.get('user')!;
  const count = await c.env.DB.prepare(`SELECT COUNT(*) AS n FROM api_tokens WHERE user_id = ?`)
    .bind(user.id)
    .first<{ n: number }>();
  if ((count?.n ?? 0) >= MAX_TOKENS_PER_USER)
    return c.json({ error: `Limite de ${MAX_TOKENS_PER_USER} jetons atteinte` }, 429);

  const body = await c.req.json<{ label?: string }>().catch(() => ({ label: undefined }));
  const label = (body.label ?? '').trim().slice(0, 60) || 'Client YOH';

  const token = randomToken();
  const tokenHash = await sha256Hex(token);
  const id = crypto.randomUUID();
  await c.env.DB.prepare(`INSERT INTO api_tokens (id, user_id, token_hash, label) VALUES (?, ?, ?, ?)`)
    .bind(id, user.id, tokenHash, label)
    .run();

  // Le jeton en clair n'est renvoyé qu'une seule fois — seul son hash est conservé.
  return c.json({ id, label, token }, 201);
});

tokens.delete('/:id', async (c) => {
  const user = c.get('user')!;
  const result = await c.env.DB.prepare(`DELETE FROM api_tokens WHERE id = ? AND user_id = ?`)
    .bind(c.req.param('id'), user.id)
    .run();
  if (result.meta.changes === 0) return c.json({ error: 'Jeton introuvable' }, 404);
  return c.json({ ok: true });
});

export default tokens;
