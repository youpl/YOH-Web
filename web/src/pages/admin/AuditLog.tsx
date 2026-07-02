import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiGet } from '../../api/client';

interface AuditEntry {
  id: string;
  actor_name: string;
  action: string;
  target_type: string;
  target_id: string;
  details_json: string | null;
  created_at: string;
}

const ACTION_LABELS: Record<string, string> = {
  role_change: 'Changement de rôle',
  ban: 'Bannissement',
  unban: 'Débannissement',
  asset_approve: 'Asset approuvé',
  asset_reject: 'Asset rejeté',
  asset_delete: 'Asset supprimé',
};

export default function AuditLog() {
  const [page, setPage] = useState(1);
  const { data, isLoading } = useQuery({
    queryKey: ['audit', page],
    queryFn: () => apiGet<{ entries: AuditEntry[] }>(`/api/admin/audit?page=${page}`),
  });

  if (isLoading) return <p className="text-gray-400">Chargement…</p>;

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-white">Journal d'audit</h1>
      <div className="overflow-x-auto rounded-xl border border-mc-border">
        <table className="w-full bg-mc-panel text-sm">
          <thead>
            <tr className="border-b border-mc-border text-left text-xs uppercase text-gray-500">
              <th className="px-4 py-3">Date</th>
              <th className="px-4 py-3">Staff</th>
              <th className="px-4 py-3">Action</th>
              <th className="px-4 py-3">Cible</th>
              <th className="px-4 py-3">Détails</th>
            </tr>
          </thead>
          <tbody>
            {data?.entries.map((e) => (
              <tr key={e.id} className="border-b border-mc-border/50">
                <td className="px-4 py-3 text-xs text-gray-500">
                  {new Date(e.created_at).toLocaleString('fr-FR')}
                </td>
                <td className="px-4 py-3 text-white">{e.actor_name}</td>
                <td className="px-4 py-3 text-gray-300">{ACTION_LABELS[e.action] ?? e.action}</td>
                <td className="px-4 py-3 text-xs text-gray-500">
                  {e.target_type} · {e.target_id.slice(0, 8)}
                </td>
                <td className="max-w-xs truncate px-4 py-3 font-mono text-xs text-gray-500">
                  {e.details_json ?? '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex justify-center gap-2">
        {page > 1 && (
          <button onClick={() => setPage(page - 1)} className="rounded border border-mc-border px-3 py-1 text-sm text-gray-300 hover:bg-white/5">
            ← Précédent
          </button>
        )}
        {(data?.entries.length ?? 0) === 50 && (
          <button onClick={() => setPage(page + 1)} className="rounded border border-mc-border px-3 py-1 text-sm text-gray-300 hover:bg-white/5">
            Suivant →
          </button>
        )}
      </div>
    </div>
  );
}
