import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiGet, apiPost, type AdminUser, type Role } from '../../api/client';
import RoleBadge from '../../components/RoleBadge';

const ROLES: Role[] = ['admin', 'moderator', 'developer', 'builder', 'member'];

export default function Users({ isAdmin }: { isAdmin: boolean }) {
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ['admin-users', search],
    queryFn: () => apiGet<{ users: AdminUser[] }>(`/api/admin/users?q=${encodeURIComponent(search)}`),
  });

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ['admin-users'] });

  const ban = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason?: string }) =>
      apiPost(`/api/admin/users/${id}/ban`, { reason }),
    onSuccess: invalidate,
  });
  const unban = useMutation({
    mutationFn: (id: string) => apiPost(`/api/admin/users/${id}/unban`),
    onSuccess: invalidate,
  });
  const setRole = useMutation({
    mutationFn: ({ id, role }: { id: string; role: Role }) =>
      apiPost(`/api/admin/users/${id}/role`, { role }),
    onSuccess: invalidate,
  });

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-white">Gestion des utilisateurs</h1>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          setSearch(q);
        }}
        className="flex max-w-md gap-2"
      >
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Rechercher (pseudo, email)…"
          className="flex-1 rounded-md border border-mc-border bg-mc-panel px-3 py-2 text-sm text-white placeholder-gray-500 focus:border-mc-green focus:outline-none"
        />
        <button className="rounded-md border border-mc-border px-4 py-2 text-sm text-gray-200 hover:bg-white/5">
          Rechercher
        </button>
      </form>

      {isLoading && <p className="text-gray-400">Chargement…</p>}

      <div className="overflow-x-auto rounded-xl border border-mc-border">
        <table className="w-full bg-mc-panel text-sm">
          <thead>
            <tr className="border-b border-mc-border text-left text-xs uppercase text-gray-500">
              <th className="px-4 py-3">Utilisateur</th>
              <th className="px-4 py-3">Email</th>
              <th className="px-4 py-3">Rôle</th>
              <th className="px-4 py-3">Statut</th>
              <th className="px-4 py-3">Inscrit le</th>
              <th className="px-4 py-3">Actions</th>
            </tr>
          </thead>
          <tbody>
            {data?.users.map((u) => (
              <tr key={u.id} className="border-b border-mc-border/50">
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2">
                    {u.discord_avatar && <img src={u.discord_avatar} alt="" className="h-6 w-6 rounded-full" />}
                    <div>
                      <div className="font-medium text-white">{u.display_name}</div>
                      <div className="text-xs text-gray-500">@{u.username}</div>
                    </div>
                  </div>
                </td>
                <td className="px-4 py-3 text-gray-400">{u.email ?? '—'}</td>
                <td className="px-4 py-3">
                  {isAdmin ? (
                    <select
                      value={u.role}
                      onChange={(e) => setRole.mutate({ id: u.id, role: e.target.value as Role })}
                      className="rounded border border-mc-border bg-mc-dark px-2 py-1 text-xs text-white"
                    >
                      {ROLES.map((r) => (
                        <option key={r} value={r}>{r}</option>
                      ))}
                    </select>
                  ) : (
                    <RoleBadge role={u.role} />
                  )}
                </td>
                <td className="px-4 py-3">
                  {u.banned_at ? (
                    <span className="text-xs text-red-400" title={u.ban_reason ?? ''}>Banni</span>
                  ) : (
                    <span className="text-xs text-mc-green">Actif</span>
                  )}
                </td>
                <td className="px-4 py-3 text-xs text-gray-500">
                  {new Date(u.created_at).toLocaleDateString('fr-FR')}
                </td>
                <td className="px-4 py-3">
                  {u.banned_at ? (
                    <button
                      onClick={() => unban.mutate(u.id)}
                      className="rounded border border-mc-border px-2 py-1 text-xs text-gray-200 hover:bg-white/5"
                    >
                      Débannir
                    </button>
                  ) : (
                    u.role !== 'admin' && (
                      <button
                        onClick={() => {
                          const reason = prompt('Motif du ban :') ?? undefined;
                          ban.mutate({ id: u.id, reason });
                        }}
                        className="rounded border border-red-500/40 px-2 py-1 text-xs text-red-400 hover:bg-red-500/10"
                      >
                        Bannir
                      </button>
                    )
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
