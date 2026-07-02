import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiGet, apiPost, apiDelete, ApiError, type Me } from '../api/client';
import RoleBadge from '../components/RoleBadge';

interface ApiToken {
  id: string;
  label: string;
  created_at: string;
  last_used_at: string | null;
}

export default function Account({ me }: { me: Me }) {
  const queryClient = useQueryClient();
  const [label, setLabel] = useState('');
  const [newToken, setNewToken] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ['tokens'],
    queryFn: () => apiGet<{ tokens: ApiToken[] }>('/api/tokens'),
  });

  const create = useMutation({
    mutationFn: () => apiPost<{ id: string; label: string; token: string }>('/api/tokens', { label }),
    onSuccess: (res) => {
      setNewToken(res.token);
      setLabel('');
      queryClient.invalidateQueries({ queryKey: ['tokens'] });
    },
  });

  const revoke = useMutation({
    mutationFn: (id: string) => apiDelete(`/api/tokens/${id}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['tokens'] }),
  });

  async function copyToken() {
    if (!newToken) return;
    await navigator.clipboard.writeText(newToken);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  const input =
    'w-full rounded-md border border-mc-border bg-mc-dark px-3 py-2 text-sm text-white placeholder-gray-500 focus:border-mc-green focus:outline-none';

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div className="rounded-xl border border-mc-border bg-mc-panel p-6">
        <h1 className="text-2xl font-bold text-white">Mon compte</h1>
        <div className="mt-4 flex items-center gap-3">
          {me.discord_avatar && <img src={me.discord_avatar} alt="" className="h-12 w-12 rounded-full" />}
          <div>
            <div className="font-semibold text-white">{me.display_name}</div>
            <div className="text-sm text-gray-500">@{me.username}</div>
          </div>
          <RoleBadge role={me.role} />
        </div>
        <dl className="mt-4 grid grid-cols-2 gap-2 text-sm">
          <div><dt className="text-gray-500">Email</dt><dd className="text-white">{me.email ?? '—'}</dd></div>
          <div><dt className="text-gray-500">Discord</dt><dd className="text-white">{me.discord_linked ? 'Lié' : 'Non lié'}</dd></div>
        </dl>
      </div>

      <div className="rounded-xl border border-mc-border bg-mc-panel p-6">
        <h2 className="text-lg font-bold text-white">Jetons d'API — client YOH</h2>
        <p className="mt-1 text-sm text-gray-400">
          Génère un jeton pour connecter le launcher YOH-Client à la librairie (Réglages → URL du site +
          jeton). Colle-le une seule fois : il n'est affiché qu'à sa création.
        </p>

        {newToken && (
          <div className="mt-4 rounded-lg border border-mc-green/40 bg-mc-green/10 p-4">
            <p className="text-sm font-semibold text-mc-green">
              Copie ce jeton maintenant — il ne sera plus jamais affiché.
            </p>
            <div className="mt-2 flex items-center gap-2">
              <code className="flex-1 overflow-x-auto rounded bg-black/40 px-2 py-1.5 text-xs text-gray-200">
                {newToken}
              </code>
              <button
                onClick={copyToken}
                className="shrink-0 rounded-md bg-mc-green px-3 py-1.5 text-xs font-semibold text-black hover:brightness-110"
              >
                {copied ? '✓ Copié' : 'Copier'}
              </button>
            </div>
            <button
              onClick={() => setNewToken(null)}
              className="mt-2 text-xs text-gray-400 hover:text-white"
            >
              J'ai copié le jeton, fermer
            </button>
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            create.mutate();
          }}
          className="mt-4 flex gap-2"
        >
          <input
            className={input}
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="Nom du jeton (ex : PC principal)"
            maxLength={60}
          />
          <button
            disabled={create.isPending}
            className="shrink-0 rounded-md bg-mc-green px-4 py-2 text-sm font-semibold text-black hover:brightness-110 disabled:opacity-50"
          >
            Générer
          </button>
        </form>
        {create.error && (
          <p className="mt-2 text-sm text-red-400">
            {create.error instanceof ApiError ? create.error.message : 'Erreur inattendue'}
          </p>
        )}

        {isLoading ? (
          <p className="mt-4 text-sm text-gray-400">Chargement…</p>
        ) : (data?.tokens.length ?? 0) === 0 ? (
          <p className="mt-4 text-sm text-gray-400">Aucun jeton actif.</p>
        ) : (
          <div className="mt-4 space-y-2">
            {data?.tokens.map((t) => (
              <div key={t.id} className="flex items-center justify-between rounded-md border border-mc-border px-3 py-2 text-sm">
                <div>
                  <div className="text-white">{t.label}</div>
                  <div className="text-xs text-gray-500">
                    Créé le {new Date(t.created_at).toLocaleDateString('fr-FR')}
                    {t.last_used_at && ` · dernière utilisation le ${new Date(t.last_used_at).toLocaleDateString('fr-FR')}`}
                  </div>
                </div>
                <button
                  onClick={() => revoke.mutate(t.id)}
                  disabled={revoke.isPending}
                  className="rounded border border-red-500/40 px-2 py-1 text-xs text-red-400 hover:bg-red-500/10 disabled:opacity-50"
                >
                  Révoquer
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
