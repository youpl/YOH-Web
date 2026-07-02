// Secrets (wrangler secret put / .dev.vars) — absents du type Env généré par `wrangler types`
interface Env {
  VT_API_KEY: string;
  DISCORD_CLIENT_SECRET: string;
  GITHUB_TOKEN?: string;
}
