import type { AssetCategory } from '../lib/db';

// ≤ 30 Mo : reste sous la limite de 32 Mo de l'endpoint /files de VirusTotal
export const MAX_FILE_BYTES = 30 * 1024 * 1024;

const EXTENSION_CATEGORY: Record<string, AssetCategory> = {
  bp: 'blueprint', // Axiom
  schematic: 'schematic',
  schem: 'schematic',
  litematic: 'litematic',
  js: 'kubejs',
  nbt: 'other', // structure blocks
};

// Formats conteneurs gzip : .litematic/.schematic/.schem/.nbt sont du NBT gzippé
const GZIP_EXTENSIONS = new Set(['litematic', 'schematic', 'schem', 'nbt']);

// Signatures de binaires exécutables — refusées quelle que soit l'extension
const FORBIDDEN_SIGNATURES: { name: string; bytes: number[] }[] = [
  { name: 'PE/exe', bytes: [0x4d, 0x5a] },
  { name: 'ELF', bytes: [0x7f, 0x45, 0x4c, 0x46] },
  { name: 'Mach-O', bytes: [0xfe, 0xed, 0xfa, 0xce] },
  { name: 'Mach-O 64', bytes: [0xfe, 0xed, 0xfa, 0xcf] },
  { name: 'Mach-O (LE)', bytes: [0xcf, 0xfa, 0xed, 0xfe] },
  { name: 'zip/jar', bytes: [0x50, 0x4b, 0x03, 0x04] },
  { name: 'Java class', bytes: [0xca, 0xfe, 0xba, 0xbe] },
];

export interface FileCheckResult {
  ok: boolean;
  error?: string;
  category?: AssetCategory;
  safeFilename?: string;
}

function extensionOf(filename: string): string {
  const idx = filename.lastIndexOf('.');
  return idx === -1 ? '' : filename.slice(idx + 1).toLowerCase();
}

/** Nettoie le nom de fichier : pas de chemin, pas de caractères de contrôle. */
export function sanitizeFilename(filename: string): string {
  const base = filename.split(/[\\/]/).pop() ?? 'fichier';
  return base.replace(/[^\w.\- ()\[\]]/g, '_').slice(0, 120) || 'fichier';
}

/** Titre par défaut dérivé du nom de fichier (utilisé quand l'utilisateur n'en saisit pas). */
export function titleFromFilename(filename: string): string {
  const base = filename.split(/[\\/]/).pop() ?? 'fichier';
  const withoutExt = base.replace(/\.[^.]+$/, '');
  const spaced = withoutExt.replace(/[_-]+/g, ' ').trim();
  return (spaced || base).slice(0, 100);
}

function startsWith(bytes: Uint8Array, sig: number[]): boolean {
  if (bytes.length < sig.length) return false;
  return sig.every((b, i) => bytes[i] === b);
}

export function checkFile(filename: string, size: number, header: Uint8Array): FileCheckResult {
  if (size <= 0) return { ok: false, error: 'Fichier vide' };
  if (size > MAX_FILE_BYTES)
    return { ok: false, error: `Fichier trop volumineux (max ${MAX_FILE_BYTES / 1024 / 1024} Mo)` };

  const ext = extensionOf(filename);
  const category = EXTENSION_CATEGORY[ext];
  if (!category)
    return {
      ok: false,
      error: `Extension .${ext || '?'} non autorisée (formats acceptés : .bp, .schematic, .schem, .litematic, .js, .nbt)`,
    };

  for (const sig of FORBIDDEN_SIGNATURES) {
    if (startsWith(header, sig.bytes))
      return { ok: false, error: `Contenu binaire interdit détecté (${sig.name})` };
  }

  if (GZIP_EXTENSIONS.has(ext) && !(header[0] === 0x1f && header[1] === 0x8b)) {
    return { ok: false, error: 'Le fichier ne correspond pas au format attendu (NBT gzippé)' };
  }

  if (ext === 'js') {
    // Un script KubeJS est du texte : refuser tout contenu binaire
    const probe = header.subarray(0, Math.min(header.length, 4096));
    if (probe.includes(0)) return { ok: false, error: 'Script invalide (contenu binaire)' };
  }

  return { ok: true, category, safeFilename: sanitizeFilename(filename) };
}
