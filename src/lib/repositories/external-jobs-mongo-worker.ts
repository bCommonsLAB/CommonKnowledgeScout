/**
 * @fileoverview Domaene `external_jobs` in MongoDB (Welle P4), Zugriffe des Workers.
 * Abfragen unveraendert aus `src/lib/external-jobs-repository.ts` vor der Welle.
 *
 * Holen in zwei Schritten: Library waehlen (`external-jobs-fair-share-queries.ts`,
 * `external-jobs/fair-share.ts`), dann bewachtes Update auf `status: 'queued'`.
 * Hat ein paralleler Zugriff den Auftrag schon, bleibt es bei null.
 */

import 'server-only'
import { workerPoolMongoMatch } from '@/lib/env'
import { pickNextLibrary } from '@/lib/external-jobs/fair-share'
import type { ExternalJob } from '@/types/external-job'
import { loadQueuedHeads, loadRunningCounts } from './external-jobs-fair-share-queries'
import { jobsSammlung } from './external-jobs-mongo-sammlung'
import type { JobWorkerSpeicher, StillstandKandidat } from './external-jobs-speicher'

interface StillstandDoc {
  jobId?: string
  updatedAt?: unknown
  job_type?: string
  correlation?: { source?: { name?: string } }
}

function alsZeitpunkt(raw: unknown): StillstandKandidat['updatedAt'] {
  if (raw instanceof Date || typeof raw === 'string' || typeof raw === 'number') return raw
  return null
}

export function mongoJobsWorker(): JobWorkerSpeicher {
  return {
    async naechstenHolen(workerId, pool, jetzt) {
      const col = await jobsSammlung()
      const poolMatch = workerPoolMongoMatch(pool)
      // Phase 1: Library waehlen (wartende Koepfe + laufende Jobs je Library)
      const [heads, running] = await Promise.all([loadQueuedHeads(col, poolMatch), loadRunningCounts(col, poolMatch)])
      const candidate = pickNextLibrary(heads, running)
      if (!candidate) return null
      // Phase 2: Guarded Update — Filter muss Pool enthalten, sonst könnte ein anderer Pool den Job übernehmen.
      // `workerId` + `claimedAt`: welcher Prozess haelt den Job (Neustart-Erkennung, verwaiste-jobs.ts).
      const upd = await col.updateOne(
        { jobId: candidate.jobId, status: 'queued', ...poolMatch },
        { $set: { status: 'running', updatedAt: jetzt, workerId, claimedAt: jetzt } },
      )
      if (upd.modifiedCount !== 1) return null
      return (await col.findOne({ jobId: candidate.jobId })) as ExternalJob | null
    },
    async wartende(limit, pool) {
      return (await jobsSammlung())
        .find({ status: 'queued', ...workerPoolMongoMatch(pool) })
        .sort({ updatedAt: 1 })
        .limit(limit)
        .toArray()
    },
    async zaehleLaufende(pool) {
      return (await jobsSammlung()).countDocuments({ status: 'running', ...workerPoolMongoMatch(pool) })
    },
    async lebenszeichenLaufender(limit, pool) {
      const rows = await (await jobsSammlung())
        .find({ status: 'running', ...workerPoolMongoMatch(pool) }, { projection: { updatedAt: 1, _id: 0 } })
        .limit(limit)
        .toArray()
      return rows
        .map((row) => (row as { updatedAt?: Date }).updatedAt)
        .filter((datum): datum is Date => datum instanceof Date)
    },
    async zaehleStillstehende(cutoff, pool) {
      return (await jobsSammlung()).countDocuments({ status: 'running', updatedAt: { $lt: cutoff }, ...workerPoolMongoMatch(pool) })
    },
    async stillstehendeFinden(cutoff, pool, eingrenzung, limit) {
      const scope: Record<string, unknown> = {}
      if (eingrenzung.userEmail) scope['userEmail'] = eingrenzung.userEmail
      if (eingrenzung.libraryId) scope['libraryId'] = eingrenzung.libraryId
      const rows = (await (await jobsSammlung())
        .find(
          { status: 'running', updatedAt: { $lt: cutoff }, ...workerPoolMongoMatch(pool), ...scope },
          { projection: { jobId: 1, updatedAt: 1, userEmail: 1, correlation: 1, job_type: 1, _id: 0 } },
        )
        .limit(limit)
        .toArray()) as unknown as StillstandDoc[]
      const kandidaten: StillstandKandidat[] = []
      for (const doc of rows) {
        if (!doc.jobId) continue
        kandidaten.push({
          jobId: doc.jobId,
          updatedAt: alsZeitpunkt(doc.updatedAt),
          jobType: doc.job_type ?? null,
          fileName: doc.correlation?.source?.name ?? null,
        })
      }
      return kandidaten
    },
  }
}
