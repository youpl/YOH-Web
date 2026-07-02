// Lecture des GitHub Releases de YOH-Client, avec cache KV (TTL 10 min).

const CACHE_KEY = 'gh:releases';
const CACHE_TTL_SECONDS = 600;

export interface Release {
  tag: string;
  name: string;
  body: string;
  prerelease: boolean;
  published_at: string;
  html_url: string;
  assets: { name: string; size: number; download_count: number; url: string }[];
}

interface GitHubRelease {
  tag_name: string;
  name: string | null;
  body: string | null;
  draft: boolean;
  prerelease: boolean;
  published_at: string;
  html_url: string;
  assets: { name: string; size: number; download_count: number; browser_download_url: string }[];
}

export async function getReleases(env: Env): Promise<{ releases: Release[]; cached: boolean }> {
  const cached = await env.CACHE.get<Release[]>(CACHE_KEY, 'json');
  if (cached) return { releases: cached, cached: true };

  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'YOH-Web',
  };
  if (env.GITHUB_TOKEN) headers.Authorization = `Bearer ${env.GITHUB_TOKEN}`;

  const res = await fetch(
    `https://api.github.com/repos/${env.GITHUB_REPO}/releases?per_page=20`,
    { headers }
  );
  if (!res.ok) throw new Error(`GitHub API: ${res.status}`);
  const raw = await res.json<GitHubRelease[]>();

  const releases: Release[] = raw
    .filter((r) => !r.draft)
    .map((r) => ({
      tag: r.tag_name,
      name: r.name ?? r.tag_name,
      body: r.body ?? '',
      prerelease: r.prerelease,
      published_at: r.published_at,
      html_url: r.html_url,
      assets: r.assets.map((a) => ({
        name: a.name,
        size: a.size,
        download_count: a.download_count,
        url: a.browser_download_url,
      })),
    }));

  await env.CACHE.put(CACHE_KEY, JSON.stringify(releases), { expirationTtl: CACHE_TTL_SECONDS });
  return { releases, cached: false };
}
