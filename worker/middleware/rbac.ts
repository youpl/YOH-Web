import type { MiddlewareHandler } from 'hono';
import type { AppEnv, Role } from '../lib/db';

// Hiérarchie : member < builder < developer < moderator < admin
const ROLE_RANK: Record<Role, number> = {
  member: 0,
  builder: 1,
  developer: 2,
  moderator: 3,
  admin: 4,
};

export function hasRole(userRole: Role, minRole: Role): boolean {
  return ROLE_RANK[userRole] >= ROLE_RANK[minRole];
}

export function requireRole(minRole: Role): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const user = c.get('user');
    if (!user) return c.json({ error: 'Authentification requise' }, 401);
    if (!hasRole(user.role, minRole)) return c.json({ error: 'Permissions insuffisantes' }, 403);
    await next();
  };
}

export const ROLES: Role[] = ['admin', 'moderator', 'developer', 'builder', 'member'];
