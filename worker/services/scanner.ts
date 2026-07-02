// Machine à états du pipeline de scan, exécutée par le cron (chaque minute).
//
//   scanning_pending -> scanning -> clean -> published
//                           |-> flagged / scan_unknown (approbation staff)
//                           `-> rejected (malicious : auto-rejet, objet R2 supprimé)
//
// Contraintes tier gratuit VirusTotal : <= 4 appels API par run (1 min), <= 500/jour.

import type { AssetRow, ScanJobRow } from '../lib/db';
import { getAnalysis, lookupHash, uploadFile, verdictFromStats, type VtVerdict, type VtStats } from './virustotal';

const VT_DAILY_BUDGET = 480; // marge sous la limite de 500
const VT_CALLS_PER_RUN = 4;
const MAX_ATTEMPTS = 5;
const DEDUPE_DAYS = 30;

export async function runScanCycle(env: Env): Promise<void> {
  const today = new Date().toISOString().slice(0, 10);
  const quota = await env.DB.prepare(
    `INSERT INTO vt_quota (day, requests_used) VALUES (?, 0)
     ON CONFLICT(day) DO UPDATE SET day = day
     RETURNING requests_used`
  )
    .bind(today)
    .first<{ requests_used: number }>();
  let budgetLeft = Math.min(VT_CALLS_PER_RUN, VT_DAILY_BUDGET - (quota?.requests_used ?? 0));
  if (budgetLeft <= 0) return;

  const jobs = await env.DB.prepare(
    `SELECT * FROM scan_jobs
     WHERE state IN ('pending', 'awaiting_analysis') AND next_attempt_at <= datetime('now')
     ORDER BY created_at ASC LIMIT ?`
  )
    .bind(VT_CALLS_PER_RUN)
    .all<ScanJobRow>();

  for (const job of jobs.results) {
    if (budgetLeft <= 0) break;
    try {
      budgetLeft -= await processJob(env, job, budgetLeft, today);
    } catch (err) {
      console.log(JSON.stringify({ event: 'scan_job_error', job: job.id, error: String(err) }));
      await failJob(env, job, String(err));
    }
  }
}

/** Traite un job ; retourne le nombre d'appels VT consommés. */
async function processJob(env: Env, job: ScanJobRow, budgetLeft: number, today: string): Promise<number> {
  const asset = await env.DB.prepare(`SELECT * FROM assets WHERE id = ?`)
    .bind(job.asset_id)
    .first<AssetRow>();
  if (!asset || asset.status === 'rejected') {
    await env.DB.prepare(`UPDATE scan_jobs SET state = 'done', updated_at = datetime('now') WHERE id = ?`)
      .bind(job.id)
      .run();
    return 0;
  }

  if (asset.status === 'scanning_pending') {
    await env.DB.prepare(`UPDATE assets SET status = 'scanning' WHERE id = ?`).bind(asset.id).run();
  }

  // Déduplication interne : même sha256 déjà jugé clean récemment -> pas d'appel VT
  if (job.state === 'pending') {
    const dup = await env.DB.prepare(
      `SELECT vt_verdict, positives, total_engines, vt_permalink FROM scan_results
       WHERE sha256 = ? AND vt_verdict = 'clean' AND scanned_at > datetime('now', ?)
       ORDER BY scanned_at DESC LIMIT 1`
    )
      .bind(asset.sha256, `-${DEDUPE_DAYS} days`)
      .first<{ vt_verdict: VtVerdict; positives: number; total_engines: number; vt_permalink: string | null }>();
    if (dup) {
      await recordVerdict(env, job, asset, 'clean', dup.positives, dup.total_engines, dup.vt_permalink, null);
      return 0;
    }
  }

  let callsUsed = 0;

  if (job.state === 'pending') {
    // 1er appel : recherche par hash
    callsUsed++;
    await bumpQuota(env, today);
    const report = await lookupHash(env, asset.sha256);

    if (report.found && report.stats) {
      const total = countEngines(report.stats);
      await recordVerdict(
        env, job, asset,
        verdictFromStats(report.stats),
        (report.stats.malicious ?? 0) + (report.stats.suspicious ?? 0),
        total,
        report.permalink ?? null,
        report.stats
      );
      return callsUsed;
    }

    // Inconnu de VT : upload du fichier depuis la quarantaine R2
    if (budgetLeft - callsUsed <= 0) {
      await reschedule(env, job, 60, 'budget épuisé avant upload');
      return callsUsed;
    }
    const obj = await env.BUCKET.get(asset.r2_key);
    if (!obj) {
      await failJob(env, job, 'objet R2 introuvable');
      return callsUsed;
    }
    callsUsed++;
    await bumpQuota(env, today);
    const analysisId = await uploadFile(env, await obj.arrayBuffer(), asset.filename);
    await env.DB.prepare(
      `UPDATE scan_jobs SET state = 'awaiting_analysis', vt_analysis_id = ?,
         next_attempt_at = datetime('now', '+60 seconds'), updated_at = datetime('now')
       WHERE id = ?`
    )
      .bind(analysisId, job.id)
      .run();
    return callsUsed;
  }

  // state = awaiting_analysis : poller le résultat
  if (!job.vt_analysis_id) {
    await failJob(env, job, 'vt_analysis_id manquant');
    return 0;
  }
  callsUsed++;
  await bumpQuota(env, today);
  const analysis = await getAnalysis(env, job.vt_analysis_id);
  if (!analysis.completed || !analysis.stats) {
    await reschedule(env, job, 90, null);
    return callsUsed;
  }
  const total = countEngines(analysis.stats);
  await recordVerdict(
    env, job, asset,
    verdictFromStats(analysis.stats),
    (analysis.stats.malicious ?? 0) + (analysis.stats.suspicious ?? 0),
    total,
    `https://www.virustotal.com/gui/file/${asset.sha256}`,
    analysis.stats
  );
  return callsUsed;
}

