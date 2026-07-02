import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { apiGet, type Asset } from '../api/client';
import ScanStatusBadge from '../components/ScanStatusBadge';

const CATEGORIES = [
  { value: '', label: 'Toutes' },
  { value: 'blueprint', label: 'Axiom (.bp)' },
  { value: 'schematic', label: 'Schematic' },
  { value: 'litematic', label: 'Litematica' },
  { value: 'kubejs', label: 'KubeJS' },
  { value: 'other', label: 'Autre' },
];

function formatSize(bytes: number): string {
  if (bytes > 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} Mo`;
  return `${(bytes / 1024).toFixed(0)} Ko`;
}

export default function Library() {
  const [category, setCategory] = useState('');
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  const { data, isLoading } = useQuery({
    queryKey: ['assets', category, search, page],
    queryFn: () =>
      apiGet<{ assets: Asset[]; page: number }>(
        `/api/assets?category=${category}&q=${encodeURIComponent(search)}&page=${page}`
      ),
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold text-white">Librairie de builds</h1>
        <Link
          to="/upload"
          className="ml-auto rounded-md bg-mc-green px-4 py-2 text-sm font-semibold text-black hover:brightness-110"
        >
          + Partager un fichier
        </Link>
      </div>

      <div className="flex flex-wrap gap-3">
        <select
          value={category}
          onChange={(e) => {
            setCategory(e.target.value);
            setPage(1);
          }}
          className="rounded-md border border-mc-border bg-mc-panel px-3 py-2 text-sm text-white"
        >
          {CATEGORIES.map((c) => (
            <option key={c.value} value={c.value}>{c.label}</option>
          ))}
        </select>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setSearch(q);
            setPage(1);
          }}
          className="flex flex-1 gap-2"
        >
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Rechercher un build…"
            className="flex-1 rounded-md border border-mc-border bg-mc-panel px-3 py-2 text-sm text-white placeholder-gray-500 focus:border-mc-green focus:outline-none"
          />
          <button className="rounded-md border border-mc-border px-4 py-2 text-sm text-gray-200 hover:bg-white/5">
            Rechercher
          </button>
        </form>
      </div>

      {isLoading && <p className="text-gray-400">Chargement…</p>}
      {data?.assets.length === 0 && <p className="text-gray-400">Aucun fichier trouvé.</p>}

      <div className="grid gap-3 md:grid-cols-2">
        {data?.assets.map((a) => (
          <Link
            key={a.id}
            to={`/library/${a.id}`}
            className="rounded-xl border border-mc-border bg-mc-panel p-4 transition-colors hover:border-mc-green/50"
          >
            <div className="flex items-start justify-between gap-2">
              <h2 className="font-semibold text-white">{a.title}</h2>
              <ScanStatusBadge status={a.status} />
            </div>
            <p className="mt-1 line-clamp-2 text-sm text-gray-400">{a.description || '—'}</p>
            <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-gray-500">
              <span className="rounded bg-white/5 px-1.5 py-0.5">{a.category}</span>
              <span>{formatSize(a.size_bytes)}</span>
              <span>par {a.uploader}</span>
              <span className="ml-auto">{a.download_count} ⬇</span>
            </div>
          </Link>
        ))}
      </div>

      <div className="flex justify-center gap-2">
        {page > 1 && (
          <button onClick={() => setPage(page - 1)} className="rounded border border-mc-border px-3 py-1 text-sm text-gray-300 hover:bg-white/5">
            ← Précédent
          </button>
        )}
        {(data?.assets.length ?? 0) === 20 && (
          <button onClick={() => setPage(page + 1)} className="rounded border border-mc-border px-3 py-1 text-sm text-gray-300 hover:bg-white/5">
            Suivant →
          </button>
        )}
      </div>
    </div>
  );
}
