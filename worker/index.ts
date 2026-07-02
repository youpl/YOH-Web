import { Hono } from 'hono';
import type { AppEnv, AssetRow } from './lib/db';
import { sessionMiddleware, requireAuth } from './middleware/session';
import { hasRole } from './middleware/rbac';
import { runScanCycle } from './services/scanner';
import auth from './routes/auth';
import me from './routes/me';
import releases from './routes/releases';
import assets from './routes/assets';
import admin from './routes/admin';
import tokens from './routes/tokens';

const app = new Hono<AppEnv>();

// En-têtes de sécurité sur toutes les réponses du Worker
app.use('*', async (c, next) => {
  await next();
  c.header('X-Content-Type-Options', 'nosniff');
  c.header('X-Frame-Options', 'DENY');
  c.header('Referrer-Policy', 'same-origin');
});

app.use('*', sessionMiddleware);

app.onError((err, c) => {
  console.log(JSON.stringify({ event: 'unhandled_error', path: c.req.path, error: String(err) }));
  return c.json({ error: 'Erreur interne' }, 500);
});

app.route('/api/auth', auth);
app.route('/api/me', me);
app.route('/api/releases', releases);
app.route('/api/assets', assets);
app.route('/api/admin', admin);
app.route('/api/tokens', tokens);

// Téléchargement : authentifié, fichier publié (ou visible par l'uploader/le staff)
app.get('/download/:id', requireAuth, async (c) => {
  const user = c.get('user')!;
  const asset = await c.env.DB.prepare(`SELECT * FROM assets WHERE id = ?`)
    .bind(c.req.param('id'))
    .first<AssetRow>();
  if (!asset) return c.json({ error: 'Fichier introuvable' }, 404);

  const canAccess =
    asset.status === 'published' || asset.uploader_id === user.id || hasRole(user.role, 'moderator');
  if (!canAccess) return c.json({ error: 'Fichier introuvable' }, 404);

  const obj = await c.env.BUCKET.get(asset.r2_key);
  if (!obj) return c.json({ error: 'Fichier indisponible' }, 404);

  if (asset.status === 'published') {
    c.executionCtx.waitUntil(
      c.env.DB.prepare(`UPDATE assets SET download_count = download_count + 1 WHERE id = ?`)
        .bind(asset.id)
        .run()
    );
  }

  return new Response(obj.body, {
    headers: {
      'Content-Type': 'application/octet-stream',
      'Content-Length': String(asset.size_bytes),
      'Content-Disposition': `attachment; filename="${asset.filename}"`,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, no-store',
    },
  });
});

app.notFound((c) => {
  if (c.req.path.startsWith('/api/')) return c.json({ error: 'Route inconnue' }, 404);
  // Les autres chemins sont servis par les static assets (SPA)
  return c.env.ASSETS.fetch(c.req.raw);
});

export default {
  fetch: app.fetch,
  async scheduled(_controller, env, ctx) {
    ctx.waitUntil(runScanCycle(env));
  },
} satisfies ExportedHandler<Env>;
