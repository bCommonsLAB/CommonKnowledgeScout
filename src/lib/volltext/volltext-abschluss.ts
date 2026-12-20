/**
 * @fileoverview Abschluss eines Volltext-Jobs an der Datei: `done` oder
 * `failed` mit Grund im Frontmatter (Welle Q1, O-Q9).
 *
 * @description
 * Reihenfolge ist Absicht: `done` wird geschrieben, BEVOR das Transkript
 * gespeichert wird (Callback, direkt vor dem Extract-Only-Weg). Sonst waere
 * die Quelldatei juenger als ihr Transkript, und die Sync-Engine meldete
 * `needs-pipeline` → `twin_stale` („Original neuer als die Auswertung",
 * Toleranz 5 s) — ein falscher Hinweis auf eine Neu-Verarbeitung. Gelingt das
 * Speichern danach nicht, setzt {@link pruefeVolltextTranskript} `failed`.
 *
 * Fehlschlaege aus den gemeinsamen Fehlerwegen (Fehler-Handler, Watchdog)
 * laufen ueber {@link vermerkeVolltextFehlschlagFuerJob}. Ein Vermerk, der
 * selbst scheitert, bricht den Job nicht zusaetzlich ab, wird aber laut
 * geloggt — der Job traegt den eigentlichen Fehler ohnehin.
 *
 * @module volltext
 */

import type { ExternalJob } from '@/types/external-job'
import type { ExternalJobsRepository } from '@/lib/external-jobs-repository'
import type { StorageProvider } from '@/lib/storage/types'
import { FileLogger } from '@/lib/debug/logger'
import { getShadowTwinsBySourceIds, readTranscriptRecord } from '@/lib/repositories/shadow-twin-repo'
import { originalUrlDesJobs } from './volltext-job'
import { schreibeVolltextStatus, type FulltextStatus } from './volltext-status'

async function vermerke(job: ExternalJob, provider: StorageProvider, status: FulltextStatus, grund?: string): Promise<boolean> {
  const fileId = job.correlation?.source?.itemId
  if (!fileId) {
    FileLogger.error('volltext', 'Volltext-Job ohne itemId — Status nicht gesetzt', { jobId: job.jobId, status })
    return false
  }
  try {
    await schreibeVolltextStatus({ provider, fileId, status, ...(grund !== undefined ? { grund } : {}) })
    return true
  } catch (fehler) {
    FileLogger.error('volltext', `fulltext_status ${status} nicht geschrieben`, {
      jobId: job.jobId, fileId, error: fehler instanceof Error ? fehler.message : String(fehler),
    })
    return false
  }
}

/** Schreibt `failed` mit Grund an die Datei — nur bei Volltext-Jobs, sonst nichts. */
export async function vermerkeVolltextFehlschlag(args: { job: ExternalJob; provider: StorageProvider; grund: string }): Promise<void> {
  if (originalUrlDesJobs(args.job) === null) return
  await vermerke(args.job, args.provider, 'failed', args.grund)
}

/**
 * Fuer die gemeinsamen Fehlerwege, die nur die jobId kennen: laedt den Job und
 * den Provider selbst. Wirft nicht.
 */
export async function vermerkeVolltextFehlschlagFuerJob(
  repo: Pick<ExternalJobsRepository, 'get'>,
  jobId: string,
  grund: string,
): Promise<void> {
  try {
    const job = await repo.get(jobId)
    if (!job || originalUrlDesJobs(job) === null) return
    const { resolveJobProvider } = await import('@/lib/external-jobs/provider')
    const provider = await resolveJobProvider({ userEmail: job.userEmail, libraryId: job.libraryId, providerScope: job.providerScope })
    await vermerke(job, provider, 'failed', grund)
  } catch (fehler) {
    FileLogger.error('volltext', 'Fehlschlag des Volltext-Jobs nicht an der Datei vermerkt', {
      jobId, grund, error: fehler instanceof Error ? fehler.message : String(fehler),
    })
  }
}

/** Callback, vor dem Speichern des Transkripts: `done` an die Datei (siehe Reihenfolge oben). */
export async function vermerkeVolltextFertig(args: { job: ExternalJob; provider: StorageProvider }): Promise<boolean> {
  if (originalUrlDesJobs(args.job) === null) return false
  return vermerke(args.job, args.provider, 'done')
}

/**
 * Callback, nach dem Extract-Only-Weg: Liegt das Transkript nicht am Twin der
 * Datei, war `done` verfrueht — dann `failed` mit Grund.
 */
export async function pruefeVolltextTranskript(args: { job: ExternalJob; provider: StorageProvider }): Promise<boolean> {
  const { job, provider } = args
  if (originalUrlDesJobs(job) === null) return true
  const sourceId = job.correlation?.source?.itemId
  if (!sourceId) return false
  const twins = await getShadowTwinsBySourceIds({ libraryId: job.libraryId, sourceIds: [sourceId] })
  const doc = twins.get(sourceId)
  if (doc && readTranscriptRecord(doc) !== null) return true
  await vermerke(job, provider, 'failed', 'transkript_nicht_gespeichert: Text kam an, das Transkript liegt aber nicht am Twin der Datei')
  return false
}
