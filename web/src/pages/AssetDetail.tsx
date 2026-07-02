import { useNavigate, useParams } from 'react-router-dom';
import { useQuery, useMutation } from '@tanstack/react-query';
import { apiGet, apiDelete, type Asset, type Me } from '../api/client';
import ScanStatusBadge from '../components/ScanStatusBadge';

const SCANNING_STATUSES = ['scanning_pending', 'scanning'];

export default function AssetDetail({ me }: { me: Me }) {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const { data, isLoading, error } = useQuery({
    queryKey: ['asset', id],
    queryFn: () => apiGet<{ asset: Asset }>(`/api/assets/${id}`),
    // Polling tant que le scan est en cours
    refetchInterval: (query) =>
      SCANNING_STATUSES.includes(query.state.data?.asset.status ?? '') ? 5000 : false,
  });

  const del = useMutation({
    mutationFn: () => apiDelete(`/api/assets/${id}`),
    onSuccess: () => navigate('/library'),
  });

  if (isLoading) return <p className="text-gray-400">Chargement…</p>;
  if (error || !data) return <p className="text-red-400">Asset introuvable.</p>;

  const a = data.asset;
  const isStaff = me.role === 'moderator' || me.role === 'admin';
  const isOwner = a.uploader === me.username;
  const canDownload = a.status === 'published' || isOwner || isStaff;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="rounded-xl border border-mc-border bg-mc-panel p-6">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-bold text-white">{a.title}</h1>
          <ScanStatusBadge status={a.status} />
        </div>
        <p className="mt-3 whitespace-pre-wrap text-gray-300">{a.description || 'Aucune description.'}</p>

        <dl className="mt-6 grid grid-cols-2 gap-3 text-sm md:grid-cols-4">
          <div><dt className="text-gray-500">Catégorie</dt><dd className="text-white">{a.category}</dd></div>
          <div><dt className="text-gray-500">Fichier</dt><dd className="break-all text-white">{a.filename}</dd></div>
          <div><dt className="text-gray-500">Taille</dt><dd className="text-white">{(a.size_bytes / 1024).toFixed(0)} Ko</dd></div>
          <div><dt className="text-gray-500">Téléchargements</dt><dd className="text-white">{a.download_count}</dd></div>
          <div><dt className="text-gray-500">Auteur</dt><dd className="text-white">{a.uploader}</dd></div>
          <div><dt className="text-gray-500">Ajouté le</dt><dd className="text-white">{new Date(a.created_at).toLocaleDateString('fr-FR')}</dd></div>
          <div className="col-span-2"><dt className="text-gray-500">SHA-256</dt><dd className="break-all font-mono text-xs text-gray-400">{a.sha256}</dd></div>
        </dl>

        {a.tags.length > 0 && (
          <div className="mt-4 flex flex-wrap gap-2">
            {a.tags.map((t) => (
              <span key={t} className="rounded bg-white/5 px-2 py-0.5 text-xs text-gray-300">#{t}</span>
            ))}
          </div>
        )}

        {a.scan && (
          <div className="mt-4 rounded-lg border border-mc-border bg-mc-dark p-3 text-sm">
            <span className="text-gray-400">Analyse VirusTotal : </span>
            <span className={a.scan.verdict === 'clean' ? 'text-mc-green' : 'text-orange-400'}>
              {a.scan.positives}/{a.scan.total_engines} détections
            </span>
            {a.scan.permalink && (
              <a href={a.scan.permalink} target="_blank" rel="noreferrer" className="ml-2 text-mc-green underline">
                Rapport complet ↗
              </a>
            )}
          </div>
        )}

        <div className="mt-6 flex gap-3">
          {canDownload && a.status !== 'rejected' && (
            <a
              href={`/download/${a.id}`}
              className="rounded-md bg-mc-green px-5 py-2.5 font-semibold text-black hover:brightness-110"
            >
              ⬇ Télécharger
            </a>
          )}
          {(isOwner || isStaff) && (
            <button
              onClick={() => {
                if (confirm('Supprimer définitivement ce fichier ?')) del.mutate();
              }}
              className="rounded-md border border-red-500/40 px-5 py-2.5 font-semibold text-red-400 hover:bg-red-500/10"
            >
              Supprimer
            </button>
          )}
        </div>

        {SCANNING_STATUSES.includes(a.status) && (
          <p className="mt-4 text-sm text-yellow-400">
            ⏳ Analyse antivirus en cours — le fichier sera publié automatiquement s'il est sain.
          </p>
        )}
        {(a.status === 'flagged' || a.status === 'scan_unknown') && (
          <p className="mt-4 text-sm text-orange-400">
            ⚠ Ce fichier attend une validation manuelle par le staff avant publication.
          </p>
        )}
      </div>
    </div>
  );
}
