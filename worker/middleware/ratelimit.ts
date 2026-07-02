// Rate limiting à fenêtre fixe, stocké en D1 (compatible plan gratuit).

export async function checkRateLimit(
  db: D1Database,
  key: string,
  limit: number,
  windowSeconds: number
): Promise<boolean> {
  const now = Date.now();
  const row = await db
    .prepare(`SELECT count, window_start FROM rate_limits WHERE key = ?`)
    .bind(key)
    .first<{ count: number; window_start: string }>();

  if (!row || now - new Date(row.window_start).getTime() > windowSeconds * 1000) {
    await db
      .prepare(
        `INSERT INTO rate_limits (key, count, window_start) VALUES (?, 1, ?)
         ON CONFLICT(key) DO UPDATE SET count = 1, window_start = excluded.window_start`
      )
      .bind(key, new Date(now).toISOString())
      .run();
    return true;
  }

  if (row.count >= limit) return false;

  await db.prepare(`UPDATE rate_limits SET count = count + 1 WHERE key = ?`).bind(key).run();
  return true;
}
