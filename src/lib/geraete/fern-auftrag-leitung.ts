/**
 * @fileoverview Was von einem Auftrag ueber die Fern-Route geht (Welle H4).
 *
 * Eine feste Auswahl der Felder, keine Kopie des Dokuments: Neue Felder am
 * Auftrag gehen erst ueber die Leitung, wenn sie hier eingetragen sind.
 * Nie dabei: `jobSecretHash` (Pruefwert der Secretary-Rueckrufe),
 * `parameters` (Lauf-Parameter, darin Modell- und Dienstangaben), die
 * Start-Sperre, Prozess- und Worker-Kennungen, `correlation.options`.
 * Vom Protokoll gehen die letzten `LOG_GRENZE` Eintraege mit.
 */
import 'server-only'
import type { ExternalJob } from '@/types/external-job'

export const LOG_GRENZE = 50

/** Kennung eines Auftrags (UUID, aeltere Hex-Kennungen). */
export const AUFTRAGS_KENNUNG = /^[A-Za-z0-9_-]{1,100}$/

export function auftragFuerLeitung(job: ExternalJob): Record<string, unknown> {
  const c = job.correlation
  return {
    jobId: job.jobId,
    job_type: job.job_type,
    operation: job.operation,
    worker: job.worker,
    status: job.status,
    libraryId: job.libraryId,
    userEmail: job.userEmail,
    providerScope: job.providerScope,
    correlation: c
      ? { jobId: c.jobId, libraryId: c.libraryId, source: c.source, batchId: c.batchId, batchName: c.batchName }
      : undefined,
    result: job.result ? { savedItemId: job.result.savedItemId, savedItems: job.result.savedItems } : undefined,
    logs: Array.isArray(job.logs) ? job.logs.slice(-LOG_GRENZE) : undefined,
    steps: job.steps,
    ingestion: job.ingestion,
    shadowTwinState: job.shadowTwinState,
    error: job.error,
    createdAt: job.createdAt,
    updatedAt: job.updatedAt,
  }
}
