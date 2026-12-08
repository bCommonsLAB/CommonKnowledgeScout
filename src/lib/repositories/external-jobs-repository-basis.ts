/**
 * @fileoverview Basis der Fassade `ExternalJobsRepository` (Welle P4): Wahl der
 * Umsetzung, Lesen und Zugriffe des Workers. Die Klasse in
 * `external-jobs-repository.ts` erbt davon; Namen und Signaturen wie vor der Welle.
 *
 * Welle H4: Was fuer EINE Library gefragt wird (Liste, Zaehler, Batch-Namen,
 * juengster Auftrag einer Quelle), geht ueber `auftraegeDerLibrary` und damit
 * fuer eine verbundene Library an die Web-Instanz. Ohne Library bleibt alles
 * in der eigenen Datenbank (Worker, Pool, Auftrags-ID).
 */

import 'server-only'
import { waehleUmsetzung } from '@/lib/db/umsetzung'
import { getJobsWorkerPoolId } from '@/lib/env'
import type { ExternalJob, ExternalJobStatus } from '@/types/external-job'
import { auftraegeDerLibrary, verlangeEigeneAuftraege } from './auftraege-der-library'
import { stillstehendeAufgeben, type AufraeumOptionen, type ReapResult } from './external-jobs-aufraeumen'
import { mongoExternalJobs } from './external-jobs-mongo'
import type { ExternalJobsSpeicher, JobZaehlFilter } from './external-jobs-speicher'
import { sqlExternalJobs } from './external-jobs-sql'

interface Liste {
  items: ExternalJob[]; total: number; page: number; limit: number
  /** H4b-2: Auftraege dieser Seite, die in der Datenbank dieses Geraets liegen (nur bei verbundener Library). */
  aufDiesemGeraet?: string[]
}
interface Seite { page?: number; limit?: number }

function seite(options: Seite): { page: number; limit: number; skip: number } {
  const page = Math.max(1, options.page ?? 1)
  const limit = Math.max(1, Math.min(100, options.limit ?? 20))
  return { page, limit, skip: (page - 1) * limit }
}

export class ExternalJobsRepositoryBasis {
  /** Umsetzung nach `KS_DB_MODE` (MongoDB oder SQL). */
  protected speicher(): Promise<ExternalJobsSpeicher> {
    return waehleUmsetzung({ mongodb: mongoExternalJobs, postgres: sqlExternalJobs })
  }

  async get(jobId: string): Promise<ExternalJob | null> {
    return (await this.speicher()).holen(jobId)
  }

  /** Wartende und laufende Auftraege einer Art in einer Library (`teppich-auffrischung.ts`). */
  async findeAktive(libraryId: string, jobType: ExternalJob['job_type']): Promise<ExternalJob[]> {
    // Sieht Auftraege aller Personen: nur in der eigenen Datenbank (H4).
    await verlangeEigeneAuftraege(libraryId, 'Aktive Aufträge der Library suchen')
    return (await this.speicher()).aktiveFinden(libraryId, jobType, getJobsWorkerPoolId())
  }

  async delete(jobId: string): Promise<boolean> {
    return (await this.speicher()).loeschen(jobId)
  }

  async listByUserEmail(userEmail: string, options: Seite): Promise<Liste> {
    const { page, limit, skip } = seite(options)
    const { items, total } = await (await this.speicher()).liste(userEmail, {}, { skip, limit }, getJobsWorkerPoolId())
    return { items, total, page, limit }
  }

  async listByUserWithFilters(
    userEmail: string,
    options: Seite & { status?: ExternalJobStatus | ExternalJobStatus[]; batchName?: string; batchId?: string; libraryId?: string; q?: string },
  ): Promise<Liste> {
    const { page, limit, skip } = seite(options)
    const { status, batchName, batchId, libraryId, q } = options
    const filter = { batchName, batchId, q, status: status ? (Array.isArray(status) ? status : [status]) : undefined }
    if (libraryId) {
      const { items, total, aufDiesemGeraet } = await (await auftraegeDerLibrary(libraryId)).liste(userEmail, filter, { skip, limit })
      return { items, total, page, limit, ...(aufDiesemGeraet ? { aufDiesemGeraet } : {}) }
    }
    const { items, total } = await (await this.speicher()).liste(userEmail, filter, { skip, limit }, getJobsWorkerPoolId())
    return { items, total, page, limit }
  }

  async findLatestBySourceItem(userEmail: string, libraryId: string, sourceItemId: string): Promise<ExternalJob | null> {
    return (await auftraegeDerLibrary(libraryId)).neuester(userEmail, { nach: 'quelle-id', itemId: sourceItemId })
  }

