const STATUS: Record<string, { label: string; cls: string }> = {
  scanning_pending: { label: 'En attente de scan', cls: 'bg-yellow-500/15 text-yellow-400' },
  scanning: { label: 'Analyse en cours…', cls: 'bg-yellow-500/15 text-yellow-400' },
  clean: { label: 'Sain', cls: 'bg-mc-green/15 text-mc-green' },
  pending_review: { label: 'En attente de validation', cls: 'bg-blue-500/15 text-blue-400' },
  flagged: { label: 'Signalé — validation staff', cls: 'bg-orange-500/15 text-orange-400' },
  scan_unknown: { label: 'Scan indéterminé', cls: 'bg-gray-500/15 text-gray-400' },
  published: { label: 'Publié', cls: 'bg-mc-green/15 text-mc-green' },
  rejected: { label: 'Rejeté', cls: 'bg-red-500/15 text-red-400' },
};

export default function ScanStatusBadge({ status }: { status: string }) {
  const s = STATUS[status] ?? { label: status, cls: 'bg-gray-500/15 text-gray-400' };
  return (
    <span className={`inline-block rounded px-2 py-0.5 text-xs font-semibold ${s.cls}`}>{s.label}</span>
  );
}
