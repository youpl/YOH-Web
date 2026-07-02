# YOH-Web

Portail de gestion pour [YOH-Client](https://github.com/MamyVentouse/YOH-Client) — client Minecraft 1.8.9 dédié aux builders, modérateurs et développeurs.

## Fonctionnalités

- **Mises à jour** — lit les GitHub Releases de YOH-Client et affiche les patch notes (markdown) avec liens de téléchargement. Cache KV 10 min.
- **Librairie de builds sécurisée** — upload/téléchargement de blueprints Axiom (`.bp`), schematics (`.schematic`/`.schem`), litematica (`.litematic`), scripts KubeJS (`.js`) et structures (`.nbt`). Chaque fichier est mis en quarantaine puis analysé par **VirusTotal** avant publication :
  - fichier sain → publié automatiquement (ou validation staff si `REQUIRE_STAFF_APPROVAL=true`)
  - fichier suspect/inconnu → file de modération staff
  - fichier malveillant (≥ 3 détections) → rejet automatique + suppression
- **Panel admin** — file de modération, gestion des rôles (`admin` > `moderator` > `developer` > `builder` > `member`), bans (révocation de session immédiate), journal d'audit.
- **Auth** — Discord OAuth (principal) + comptes email/mot de passe (PBKDF2), sessions cookie HttpOnly stockées en D1.

## Stack

Cloudflare Workers (Hono) · D1 (SQLite) · R2 (fichiers) · KV (cache) · cron trigger (pipeline de scan) · React + Vite + Tailwind (SPA servie en static assets).

## Développement local

```bash
npm install
npx wrangler d1 migrations apply DB --local
cp .dev.vars.example .dev.vars     # renseigner VT_API_KEY et DISCORD_CLIENT_SECRET
npm run dev                        # build web + wrangler dev --test-scheduled sur :8787
```

- Déclencher le cron de scan manuellement : `curl "http://localhost:8787/cdn-cgi/handler/scheduled?cron=*+*+*+*+*"`
- Frontend avec hot-reload : `npm run dev:web` (proxy vers :8787)
- Typecheck : `npm run check` (worker) et `npm run check -w web`

## Déploiement

1. Créer les ressources et reporter les IDs dans `wrangler.jsonc` :
   ```bash
   npx wrangler d1 create yoh-web
   npx wrangler r2 bucket create yoh-assets
   npx wrangler kv namespace create CACHE
   ```
2. Renseigner `DISCORD_CLIENT_ID` et `SITE_URL` (domaine de prod) dans `wrangler.jsonc`.
3. Secrets :
   ```bash
   npx wrangler secret put VT_API_KEY
   npx wrangler secret put DISCORD_CLIENT_SECRET
   npx wrangler secret put GITHUB_TOKEN   # optionnel
   ```
4. Migrations + déploiement :
   ```bash
   npm run db:migrate:remote
   npm run deploy
   ```
5. Dans le [portail développeur Discord](https://discord.com/developers/applications) : ajouter la redirection OAuth `https://<domaine>/api/auth/discord/callback`.
6. Promouvoir le premier admin :
   ```bash
   npx wrangler d1 execute DB --remote --command "UPDATE users SET role='admin' WHERE username='<pseudo>'"
   ```

## Pipeline de scan (VirusTotal, tier gratuit)

Le cron (chaque minute) traite au plus 4 appels API/min et 480/jour :

```
upload → quarantine/ (R2) → recherche par hash SHA-256 (les fichiers connus = 1 appel)
       → si inconnu : upload VT → polling de l'analyse
       → clean → copie vers public/ + publication
       → suspect → file de modération · malveillant → rejet + suppression
```

Les fichiers dédupliqués (même SHA-256 déjà jugé sain < 30 jours) sont publiés sans appel VT.
