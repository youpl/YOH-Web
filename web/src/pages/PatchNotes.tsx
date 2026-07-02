import { useQuery } from '@tanstack/react-query';
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import { apiGet, type Release } from '../api/client';

function formatSize(bytes: number): string {
  if (bytes > 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} Mo`;
  return `${(bytes / 1024).toFixed(0)} Ko`;
}

function ReleaseCard({ release }: { release: Release }) {
  const html = DOMPurify.sanitize(marked.parse(release.body, { async: false }));
  return (
    <article className="rounded-xl border border-mc-border bg-mc-panel p-6">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-xl font-bold text-white">{release.name}</h2>
        <span className="rounded bg-mc-green/15 px-2 py-0.5 text-xs font-semibold text-mc-green">
          {release.tag}
        </span>
        {release.prerelease && (
          <span className="rounded bg-yellow-500/15 px-2 py-0.5 text-xs font-semibold text-yellow-400">
            Pré-release
          </span>
        )}
        <span className="ml-auto text-sm text-gray-500">
          {new Date(release.published_at).toLocaleDateString('fr-FR')}
        </span>
      </div>
      <div
        className="prose-headings:text-white prose-a:text-mc-green mt-4 max-w-none text-sm leading-relaxed text-gray-300 [&_a]:text-mc-green [&_code]:rounded [&_code]:bg-black/40 [&_code]:px-1 [&_h1]:text-lg [&_h1]:font-bold [&_h1]:text-white [&_h2]:text-base [&_h2]:font-bold [&_h2]:text-white [&_h3]:font-semibold [&_h3]:text-white [&_li]:ml-5 [&_li]:list-disc [&_p]:my-2"
        dangerouslySetInnerHTML={{ __html: html }}
      />
      {release.assets.length > 0 && (
        <div className="mt-4 space-y-1 border-t border-mc-border pt-3">
          {release.assets.map((a) => (
            <a
              key={a.name}
              href={a.url}
              className="flex items-center justify-between rounded px-2 py-1.5 text-sm text-mc-green hover:bg-white/5"
            >
              <span>⬇ {a.name}</span>
              <span className="text-xs text-gray-500">
                {formatSize(a.size)} · {a.download_count} téléchargements
              </span>
            </a>
          ))}
        </div>
      )}
    </article>
  );
}

export default function PatchNotes() {
  const { data, isLoading, error } = useQuery({
    queryKey: ['releases'],
    queryFn: () => apiGet<{ releases: Release[] }>('/api/releases'),
  });

  if (isLoading) return <p className="text-gray-400">Chargement des mises à jour…</p>;
  if (error) return <p className="text-red-400">Impossible de charger les mises à jour.</p>;

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-white">Mises à jour du client</h1>
      {data?.releases.length === 0 && <p className="text-gray-400">Aucune release publiée.</p>}
      {data?.releases.map((r) => <ReleaseCard key={r.tag} release={r} />)}
    </div>
  );
}
