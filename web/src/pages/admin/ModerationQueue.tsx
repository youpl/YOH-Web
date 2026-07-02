import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiGet, apiPost } from '../../api/client';
import ScanStatusBadge from '../../components/ScanStatusBadge';

interface QueueItem {
  id: string;
  title: string;
  filename: string;
  category: string;
  size_bytes: number;
  sha256: string;
  status: string;
  created_at: string;
  uploader_name: string;
  vt_verdict: string | null;
  positives: number | null;
  total_engines: number | null;
  vt_permalink: string | null;
}

export default function ModerationQueue() {
  const queryClient = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ['moderation'],
    queryFn: () => apiGet<{ queue: QueueItem[] }>('/api/admin/moderation'),
    refetchInterval: 30_000,
  });

  const decide = useMutation({
    mutationFn: ({ id, action, reason }: { id: string; action: 'approve' | 'reject'; reason?: string }) =>
      apiPost(`/api/admin/assets/${id}/${action}`, action === 'reject' ? { reason } : undefined),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['moderation'] }),
  });

  if (isLoading) return <p className="text-gray-400">Chargement…</p>;

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-white">File de modération</h1>
      {data?.queue.length === 0 && (
        <p className="text-gray-400">✅ Aucun fichier en attente de validation.</p>
      )}
      <div className="space-y-3">
        {data?.queue.map((item) => (
          <div key={item.id} className="rounded-xl border border-mc-border bg-mc-panel p-4">
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="font-semibold text-white">{item.title}</h2>
              <ScanStatusBadge status={item.status} />
              <span className="text-sm text-gray-500">par {item.uploader_name}</span>
              <span className="ml-auto text-xs text-gray-500">
                {new Date(item.created_at).toLocaleString('fr-FR')}
              </span>
            </div>
            <div className="mt-2 flex flex-wrap gap-4 text-sm text-gray-400">
              <span>{item.filename}</span>
              <span>{item.category}</span>
              <span>{(item.size_bytes / 1024).toFixed(0)} Ko</span>
              {item.vt_verdict && (
                <span className={item.vt_verdict === 'clean' ? 'text-mc-green' : 'text-orange-400'}>
                  VirusTotal : {item.positives}/{item.total_engines} détections ({item.vt_verdict})
                </span>
              )}
              {item.vt_permalink && (
                <a href={item.vt_permalink} target="_blank" rel="noreferrer" className="text-mc-green underline">
                  Rapport ↗
                </a>
              )}
            </div>
            <div className="mt-3 flex gap-2">
              <a
                href={`/download/${item.id}`}
                className="rounded-md border border-mc-border px-3 py-1.5 text-sm text-gray-200 hover:bg-white/5"
              >
                Examiner le fichier
              </a>
              <button
                onClick={() => decide.mutate({ id: item.id, action: 'approve' })}
                disabled={decide.isPending}
                className="rounded-md bg-mc-green px-3 py-1.5 text-sm font-semibold text-black hover:brightness-110 disabled:opacity-50"
              >
                ✓ Approuver et publier
              </button>
              <button
                onClick={() => {
                  const reason = prompt('Motif du rejet (optionnel) :') ?? undefined;
                  decide.mutate({ id: item.id, action: 'reject', reason });
                }}
                disabled={decide.isPending}
                className="rounded-md border border-red-500/40 px-3 py-1.5 text-sm font-semibold text-red-400 hover:bg-red-500/10 disabled:opacity-50"
              >
                ✗ Rejeter
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
