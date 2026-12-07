/**
 * @fileoverview Wartung von `external_jobs` in MongoDB (Welle P4): verwaiste Jobs, Neustart.
 * Filter und Updates unveraendert aus `external-jobs-wartung-repo.ts` vor der Welle.
 */

import 'server-only'
import { workerPoolMongoMatch } from '@/lib/env'
import { jobsSammlung } from './external-jobs-mongo-sammlung'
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
  }
}