  async findLatestByResultItem(userEmail: string, resultItemId: string): Promise<ExternalJob | null> {
    return (await this.speicher()).neuester(userEmail, { nach: 'ergebnis-id', itemId: resultItemId }, getJobsWorkerPoolId())
  }

  async findLatestByFileIdAuto(userEmail: string, libraryId: string, fileId: string): Promise<ExternalJob | null> {
    return (await auftraegeDerLibrary(libraryId)).neuester(userEmail, { nach: 'datei-id', fileId })
  }

  async findLatestBySourceName(userEmail: string, libraryId: string, sourceName: string): Promise<ExternalJob | null> {
    return (await auftraegeDerLibrary(libraryId)).neuester(userEmail, { nach: 'quelle-name', name: sourceName })
  }

  async listDistinctBatchNames(userEmail: string, libraryId?: string): Promise<string[]> {
    if (libraryId) return (await auftraegeDerLibrary(libraryId)).batchNamen(userEmail)
    return (await this.speicher()).batchNamen(userEmail, libraryId, getJobsWorkerPoolId())
  }

  async countByStatus(userEmail: string, filters: JobZaehlFilter): Promise<{ queued: number; running: number; completed: number; failed: number; pendingStorage: number; total: number }> {
    const { libraryId, ...rest } = filters
    const by = libraryId
      ? await (await auftraegeDerLibrary(libraryId)).zaehleNachStatus(userEmail, rest)
      : await (await this.speicher()).zaehleNachStatus(userEmail, filters, getJobsWorkerPoolId())
    const queued = by['queued'] || 0
    const running = by['running'] || 0
    const completed = by['completed'] || 0
    const failed = by['failed'] || 0
    const pendingStorage = by['pending-storage'] || 0
    return { queued, running, completed, failed, pendingStorage, total: queued + running + completed + failed + pendingStorage }
  }

  /** Ältestes `updatedAt` unter `queued` (gleiche Filter wie Zähler), für Job-Monitor-Stall-Erkennung. */
  async getOldestQueuedUpdatedAt(userEmail: string, filters: JobZaehlFilter): Promise<Date | null> {
    const { libraryId, ...rest } = filters
    if (libraryId) return (await auftraegeDerLibrary(libraryId)).aeltesteWartende(userEmail, rest)
    return (await this.speicher()).aeltesteWartende(userEmail, filters, getJobsWorkerPoolId())
  }

  /**
   * Naechster wartender Job fuer einen freien Worker-Platz, gerecht je Library
   * (`external-jobs/fair-share.ts`): wenigste laufende Jobs, dann am laengsten
   * wartend; in der Library der aelteste. Nur eigener Worker-Pool.
   */
  async claimNextQueuedJob(workerId: string): Promise<ExternalJob | null> {
    return (await this.speicher()).naechstenHolen(workerId, getJobsWorkerPoolId(), new Date())
  }

  async listQueued(limit: number = 50): Promise<ExternalJob[]> {
    return (await this.speicher()).wartende(Math.max(1, Math.min(500, limit)), getJobsWorkerPoolId())
  }

  async countRunning(): Promise<number> {
    return (await this.speicher()).zaehleLaufende(getJobsWorkerPoolId())
  }

  /** Letzte Lebenszeichen der laufenden Jobs im Pool (Welle W8, `pruefeNeustart`). */
  async runningLebenszeichen(limit: number = 50): Promise<Date[]> {
    return (await this.speicher()).lebenszeichenLaufender(limit, getJobsWorkerPoolId())
  }

  /** Nur Diagnose (Popover): `running`-Jobs ohne Update seit `maxAgeMs`. */
  async countStaleRunning(maxAgeMs: number): Promise<number> {
    if (!Number.isFinite(maxAgeMs) || maxAgeMs <= 0) return 0
    return (await this.speicher()).zaehleStillstehende(new Date(Date.now() - maxAgeMs), getJobsWorkerPoolId())
  }

  /** Haengende `running`-Jobs auf `failed` (`external-jobs-aufraeumen.ts`). */
  async reapStaleRunning(maxAgeMs: number, options: AufraeumOptionen = {}): Promise<ReapResult> {
    if (!Number.isFinite(maxAgeMs) || maxAgeMs <= 0) return { reaped: 0, ids: [], details: [] }
    return stillstehendeAufgeben(await this.speicher(), getJobsWorkerPoolId(), maxAgeMs, options)
  }
}
