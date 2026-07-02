import { Hono } from 'hono';
import type { AppEnv, AssetRow, ScanResultRow } from '../lib/db';
import { requireAuth } from '../middleware/session';
import { hasRole } from '../middleware/rbac';
import { checkRateLimit } from '../middleware/ratelimit';
import { checkFile, titleFromFilename, MAX_FILE_BYTES } from '../services/filecheck';
import { logAudit } from '../lib/audit';

const assets = new Hono<AppEnv>();

const PAGE_SIZE = 20;
const CATEGORIES = ['blueprint', 'schematic', 'litematic', 'kubejs', 'other'];

function assetView(a: AssetRow & { uploader_name?: string; tags?: string }, scan?: ScanResultRow | null) {
  return {
    id: a.id,
    title: a.title,
    description: a.description,
    category: a.category,
    filename: a.filename,
    size_bytes: a.size_bytes,
    sha256: a.sha256,
    status: a.status,
    download_count: a.download_count,
    created_at: a.created_at,
    published_at: a.published_at,
    uploader: a.uploader_name ?? null,
    tags: a.tags ? a.tags.split(',') : [],
    scan: scan
      ? {
          verdict: scan.vt_verdict,
          positives: scan.positives,
          total_engines: scan.total_engines,
          permalink: scan.vt_permalink,
          scanned_at: scan.scanned_at,
        }
      : null,
  };
}

// Liste : assets publiés + ses propres uploads en attente
assets.get('/', requireAuth, async (c) => {
  const user = c.get('user')!;
  const { category, tag, q } = c.req.query();
  const page = Math.max(1, parseInt(c.req.query('page') ?? '1', 10) || 1);
  const pageSize = Math.min(100, Math.max(1, parseInt(c.req.query('pageSize') ?? String(PAGE_SIZE), 10) || PAGE_SIZE));

  const where: string[] = [`(a.status = 'published' OR a.uploader_id = ?1)`];
  const binds: unknown[] = [user.id];
  if (category && CATEGORIES.includes(category)) {
    binds.push(category);
    where.push(`a.category = ?${binds.length}`);
  }
  if (q) {
    binds.push(`%${q.replace(/[%_]/g, '')}%`);
    where.push(`(a.title LIKE ?${binds.length} OR a.description LIKE ?${binds.length})`);
  }
  if (tag) {
    binds.push(tag);
    where.push(`a.id IN (SELECT asset_id FROM asset_tags WHERE tag = ?${binds.length})`);
  }
  binds.push(pageSize, (page - 1) * pageSize);

  const rows = await c.env.DB.prepare(
    `SELECT a.*, u.username AS uploader_name,
            (SELECT group_concat(tag) FROM asset_tags t WHERE t.asset_id = a.id) AS tags
     FROM assets a JOIN users u ON u.id = a.uploader_id
     WHERE ${where.join(' AND ')}
     ORDER BY COALESCE(a.published_at, a.created_at) DESC
     LIMIT ?${binds.length - 1} OFFSET ?${binds.length}`
  )
    .bind(...binds)
    .all<AssetRow & { uploader_name: string; tags: string }>();

  return c.json({ assets: rows.results.map((a) => assetView(a)), page, pageSize });
});

assets.get('/:id', requireAuth, async (c) => {
  const user = c.get('user')!;
  const row = await c.env.DB.prepare(
    `SELECT a.*, u.username AS uploader_name,
            (SELECT group_concat(tag) FROM asset_tags t WHERE t.asset_id = a.id) AS tags
     FROM assets a JOIN users u ON u.id = a.uploader_id WHERE a.id = ?`
  )
    .bind(c.req.param('id'))
    .first<AssetRow & { uploader_name: string; tags: string }>();

  if (!row) return c.json({ error: 'Asset introuvable' }, 404);
  const isStaff = hasRole(user.role, 'moderator');
  if (row.status !== 'published' && row.uploader_id !== user.id && !isStaff)
    return c.json({ error: 'Asset introuvable' }, 404);

  const scan =
    row.uploader_id === user.id || isStaff
      ? await c.env.DB.prepare(
          `SELECT * FROM scan_results WHERE asset_id = ? ORDER BY scanned_at DESC LIMIT 1`
        )
          .bind(row.id)
          .first<ScanResultRow>()
      : null;

  return c.json({ asset: assetView(row, scan) });
});

