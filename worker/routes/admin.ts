import { Hono } from 'hono';
import type { AppEnv, AssetRow, Role, UserRow } from '../lib/db';
import { requireRole, ROLES } from '../middleware/rbac';
import { publishAsset } from '../services/scanner';
import { logAudit } from '../lib/audit';

const admin = new Hono<AppEnv>();

// Tout le module exige modérateur minimum ; rôles + audit exigent admin
admin.use('*', requireRole('moderator'));

// File de modération : fichiers signalés / en attente de décision
admin.get('/moderation', async (c) => {
  const rows = await c.env.DB.prepare(
    `SELECT a.*, u.username AS uploader_name,
            s.vt_verdict, s.positives, s.total_engines, s.vt_permalink, s.scanned_at
     FROM assets a
     JOIN users u ON u.id = a.uploader_id
     LEFT JOIN scan_results s ON s.id = (
       SELECT id FROM scan_results WHERE asset_id = a.id ORDER BY scanned_at DESC LIMIT 1
     )
     WHERE a.status IN ('flagged', 'scan_unknown', 'pending_review')
     ORDER BY a.created_at ASC`
  ).all();
  return c.json({ queue: rows.results });
});

admin.post('/assets/:id/approve', async (c) => {
  const user = c.get('user')!;
  const asset = await c.env.DB.prepare(
    `SELECT * FROM assets WHERE id = ? AND status IN ('flagged', 'scan_unknown', 'pending_review', 'clean')`
  )
    .bind(c.req.param('id'))
    .first<AssetRow>();
  if (!asset) return c.json({ error: 'Asset introuvable ou déjà traité' }, 404);

  await publishAsset(c.env, asset);
  await logAudit(c.env.DB, user.id, 'asset_approve', 'asset', asset.id, { title: asset.title });
  return c.json({ ok: true });
});

admin.post('/assets/:id/reject', async (c) => {
  const user = c.get('user')!;
  const body = await c.req.json<{ reason?: string }>().catch(() => ({ reason: undefined }));
  const asset = await c.env.DB.prepare(`SELECT * FROM assets WHERE id = ? AND status != 'rejected'`)
    .bind(c.req.param('id'))
    .first<AssetRow>();
  if (!asset) return c.json({ error: 'Asset introuvable ou déjà rejeté' }, 404);

  await c.env.BUCKET.delete(asset.r2_key);
  await c.env.DB.prepare(`UPDATE assets SET status = 'rejected' WHERE id = ?`).bind(asset.id).run();
  await logAudit(c.env.DB, user.id, 'asset_reject', 'asset', asset.id, {
    title: asset.title,
    reason: body.reason ?? null,
  });
  return c.json({ ok: true });
});

// --- Gestion des utilisateurs ---

admin.get('/users', async (c) => {
  const { q, role } = c.req.query();
  const page = Math.max(1, parseInt(c.req.query('page') ?? '1', 10) || 1);
  const where: string[] = ['1=1'];
  const binds: unknown[] = [];
  if (q) {
    binds.push(`%${q.replace(/[%_]/g, '')}%`);
    where.push(`(username LIKE ?${binds.length} OR display_name LIKE ?${binds.length} OR email LIKE ?${binds.length})`);
  }
  if (role && ROLES.includes(role as Role)) {
    binds.push(role);
    where.push(`role = ?${binds.length}`);
  }
  binds.push(50, (page - 1) * 50);
  const rows = await c.env.DB.prepare(
    `SELECT id, username, display_name, email, discord_id, discord_avatar, role, banned_at, ban_reason, created_at
     FROM users WHERE ${where.join(' AND ')} ORDER BY created_at DESC
     LIMIT ?${binds.length - 1} OFFSET ?${binds.length}`
  )
    .bind(...binds)
    .all();
  return c.json({ users: rows.results, page });
});

admin.post('/users/:id/ban', async (c) => {
  const actor = c.get('user')!;
  const targetId = c.req.param('id');
  if (targetId === actor.id) return c.json({ error: 'Impossible de se bannir soi-même' }, 400);
  const body = await c.req.json<{ reason?: string }>().catch(() => ({ reason: undefined }));

  const target = await c.env.DB.prepare(`SELECT * FROM users WHERE id = ?`).bind(targetId).first<UserRow>();
  if (!target) return c.json({ error: 'Utilisateur introuvable' }, 404);
  if (target.role === 'admin') return c.json({ error: 'Impossible de bannir un admin' }, 403);

  await c.env.DB.batch([
    c.env.DB.prepare(`UPDATE users SET banned_at = datetime('now'), ban_reason = ? WHERE id = ?`).bind(
      body.reason ?? null,
      targetId
    ),
    // Révocation immédiate de toutes ses sessions
    c.env.DB.prepare(`DELETE FROM sessions WHERE user_id = ?`).bind(targetId),
  ]);
  await logAudit(c.env.DB, actor.id, 'ban', 'user', targetId, { reason: body.reason ?? null });
  return c.json({ ok: true });
});

admin.post('/users/:id/unban', async (c) => {
  const actor = c.get('user')!;
  const targetId = c.req.param('id');
  await c.env.DB.prepare(`UPDATE users SET banned_at = NULL, ban_reason = NULL WHERE id = ?`)
    .bind(targetId)
    .run();
  await logAudit(c.env.DB, actor.id, 'unban', 'user', targetId);
  return c.json({ ok: true });
});

admin.post('/users/:id/role', requireRole('admin'), async (c) => {
  const actor = c.get('user')!;
  const targetId = c.req.param('id');
  if (targetId === actor.id) return c.json({ error: 'Impossible de modifier son propre rôle' }, 400);

  const body = await c.req.json<{ role?: string }>().catch(() => null);
  if (!body?.role || !ROLES.includes(body.role as Role)) return c.json({ error: 'Rôle invalide' }, 400);

  const target = await c.env.DB.prepare(`SELECT role FROM users WHERE id = ?`)
    .bind(targetId)
    .first<{ role: Role }>();
  if (!target) return c.json({ error: 'Utilisateur introuvable' }, 404);

  await c.env.DB.prepare(`UPDATE users SET role = ? WHERE id = ?`).bind(body.role, targetId).run();
  await logAudit(c.env.DB, actor.id, 'role_change', 'user', targetId, {
    from: target.role,
    to: body.role,
  });
  return c.json({ ok: true });
});

admin.get('/audit', requireRole('admin'), async (c) => {
  const page = Math.max(1, parseInt(c.req.query('page') ?? '1', 10) || 1);
  const rows = await c.env.DB.prepare(
    `SELECT l.*, u.username AS actor_name FROM audit_log l
     JOIN users u ON u.id = l.actor_id
     ORDER BY l.created_at DESC LIMIT 50 OFFSET ?`
  )
    .bind((page - 1) * 50)
    .all();
  return c.json({ entries: rows.results, page });
});

export default admin;
