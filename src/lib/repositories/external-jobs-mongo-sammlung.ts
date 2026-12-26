/**
 * @fileoverview Sammlung `external_jobs` in MongoDB (Welle P4): Zugang mit Indizes und Filter.
 *
 * Bis zur Welle P4 lag das in `src/lib/external-jobs-repository.ts` und
 * `external-jobs/start-lock.ts`; Indizes und Filter sind unveraendert.
 */

import 'server-only'
import type { Collection, Filter } from 'mongodb'
import { getCollection } from '@/lib/mongodb-service'
import type { ExternalJob } from '@/types/external-job'

export const JOBS_COLLECTION = 'external_jobs'

export async function jobsSammlung(): Promise<Collection<ExternalJob>> {
  const col = await getCollection<ExternalJob>(JOBS_COLLECTION)
  // PERFORMANCE: Stelle sicher, dass Indizes vorhanden sind
  try {
    await Promise.all([
      // Index auf jobId für Lookups
      col.createIndex({ jobId: 1 }, { unique: true, name: 'jobId_unique' }),
      // Index auf userEmail für User-Queries
      col.createIndex({ userEmail: 1 }, { name: 'userEmail' }),
      // Index auf status für Status-Filterung
      col.createIndex({ status: 1 }, { name: 'status' }),
      // userEmail + libraryId + correlation.source.itemId (für findLatestBySourceItem)
      col.createIndex({ userEmail: 1, libraryId: 1, 'correlation.source.itemId': 1 }, { name: 'user_library_sourceItem' }),
      // libraryId + correlation.source.itemId, alle Personen (bewusstes Loeschen einer Quelle)
      col.createIndex({ libraryId: 1, 'correlation.source.itemId': 1 }, { name: 'library_sourceItem' }),
      // userEmail + libraryId + correlation.source.name (für findLatestBySourceName)
      col.createIndex({ userEmail: 1, libraryId: 1, 'correlation.source.name': 1 }, { name: 'user_library_sourceName' }),
      // userEmail + result.savedItemId (für findLatestByResultItem)
      col.createIndex({ userEmail: 1, 'result.savedItemId': 1 }, { name: 'user_resultItem' }),
      // Status + updatedAt für Worker-Queries (claimNextQueuedJob)
      col.createIndex({ status: 1, updatedAt: 1 }, { name: 'status_updatedAt' }),
      // userEmail + updatedAt für Sortierung
      col.createIndex({ userEmail: 1, updatedAt: -1 }, { name: 'user_updatedAt_desc' }),
      // Worker-Claim / Zähler pro Pool
      col.createIndex({ status: 1, workerPoolId: 1, updatedAt: 1 }, { name: 'status_pool_updatedAt' }),
      // Neustart-Erkennung: laufende Jobs je haltendem Prozess (verwaiste-jobs.ts)
      col.createIndex({ status: 1, workerId: 1 }, { name: 'status_workerId' }),
    ])
  } catch {
    // Fehler ignorieren (Indizes könnten bereits existieren)
  }
  return col
}

/**
 * Filter, unter dem die Start-Sperre gesetzt werden darf (`external-jobs/start-lock.ts`):
 * keine Sperre, oder der Job ist `failed` (darf neu gestartet werden).
 */
export function startLockFreiFilter(jobId: string): Filter<ExternalJob> {
  return { jobId, $or: [{ startLock: { $exists: false } }, { status: 'failed' }] }
}
