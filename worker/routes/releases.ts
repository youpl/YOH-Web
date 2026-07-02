import { Hono } from 'hono';
import type { AppEnv } from '../lib/db';
import { getReleases } from '../services/github';

const releases = new Hono<AppEnv>();

releases.get('/', async (c) => {
  try {
    const { releases: list, cached } = await getReleases(c.env);
    c.header('X-Cache', cached ? 'HIT' : 'MISS');
    return c.json({ releases: list });
  } catch (err) {
    console.log(JSON.stringify({ event: 'releases_error', error: String(err) }));
    return c.json({ error: 'Impossible de récupérer les mises à jour pour le moment' }, 502);
  }
});

export default releases;
