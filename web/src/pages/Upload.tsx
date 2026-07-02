import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiUpload, ApiError } from '../api/client';

const MAX_MB = 30;

export default function Upload() {
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [tags, setTags] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!file) return;
    setError(null);
    setBusy(true);
    try {
      const form = new FormData();
      form.append('file', file);
      form.append('title', title);
      form.append('description', description);
      form.append('tags', tags);
      const res = await apiUpload<{ id: string }>('/api/assets', form);
      navigate(`/library/${res.id}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Erreur inattendue');
      setBusy(false);
    }
  }

  const input =
    'w-full rounded-md border border-mc-border bg-mc-dark px-3 py-2 text-sm text-white placeholder-gray-500 focus:border-mc-green focus:outline-none';

  return (
    <div className="mx-auto max-w-xl">
      <h1 className="text-2xl font-bold text-white">Partager un fichier</h1>
      <p className="mt-2 text-sm text-gray-400">
        Formats acceptés : <code>.bp</code> (Axiom), <code>.schematic</code>, <code>.schem</code>,{' '}
        <code>.litematic</code>, <code>.js</code> (KubeJS), <code>.nbt</code> — {MAX_MB} Mo max.
        Chaque fichier est analysé par VirusTotal avant publication.
      </p>

      <form onSubmit={submit} className="mt-6 space-y-4 rounded-xl border border-mc-border bg-mc-panel p-6">
        <div>
          <label className="mb-1 block text-sm text-gray-300">Fichier</label>
          <input
            type="file"
            accept=".bp,.schematic,.schem,.litematic,.js,.nbt"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            required
            className="w-full text-sm text-gray-300 file:mr-3 file:rounded-md file:border-0 file:bg-mc-green file:px-4 file:py-2 file:font-semibold file:text-black"
          />
          {file && file.size > MAX_MB * 1024 * 1024 && (
            <p className="mt-1 text-sm text-red-400">Fichier trop volumineux ({MAX_MB} Mo max)</p>
          )}
        </div>
        <div>
          <label className="mb-1 block text-sm text-gray-300">Titre</label>
          <input className={input} value={title} onChange={(e) => setTitle(e.target.value)} required minLength={3} maxLength={100} />
        </div>
        <div>
          <label className="mb-1 block text-sm text-gray-300">Description</label>
          <textarea className={`${input} h-28 resize-y`} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={2000} />
        </div>
        <div>
          <label className="mb-1 block text-sm text-gray-300">Tags (séparés par des virgules)</label>
          <input className={input} value={tags} onChange={(e) => setTags(e.target.value)} placeholder="medieval, spawn, 1.8.9" />
        </div>
        {error && <p className="text-sm text-red-400">{error}</p>}
        <button
          disabled={busy || !file || file.size > MAX_MB * 1024 * 1024}
          className="w-full rounded-md bg-mc-green px-4 py-2.5 font-semibold text-black hover:brightness-110 disabled:opacity-50"
        >
          {busy ? 'Envoi en cours…' : 'Envoyer pour analyse'}
        </button>
      </form>
    </div>
  );
}
