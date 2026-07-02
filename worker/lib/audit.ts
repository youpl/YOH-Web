export async function logAudit(
  db: D1Database,
  actorId: string,
  action: string,
  targetType: string,
  targetId: string,
  details?: Record<string, unknown>
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO audit_log (id, actor_id, action, target_type, target_id, details_json)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .bind(
      crypto.randomUUID(),
      actorId,
      action,
      targetType,
      targetId,
      details ? JSON.stringify(details) : null
    )
    .run();
}
