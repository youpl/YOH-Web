import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { apiPost, ApiError } from '../api/client';

const OAUTH_ERRORS: Record<string, string> = {
  oauth_state: 'Session OAuth expirée, réessayez.',
  oauth_failed: 'Échec de la connexion Discord.',
  banned: 'Ce compte est banni.',
};

export default function Login() {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [form, setForm] = useState({ username: '', email: '', password: '' });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const queryClient = useQueryClient();
  const [params] = useSearchParams();
  const oauthError = params.get('error');

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (mode === 'register') {
        await apiPost('/api/auth/register', form);
      } else {
        await apiPost('/api/auth/login', { login: form.email || form.username, password: form.password });
      }
      await queryClient.invalidateQueries({ queryKey: ['me'] });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Erreur inattendue');
    } finally {
      setBusy(false);
    }
  }

  const input =
    'w-full rounded-md border border-mc-border bg-mc-dark px-3 py-2 text-sm text-white placeholder-gray-500 focus:border-mc-green focus:outline-none';

  return (
    <div className="mx-auto max-w-sm">
      <div className="rounded-xl border border-mc-border bg-mc-panel p-6">
        <h1 className="text-xl font-bold text-white">
          {mode === 'login' ? 'Connexion' : 'Créer un compte'}
        </h1>

        <a
          href="/api/auth/discord"
          className="mt-4 flex w-full items-center justify-center gap-2 rounded-md bg-[#5865F2] px-4 py-2.5 font-semibold text-white hover:brightness-110"
        >
          Continuer avec Discord
        </a>

        <div className="my-4 flex items-center gap-3 text-xs text-gray-500">
          <div className="h-px flex-1 bg-mc-border" /> ou <div className="h-px flex-1 bg-mc-border" />
        </div>

        <form onSubmit={submit} className="space-y-3">
          {mode === 'register' && (
            <input
              className={input}
              placeholder="Nom d'utilisateur"
              value={form.username}
              onChange={(e) => setForm({ ...form, username: e.target.value })}
              required
            />
          )}
          <input
            className={input}
            type={mode === 'register' ? 'email' : 'text'}
            placeholder={mode === 'register' ? 'Email' : 'Email ou pseudo'}
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            required
          />
          <input
            className={input}
            type="password"
            placeholder="Mot de passe"
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
            required
            minLength={8}
          />
          {(error || (oauthError && OAUTH_ERRORS[oauthError])) && (
            <p className="text-sm text-red-400">{error ?? OAUTH_ERRORS[oauthError!]}</p>
          )}
          <button
            disabled={busy}
            className="w-full rounded-md bg-mc-green px-4 py-2.5 font-semibold text-black hover:brightness-110 disabled:opacity-50"
          >
            {busy ? '…' : mode === 'login' ? 'Se connecter' : "S'inscrire"}
          </button>
        </form>

        <button
          onClick={() => setMode(mode === 'login' ? 'register' : 'login')}
          className="mt-4 w-full text-center text-sm text-gray-400 hover:text-white"
        >
          {mode === 'login' ? 'Pas de compte ? Créer un compte' : 'Déjà un compte ? Se connecter'}
        </button>
      </div>
    </div>
  );
}
