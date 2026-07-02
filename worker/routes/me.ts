import { Hono } from 'hono';
import type { AppEnv } from '../lib/db';

const me = new Hono<AppEnv>();

me.get('/', (c) => {
  const user = c.get('user');
  if (!user) return c.json({ user: null });
  return c.json({
    user: {
      id: user.id,
      username: user.username,
      display_name: user.display_name,
      email: user.email,
      discord_linked: user.discord_id !== null,
      discord_avatar: user.discord_avatar,
      role: user.role,
      created_at: user.created_at,
    },
  });
});

export default me;
