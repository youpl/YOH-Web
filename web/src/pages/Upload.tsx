import { useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiUpload, ApiError } from '../api/client';

const MAX_MB = 30;
const CONCURRENCY = 3;

type FileState = 'pending' | 'uploading' | 'done' | 'error' | 'skipped';

interface QueueItem {
  file: File;
  state: FileState;
  error?: string;
  folderTags: string[];
}

/** Dérive des tags à partir des sous-dossiers du chemin (sélection de dossier uniquement). */
function extractFolderTags(file: File): string[] {
  const relPath = (file as File & { webkitRelativePath?: string }).webkitRelativePath;
  if (!relPath) return [];
  const parts = relPath.split('/').slice(0, -1); // dossiers uniquement (sans le nom du fichier)
  parts.shift(); // retire le dossier racine sélectionné (pas un "sous-dossier")
  return parts
    .map((p) => p.trim().toLowerCase().slice(0, 30))
    .filter((p) => /^[\w -]{2,30}$/.test(p));
}

export default function Upload() {
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [description, setDescription] = useState('');
  const [tags, setTags] = useState('');
  const [singleTitle, setSingleTitle] = useState('');
  const [running, setRunning] = useState(false);
  const cancelRef = useRef(false);
  const dirInputRef = useRef<HTMLInputElement>(null);

  const isBatch = queue.length > 1;
  const stats = useMemo(() => {
    const done = queue.filter((q) => q.state === 'done').length;
    const errors = queue.filter((q) => q.state === 'error').length;
    return { done, errors, total: queue.length };
  }, [queue]);

  function addFiles(files: FileList | null) {
    if (!files) return;
    const items: QueueItem[] = Array.from(files).map((file) => ({
      file,
      state: 'pending',
      folderTags: extractFolderTags(file),
    }));
    setQueue(items);
  }

  async function runQueue() {
    setRunning(true);
    cancelRef.current = false;
    let cursor = 0;
    const items = queue; // snapshot des fichiers ; le statut est mis à jour par index

    async function worker() {
      while (cursor < items.length) {
        if (cancelRef.current) return;
        const index = cursor++;
        const item = items[index];
        setQueue((q) => q.map((it, i) => (i === index ? { ...it, state: 'uploading' } : it)));
        try {
          const form = new FormData();
          form.append('file', item.file);
          // Titre vide en mode batch -> dérivé du nom de fichier côté serveur
          form.append('title', isBatch ? '' : singleTitle);
          form.append('description', description);
          const manualTags = tags.split(',').map((t) => t.trim()).filter(Boolean);
          const combinedTags = [...new Set([...manualTags, ...item.folderTags])];
          form.append('tags', combinedTags.join(','));
          await apiUpload('/api/assets', form);
          setQueue((q) => q.map((it, i) => (i === index ? { ...it, state: 'done' } : it)));
        } catch (err) {
          const msg = err instanceof ApiError ? err.message : 'Erreur inattendue';
          setQueue((q) => q.map((it, i) => (i === index ? { ...it, state: 'error', error: msg } : it)));
        }
      }
    }

    await Promise.all(Array.from({ length: CONCURRENCY }, worker));
    setRunning(false);
  }

  function cancel() {
    cancelRef.current = true;
    setRunning(false);
  }

  function retryFailed() {
    setQueue((q) => q.map((it) => (it.state === 'error' ? { ...it, state: 'pending', error: undefined } : it)));
  }

  const input =
    'w-full rounded-md border border-mc-border bg-mc-dark px-3 py-2 text-sm text-white placeholder-gray-500 focus:border-mc-green focus:outline-none';

  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="text-2xl font-bold text-white">Partager des fichiers</h1>
      <p className="mt-2 text-sm text-gray-400">
        Formats acceptés : <code>.bp</code> (Axiom), <code>.schematic</code>, <code>.schem</code>,{' '}
        <code>.litematic</code>, <code>.js</code> (KubeJS), <code>.nbt</code> — {MAX_MB} Mo max par fichier.
        Chaque fichier est analysé par VirusTotal avant publication ; en cas d'import massif, le scan de
        l'ensemble peut prendre plusieurs jours (quota gratuit VirusTotal).
      </p>

      <div className="mt-6 space-y-4 rounded-xl border border-mc-border bg-mc-panel p-6">
        <div>
          <label className="mb-1 block text-sm text-gray-300">Fichiers</label>
          <div className="flex flex-wrap gap-2">
            <input
              type="file"
              multiple
              accept=".bp,.schematic,.schem,.litematic,.js,.nbt"
              onChange={(e) => addFiles(e.target.files)}
              disabled={running}
              className="text-sm text-gray-300 file:mr-3 file:rounded-md file:border-0 file:bg-mc-green file:px-4 file:py-2 file:font-semibold file:text-black"
            />
          </div>
          <button
            type="button"
            disabled={running}
            onClick={() => dirInputRef.current?.click()}
            className="mt-2 rounded-md border border-mc-border px-3 py-1.5 text-xs text-gray-300 hover:bg-white/5 disabled:opacity-50"
          >
            📁 Sélectionner un dossier entier
          </button>
          <input
            ref={dirInputRef}
            type="file"
            multiple
            // Attributs non standards (Chrome/Edge/Firefox) pour sélectionner un dossier entier
            {...({ webkitdirectory: 'true', directory: 'true' } as Record<string, string>)}
            onChange={(e) => addFiles(e.target.files)}
            className="hidden"
          />
          {queue.length > 0 && (
            <p className="mt-2 text-sm text-gray-400">
              {queue.length} fichier{queue.length > 1 ? 's' : ''} sélectionné{queue.length > 1 ? 's' : ''}
            </p>
          )}
        </div>

        {!isBatch && queue.length === 1 && (
          <div>
            <label className="mb-1 block text-sm text-gray-300">Titre</label>
            <input
              className={input}
              value={singleTitle}
              onChange={(e) => setSingleTitle(e.target.value)}
              placeholder={`Par défaut : ${queue[0].file.name}`}
              maxLength={100}
              disabled={running}
            />
          </div>
        )}
        {isBatch && (
          <p className="text-sm text-gray-400">
            Import de {queue.length} fichiers : le titre de chacun sera automatiquement son nom de fichier.
            {queue.some((q) => q.folderTags.length > 0) &&
              ' Les noms des sous-dossiers sont ajoutés comme tags automatiquement.'}
          </p>
        )}

        <div>
          <label className="mb-1 block text-sm text-gray-300">
            Description {isBatch && <span className="text-gray-500">(appliquée à tous les fichiers)</span>}
          </label>
          <textarea
            className={`${input} h-24 resize-y`}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            maxLength={2000}
            disabled={running}
          />
        </div>
        <div>
          <label className="mb-1 block text-sm text-gray-300">
            Tags {isBatch && <span className="text-gray-500">(appliqués à tous les fichiers)</span>}
          </label>
          <input
            className={input}
            value={tags}
            onChange={(e) => setTags(e.target.value)}
            placeholder="medieval, spawn, 1.8.9"
            disabled={running}
          />
        </div>

        <div className="flex gap-3">
          {!running ? (
            <button
              onClick={runQueue}
              disabled={queue.length === 0}
              className="rounded-md bg-mc-green px-4 py-2.5 font-semibold text-black hover:brightness-110 disabled:opacity-50"
            >
              {isBatch ? `Envoyer ${queue.length} fichiers` : 'Envoyer pour analyse'}
            </button>
          ) : (
            <button
              onClick={cancel}
              className="rounded-md border border-red-500/40 px-4 py-2.5 font-semibold text-red-400 hover:bg-red-500/10"
            >
              Annuler
            </button>
          )}
          {!running && stats.errors > 0 && (
            <button
              onClick={retryFailed}
              className="rounded-md border border-mc-border px-4 py-2.5 text-sm text-gray-200 hover:bg-white/5"
            >
              Réessayer les {stats.errors} échecs
            </button>
          )}
          {!running && stats.done > 0 && stats.done === queue.length && !isBatch && (
            <Link to="/library" className="rounded-md border border-mc-border px-4 py-2.5 text-sm text-gray-200 hover:bg-white/5">
              Voir la librairie
            </Link>
          )}
        </div>

        {queue.length > 0 && (
          <div>
            <div className="mb-2 flex items-center justify-between text-sm text-gray-400">
              <span>
                {stats.done + stats.errors} / {stats.total} traités
                {stats.errors > 0 && <span className="text-red-400"> · {stats.errors} échec(s)</span>}
              </span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-mc-dark">
              <div
                className="h-full bg-mc-green transition-all"
                style={{ width: `${stats.total ? ((stats.done + stats.errors) / stats.total) * 100 : 0}%` }}
              />
            </div>
            {isBatch && (
              <div className="mt-3 max-h-64 space-y-1 overflow-y-auto rounded-md border border-mc-border bg-mc-dark p-2">
                {queue.map((item, i) => (
                  <div key={i} className="flex items-center justify-between gap-2 px-1 py-0.5 text-xs">
                    <span className="flex min-w-0 items-center gap-1.5">
                      <span className="truncate text-gray-300">{item.file.name}</span>
                      {item.folderTags.map((t) => (
                        <span key={t} className="shrink-0 rounded bg-white/5 px-1 text-gray-500">#{t}</span>
                      ))}
                    </span>
                    <StateBadge state={item.state} error={item.error} />
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function StateBadge({ state, error }: { state: FileState; error?: string }) {
  switch (state) {
    case 'pending':
      return <span className="text-gray-500">en attente</span>;
    case 'uploading':
      return <span className="text-yellow-400">envoi…</span>;
    case 'done':
      return <span className="text-mc-green">✓ envoyé</span>;
    case 'error':
      return <span className="text-red-400" title={error}>✗ {error ?? 'erreur'}</span>;
    case 'skipped':
      return <span className="text-gray-500">ignoré</span>;
  }
}
