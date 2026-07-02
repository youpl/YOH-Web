// OAuth Discord (scopes: identify email)

const AUTHORIZE_URL = 'https://discord.com/oauth2/authorize';
const TOKEN_URL = 'https://discord.com/api/oauth2/token';
const USER_URL = 'https://discord.com/api/users/@me';

export interface DiscordUser {
  id: string;
  username: string;
  global_name: string | null;
  avatar: string | null;
  email: string | null;
  verified: boolean;
}

export function discordRedirectUri(siteUrl: string): string {
  return `${siteUrl}/api/auth/discord/callback`;
}

export function discordAuthorizeUrl(env: Env, state: string): string {
  const params = new URLSearchParams({
    client_id: env.DISCORD_CLIENT_ID,
    redirect_uri: discordRedirectUri(env.SITE_URL),
    response_type: 'code',
    scope: 'identify email',
    state,
  });
  return `${AUTHORIZE_URL}?${params}`;
}

export async function exchangeDiscordCode(env: Env, code: string): Promise<DiscordUser | null> {
  const tokenRes = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: env.DISCORD_CLIENT_ID,
      client_secret: env.DISCORD_CLIENT_SECRET,
      grant_type: 'authorization_code',
      code,
      redirect_uri: discordRedirectUri(env.SITE_URL),
    }),
  });
  if (!tokenRes.ok) {
    console.log(JSON.stringify({ event: 'discord_token_exchange_failed', status: tokenRes.status, body: await tokenRes.text() }));
    return null;
  }
  const token = await tokenRes.json<{ access_token: string }>();

  const userRes = await fetch(USER_URL, {
    headers: { Authorization: `Bearer ${token.access_token}` },
  });
  if (!userRes.ok) {
    console.log(JSON.stringify({ event: 'discord_user_fetch_failed', status: userRes.status }));
    return null;
  }
  return userRes.json<DiscordUser>();
}

export function discordAvatarUrl(user: DiscordUser): string | null {
  if (!user.avatar) return null;
  return `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.png?size=128`;
}
