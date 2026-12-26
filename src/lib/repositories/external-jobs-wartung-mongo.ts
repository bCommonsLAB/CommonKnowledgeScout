/**
 * @fileoverview Wartung von `external_jobs` in MongoDB (Welle P4): verwaiste Jobs, Neustart.
 * Filter und Updates unveraendert aus `external-jobs-wartung-repo.ts` vor der Welle.
 */

import 'server-only'
import type { UpdateFilter } from 'mongodb'
import { workerPoolMongoMatch } from '@/lib/env'
import type { ExternalJob } from '@/types/external-job'
import { INHALT_FELDER, planeInhaltEntfernen } from './external-jobs-inhalt'
import { jobsSammlung } from './external-jobs-mongo-sammlung'
import { jeQuelle } from './external-jobs-quellen'
import type { JobWartungSpeicher, VerwaistKandidat, VerwaistSchluessel } from './external-jobs-speicher'

function verwaistFilter(s: VerwaistSchluessel) {
  return { jobId: s.jobId, status: 'running' as const, workerId: s.workerId }
}

export function mongoJobWartung(): JobWartungSpeicher {
  return {
    async verwaisteKandidaten(eigeneWorkerId, cutoff, pool) {
      const col = await jobsSammlung()
      return (await col
        .find(
          { status: 'running', workerId: { $exists: true, $ne: eigeneWorkerId }, claimedAt: { $lt: cutoff }, ...workerPoolMongoMatch(pool) },
          { projection: { jobId: 1, workerId: 1, job_type: 1, operation: 1, restartRequeues: 1, _id: 0 } },
        )
        .limit(50)
        .toArray()) as unknown as VerwaistKandidat[]
    },
    async neuEinreihen(s, jetzt) {
      const res = await (await jobsSammlung()).updateOne(verwaistFilter(s), {
        $set: { status: 'queued', updatedAt: jetzt },
        $inc: { restartRequeues: 1 },
        $unset: { workerId: '', claimedAt: '', startLock: '' },
      })
      return res.modifiedCount === 1
    },
    async aufgeben(s, jetzt, error) {
      const res = await (await jobsSammlung()).updateOne(verwaistFilter(s), { $set: { status: 'failed', updatedAt: jetzt, error } })
      return res.modifiedCount === 1
    },
    async processIdLoeschen(jobId, jetzt) {
      await (await jobsSammlung()).updateOne({ jobId }, { $unset: { processId: '' }, $set: { updatedAt: jetzt } })
    },
    async zuQuellen(libraryId, sourceIds) {
      const jobs = await (await jobsSammlung())
        .find(
          { libraryId, 'correlation.source.itemId': { $in: sourceIds } },
          { projection: { jobId: 1, status: 1, 'correlation.source.itemId': 1, 'correlation.source.name': 1, _id: 0 } },
        )
        .toArray()
      return jobs.map((job) => {
        const { itemId, name } = job.correlation.source ?? {}
        return { jobId: job.jobId, status: job.status, sourceId: String(itemId), ...(name ? { name } : {}) }
      })
    },
    async quellenMitInhalt(libraryId) {
      const jobs = await (await jobsSammlung())
        .find(
          { libraryId, status: { $nin: ['queued', 'running'] }, 'correlation.source.itemId': { $exists: true }, $or: INHALT_FELDER.map((feld) => ({ [feld]: { $exists: true } })) },
          { projection: { updatedAt: 1, 'correlation.source.itemId': 1, 'correlation.source.name': 1, _id: 0 } },
        )
        .toArray()
      return jeQuelle(jobs.map((job) => ({ sourceId: job.correlation.source?.itemId ?? null, name: job.correlation.source?.name ?? null, zuletzt: job.updatedAt })))
    },
    async inhaltEntfernen(jobId) {
      const col = await jobsSammlung()
      for (let versuch = 0; versuch < 3; versuch += 1) {
        const job = await col.findOne({ jobId })
        if (!job) return 'nichts-da'
        const alt = job as unknown as Record<string, unknown>
        const plan = planeInhaltEntfernen(alt)
        if (plan.ergebnis !== 'entfernt') return plan.ergebnis
        const set = Object.fromEntries(['steps', 'error', 'trace'].filter((f) => f in plan.neu).map((f) => [f, plan.neu[f]]))
        const unset = Object.fromEntries(Object.keys(alt).filter((f) => !(f in plan.neu)).map((f) => [f, '']))
        // Nur, wenn seit dem Lesen niemand geschrieben hat (jeder Schreibweg setzt Status oder `updatedAt`).
        const res = await col.updateOne(
          { jobId, status: job.status, updatedAt: job.updatedAt },
          { ...(Object.keys(set).length > 0 ? { $set: set } : {}), ...(Object.keys(unset).length > 0 ? { $unset: unset } : {}) } as UpdateFilter<ExternalJob>,
        )
        if (res.matchedCount === 1) return 'entfernt'
      }
      throw new Error('wurde gleichzeitig geändert, der Text ist noch da')
    },
  }
}