// Upload : multipart (file + title + description + category auto + tags)
// Limite haute pour permettre les imports en masse (ex : bibliothèque Axiom existante).
// À rabaisser une fois les gros imports terminés si l'abus devient un problème.
const UPLOAD_RATE_LIMIT = 3000;

assets.post('/', requireAuth, async (c) => {
  const user = c.get('user')!;
  if (!(await checkRateLimit(c.env.DB, `upload:${user.id}`, UPLOAD_RATE_LIMIT, 3600)))
    return c.json({ error: `Limite d'upload atteinte (${UPLOAD_RATE_LIMIT}/heure)` }, 429);

  const contentLength = parseInt(c.req.header('content-length') ?? '0', 10);
  if (contentLength > MAX_FILE_BYTES + 64 * 1024)
    return c.json({ error: 'Fichier trop volumineux (max 30 Mo)' }, 413);

  const form = await c.req.formData().catch(() => null);
  if (!form) return c.json({ error: 'Formulaire multipart attendu' }, 400);

  const file = form.get('file');
  const rawTitle = String(form.get('title') ?? '').trim();
  const description = String(form.get('description') ?? '').trim().slice(0, 2000);
  const rawTags = String(form.get('tags') ?? '');

  if (!(file instanceof File)) return c.json({ error: 'Fichier manquant' }, 400);
  if (rawTitle.length > 100) return c.json({ error: 'Titre trop long (100 caractères max)' }, 400);
  if (rawTitle.length > 0 && rawTitle.length < 3)
    return c.json({ error: 'Titre trop court (3 caractères minimum)' }, 400);
  // Pas de titre fourni -> dérivé du nom du fichier (import en masse)
  const title = rawTitle || titleFromFilename(file.name);

  const buffer = await file.arrayBuffer();
  const header = new Uint8Array(buffer.slice(0, 4096));
  const check = checkFile(file.name, buffer.byteLength, header);
  if (!check.ok) return c.json({ error: check.error }, 400);

  const digest = await crypto.subtle.digest('SHA-256', buffer);
  const sha256 = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');

  const id = crypto.randomUUID();
  const r2Key = `quarantine/${id}`;
  await c.env.BUCKET.put(r2Key, buffer, {
    httpMetadata: { contentType: 'application/octet-stream' },
    customMetadata: { sha256, uploader: user.id, filename: check.safeFilename! },
  });

  const tags = [
    ...new Set(
      rawTags
        .split(',')
        .map((t) => t.trim().toLowerCase().slice(0, 30))
        .filter((t) => /^[\w -]{2,30}$/.test(t))
    ),
  ].slice(0, 8);

  const statements = [
    c.env.DB.prepare(
      `INSERT INTO assets (id, uploader_id, title, description, category, filename, size_bytes, sha256, r2_key)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(id, user.id, title, description, check.category, check.safeFilename, buffer.byteLength, sha256, r2Key),
    c.env.DB.prepare(`INSERT INTO scan_jobs (id, asset_id) VALUES (?, ?)`).bind(crypto.randomUUID(), id),
    ...tags.map((t) =>
      c.env.DB.prepare(`INSERT INTO asset_tags (asset_id, tag) VALUES (?, ?)`).bind(id, t)
    ),
  ];
  await c.env.DB.batch(statements);

  return c.json({ id, status: 'scanning_pending' }, 201);
});

assets.delete('/:id', requireAuth, async (c) => {
  const user = c.get('user')!;
  const asset = await c.env.DB.prepare(`SELECT * FROM assets WHERE id = ?`)
    .bind(c.req.param('id'))
    .first<AssetRow>();
  if (!asset) return c.json({ error: 'Asset introuvable' }, 404);

  const isStaff = hasRole(user.role, 'moderator');
  if (asset.uploader_id !== user.id && !isStaff)
    return c.json({ error: 'Permissions insuffisantes' }, 403);

  await c.env.BUCKET.delete(asset.r2_key);
  await c.env.DB.prepare(`DELETE FROM assets WHERE id = ?`).bind(asset.id).run();
  if (isStaff && asset.uploader_id !== user.id) {
    await logAudit(c.env.DB, user.id, 'asset_delete', 'asset', asset.id, { title: asset.title });
  }
  return c.json({ ok: true });
});

export default assets;
