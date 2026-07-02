import type { Role } from '../api/client';

const STYLES: Record<Role, { label: string; cls: string }> = {
  admin: { label: 'Admin', cls: 'bg-red-500/15 text-red-400' },
  moderator: { label: 'Modérateur', cls: 'bg-orange-500/15 text-orange-400' },
  developer: { label: 'Développeur', cls: 'bg-blue-500/15 text-blue-400' },
  builder: { label: 'Builder', cls: 'bg-mc-green/15 text-mc-green' },
  member: { label: 'Membre', cls: 'bg-gray-500/15 text-gray-400' },
};

export default function RoleBadge({ role }: { role: Role }) {
  const s = STYLES[role] ?? STYLES.member;
  return (
    <span className={`inline-block rounded px-1.5 py-0.5 text-[11px] font-semibold ${s.cls}`}>
      {s.label}
    </span>
  );
}
