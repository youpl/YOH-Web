// Client API VirusTotal v3 (tier gratuit : 4 req/min, 500 req/jour, 32 Mo max via /files)

const VT_BASE = 'https://www.virustotal.com/api/v3';

export interface VtStats {
  malicious: number;
  suspicious: number;
  undetected: number;
  harmless: number;
  'type-unsupported'?: number;
  [key: string]: number | undefined;
}

export type VtVerdict = 'clean' | 'suspicious' | 'malicious' | 'unknown';

export interface VtFileReport {
  found: boolean;
  stats?: VtStats;
  permalink?: string;
}

export interface VtAnalysis {
  completed: boolean;
  stats?: VtStats;
}

function headers(env: Env): Record<string, string> {
  return { 'x-apikey': env.VT_API_KEY };
}

/** Recherche par hash — la plupart des fichiers partagés sont déjà connus de VT. */
export async function lookupHash(env: Env, sha256: string): Promise<VtFileReport> {
  const res = await fetch(`${VT_BASE}/files/${sha256}`, { headers: headers(env) });
  if (res.status === 404) return { found: false };
  if (!res.ok) throw new Error(`VT hash lookup: HTTP ${res.status}`);
  const data = await res.json<{
    data: { attributes: { last_analysis_stats: VtStats } };
  }>();
  return {
    found: true,
    stats: data.data.attributes.last_analysis_stats,
    permalink: `https://www.virustotal.com/gui/file/${sha256}`,
  };
}

/** Upload d'un fichier inconnu (≤ 32 Mo). Retourne l'ID d'analyse à poller. */
export async function uploadFile(env: Env, content: ArrayBuffer, filename: string): Promise<string> {
  const form = new FormData();
  form.append('file', new File([content], filename));
  const res = await fetch(`${VT_BASE}/files`, {
    method: 'POST',
    headers: headers(env),
    body: form,
  });
  if (!res.ok) throw new Error(`VT upload: HTTP ${res.status}`);
  const data = await res.json<{ data: { id: string } }>();
  return data.data.id;
}

export async function getAnalysis(env: Env, analysisId: string): Promise<VtAnalysis> {
  const res = await fetch(`${VT_BASE}/analyses/${analysisId}`, { headers: headers(env) });
  if (!res.ok) throw new Error(`VT analysis: HTTP ${res.status}`);
  const data = await res.json<{
    data: { attributes: { status: string; stats: VtStats } };
  }>();
  return {
    completed: data.data.attributes.status === 'completed',
    stats: data.data.attributes.stats,
  };
}

/**
 * Mapping verdict :
 *  - malicious >= 3 moteurs  -> malicious (rejet automatique)
 *  - malicious/suspicious >= 1 -> suspicious (approbation staff requise)
 *  - sinon -> clean
 */
export function verdictFromStats(stats: VtStats): VtVerdict {
  const malicious = stats.malicious ?? 0;
  const suspicious = stats.suspicious ?? 0;
  if (malicious >= 3) return 'malicious';
  if (malicious + suspicious >= 1) return 'suspicious';
  return 'clean';
}
