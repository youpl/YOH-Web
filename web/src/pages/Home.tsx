import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { apiGet, type Release } from '../api/client';

export default function Home() {
  const { data } = useQuery({
    queryKey: ['releases'],
    queryFn: () => apiGet<{ releases: Release[] }>('/api/releases'),
  });
  const latest = data?.releases?.[0];

  return (
    <div className="space-y-12">
      <section className="rounded-xl border border-mc-border bg-mc-panel p-10 text-center">
        <h1 className="text-4xl font-extrabold text-white">
          YOH <span className="text-mc-green">Client</span>
        </h1>
        <p className="mx-auto mt-3 max-w-xl text-gray-400">
          Le client Minecraft 1.8.9 dédié aux builders, modérateurs et développeurs. Mises à jour,
          librairie de builds sécurisée et outils communautaires.
        </p>
        <div className="mt-6 flex justify-center gap-3">
          {latest?.assets?.[0] && (
            <a
              href={latest.assets[0].url}
              className="rounded-md bg-mc-green px-5 py-2.5 font-semibold text-black hover:brightness-110"
            >
              Télécharger {latest.tag}
            </a>
          )}
          <Link
            to="/patch-notes"
            className="rounded-md border border-mc-border px-5 py-2.5 font-semibold text-gray-200 hover:bg-white/5"
          >
            Voir les mises à jour
          </Link>
        </div>
      </section>

      <section className="grid gap-4 md:grid-cols-3">
        {[
          {
            title: 'Mises à jour',
            desc: 'Patch notes détaillées de chaque version du client, directement depuis les releases officielles.',
            to: '/patch-notes',
          },
          {
            title: 'Librairie de builds',
            desc: 'Schematics, litematica et blueprints Axiom partagés par la communauté — chaque fichier est scanné par VirusTotal avant publication.',
            to: '/library',
          },
          {
            title: 'Upload sécurisé',
            desc: 'Partagez vos créations : analyse antivirus automatique et validation staff pour les fichiers suspects.',
            to: '/upload',
          },
        ].map((f) => (
          <Link
            key={f.to}
            to={f.to}
            className="rounded-xl border border-mc-border bg-mc-panel p-6 transition-colors hover:border-mc-green/50"
          >
            <h2 className="font-bold text-white">{f.title}</h2>
            <p className="mt-2 text-sm text-gray-400">{f.desc}</p>
          </Link>
        ))}
      </section>
    </div>
  );
}