function countEngines(stats: VtStats): number {
  return Object.values(stats).reduce<number>((sum, v) => sum + (typeof v === 'number' ? v : 0), 0);
}

async function bumpQuota(env: Env, today: string): Promise<void> {
  await env.DB.prepare(`UPDATE vt_quota SET requests_used = requests_used + 1 WHERE day = ?`)
    .bind(today)
    .run();
}

async function reschedule(env: Env, job: ScanJobRow, seconds: number, note: string | null): Promise<void> {
  await env.DB.prepare(
    `UPDATE scan_jobs SET next_attempt_at = datetime('now', '+' || ? || ' seconds'),
       last_error = ?, updated_at = datetime('now') WHERE id = ?`
  )
    .bind(seconds, note, job.id)
    .run();
}

async function failJob(env: Env, job: ScanJobRow, error: string): Promise<void> {
  const attempts = job.attempts + 1;
  if (attempts >= MAX_ATTEMPTS) {
    // Tentatives épuisées -> le staff décide (scan_unknown)
    await env.DB.batch([
      env.DB.prepare(
        `UPDATE scan_jobs SET state = 'error', attempts = ?, last_error = ?, updated_at = datetime('now') WHERE id = ?`
      ).bind(attempts, error, job.id),
      env.DB.prepare(`UPDATE assets SET status = 'scan_unknown' WHERE id = ?`).bind(job.asset_id),
    ]);
  } else {
    // Backoff exponentiel : 2, 4, 8, 16 minutes
    const delay = Math.pow(2, attempts) * 60;
    await env.DB.prepare(
      `UPDATE scan_jobs SET attempts = ?, last_error = ?,
         next_attempt_at = datetime('now', '+' || ? || ' seconds'), updated_at = datetime('now')
       WHERE id = ?`
    )
      .bind(attempts, error, delay, job.id)
      .run();
  }
}

async function recordVerdict(
  env: Env,
  job: ScanJobRow,
  asset: AssetRow,
  verdict: VtVerdict,
  positives: number,
  totalEngines: number,
  permalink: string | null,
  stats: VtStats | null
): Promise<void> {
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO scan_results (id, asset_id, sha256, vt_verdict, positives, total_engines, vt_permalink, raw_stats_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      crypto.randomUUID(),
      asset.id,
      asset.sha256,
      verdict,
      positives,
      totalEngines,
      permalink,
      stats ? JSON.stringify(stats) : null
    ),
    env.DB.prepare(`UPDATE scan_jobs SET state = 'done', updated_at = datetime('now') WHERE id = ?`).bind(job.id),
  ]);

  if (verdict === 'malicious') {
    await env.BUCKET.delete(asset.r2_key);
    await env.DB.prepare(`UPDATE assets SET status = 'rejected' WHERE id = ?`).bind(asset.id).run();
    console.log(JSON.stringify({ event: 'asset_auto_rejected', asset: asset.id, positives }));
    return;
  }
  if (verdict === 'suspicious' || verdict === 'unknown') {
    await env.DB.prepare(`UPDATE assets SET status = ? WHERE id = ?`)
      .bind(verdict === 'suspicious' ? 'flagged' : 'scan_unknown', asset.id)
      .run();
    return;
  }
  // clean
  if (String(env.REQUIRE_STAFF_APPROVAL) === 'true') {
    await env.DB.prepare(`UPDATE assets SET status = 'pending_review' WHERE id = ?`).bind(asset.id).run();
  } else {
    await publishAsset(env, asset);
  }
}

/** Copie quarantine/ -> public/ puis publie. Utilisé par le scanner et l'approbation staff. */
export async function publishAsset(env: Env, asset: AssetRow): Promise<void> {
  let publicKey = asset.r2_key;
  if (asset.r2_key.startsWith('quarantine/')) {
    publicKey = `public/${asset.id}`;
    const obj = await env.BUCKET.get(asset.r2_key);
    if (!obj) throw new Error(`objet R2 introuvable pour publication: ${asset.r2_key}`);
    await env.BUCKET.put(publicKey, obj.body, {
      httpMetadata: { contentType: 'application/octet-stream' },
    });
    await env.BUCKET.delete(asset.r2_key);
  }
  await env.DB.prepare(
    `UPDATE assets SET status = 'published', r2_key = ?, published_at = datetime('now') WHERE id = ?`
  )
    .bind(publicKey, asset.id)
    .run();
}
