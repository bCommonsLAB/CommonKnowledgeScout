/**
 * @fileoverview Domaene `external_jobs` in MongoDB (Welle P4), Schreibzugriffe.
 * Schnittstelle in `external-jobs-speicher.ts`.
 *
 * Filter und Updates sind die aus `src/lib/external-jobs-repository.ts` vor
 * der Welle, unveraendert; nur Zeitpunkt und Pool kommen von der Fassade.
 * Lesen, Worker und Trace liegen in `external-jobs-mongo-lesen.ts`,
 * `-worker.ts` und `-trace.ts`; `mongoExternalJobs()` setzt sie zusammen.
 */

import 'server-only'
import type { Filter } from 'mongodb'
import { unberuehrtFilter } from '@/lib/external-jobs/job-unberuehrt-filter'
import type { ExternalJob } from '@/types/external-job'
import { mongoJobsLesen } from './external-jobs-mongo-lesen'
import { jobsSammlung, startLockFreiFilter } from './external-jobs-mongo-sammlung'
import { mongoJobsTrace } from './external-jobs-mongo-trace'
import { mongoJobsWorker } from './external-jobs-mongo-worker'
import type { ExternalJobsSpeicher, JobSchreibSpeicher } from './external-jobs-speicher'

type Update = Record<string, unknown>

function secretaryPfade(patch: Record<string, unknown>, jetzt: Date): Record<string, unknown> {
  const set: Record<string, unknown> = { updatedAt: jetzt }
  for (const [k, v] of Object.entries(patch)) set[`parameters.timings.secretary.${k}`] = v
  return set
}

function mongoJobsSchreiben(): JobSchreibSpeicher {
  return {
    async anlegen(job) {
      await (await jobsSammlung()).insertOne(job)
    },
    async loeschen(jobId) {
      const res = await (await jobsSammlung()).deleteOne({ jobId })
      return res.deletedCount === 1
    },
    async felderSetzen(jobId, felder, jetzt) {
      await (await jobsSammlung()).updateOne({ jobId }, { $set: { ...felder, updatedAt: jetzt } })
    },
    async statusSetzen(jobId, status, extra, jetzt, erwartet) {
      const update: Update = { $set: { status, updatedAt: jetzt, ...extra } }
      // `error` komplett entfernen (nicht nur `null` setzen), damit alte Fehler nicht "kleben".
      if (status === 'completed') update.$unset = { error: '' }
      const filter = erwartet === undefined ? { jobId } : { jobId, status: erwartet }
      const res = await (await jobsSammlung()).updateOne(filter, update)
      return res.modifiedCount > 0
    },
    async fehlschlagWennUnberuehrt(jobId, error, jetzt) {
      const res = await (await jobsSammlung()).updateOne(
        unberuehrtFilter(jobId) as unknown as Filter<ExternalJob>,
        { $set: { status: 'failed', updatedAt: jetzt, error } },
      )
      return res.modifiedCount === 1
    },
    async startSperreSetzen(jobId, lock, prozess, jetzt) {
      const res = await (await jobsSammlung()).updateOne(
        startLockFreiFilter(jobId),
        { $set: { startLock: lock, status: 'running', updatedAt: jetzt, workerId: prozess, claimedAt: jetzt } },
      )
      return res.modifiedCount === 1
    },
    async startVersuchZaehlen(jobId, jetzt) {
      const updated = await (await jobsSammlung()).findOneAndUpdate(
        { jobId },
        { $inc: { workerStartAttempts: 1 }, $set: { updatedAt: jetzt } },
        { returnDocument: 'after' },
      )
      return (updated?.workerStartAttempts as number | undefined) ?? null
    },
    async fuerNeustartEinreihen(jobId, jetzt) {
      const res = await (await jobsSammlung()).updateOne(
        { jobId, status: { $ne: 'running' } },
        { $set: { status: 'queued', updatedAt: jetzt, workerStartAttempts: 0 }, $unset: { error: '', processId: '' } },
      )
      return res.modifiedCount === 1
    },
    async logAnhaengen(jobId, eintrag, jetzt) {
      await (await jobsSammlung()).updateOne(
        { jobId },
        { $set: { updatedAt: jetzt }, $push: { logs: { timestamp: jetzt, ...eintrag } } },
      )
    },
    async parameterMischen(jobId, params, jetzt) {
      await (await jobsSammlung()).updateOne(
        { jobId },
        [{ $set: { parameters: { $mergeObjects: ['$parameters', params] }, updatedAt: jetzt } }] as unknown as Update,
      )
    },
    async secretaryZeitenSetzen(jobId, patch, jetzt, nurWennFehlt) {
      // Gezielte Pfade statt mergeParameters (flach), damit vorhandene Felder bleiben.
      const filter = nurWennFehlt === undefined
        ? { jobId }
        : { jobId, [`parameters.timings.secretary.${nurWennFehlt}`]: { $exists: false } }
      const res = await (await jobsSammlung()).updateOne(filter, { $set: secretaryPfade(patch, jetzt) } as unknown as Update)
      return res.modifiedCount > 0
    },
    async schrittAendern(jobId, name, patch, spanId, jetzt) {
      const setObj = Object.fromEntries(Object.entries(patch).map(([k, v]) => [`steps.$.${k}`, v]))
      const setBase: Record<string, unknown> = { ...setObj, updatedAt: jetzt }
      if (patch.status === 'running' && spanId) setBase['trace.currentSpanId'] = spanId
      // Idempotenz: nur patchen, wenn der Schritt noch nicht im Zielstatus ist.
      // $elemMatch garantiert, dass name+status auf DASSELBE Schritt-Element zutreffen
      // (ohne $elemMatch koennten sie verschiedene Elemente treffen).
      const elem: Record<string, unknown> = { name }
      if (patch.status === 'completed') elem.status = { $ne: 'completed' }
      if (patch.status === 'failed') elem.status = { $ne: 'failed' }
      if (patch.status === 'running') elem.status = { $ne: 'running' }
      const filter: Record<string, unknown> = { jobId, steps: { $elemMatch: elem } }
      const res = await (await jobsSammlung()).updateOne(filter, { $set: setBase })
      return res.modifiedCount > 0
    },
    async metaAnhaengen(jobId, meta, source, jetzt) {
      const col = await jobsSammlung()
      await col.updateOne({ jobId }, { $set: { updatedAt: jetzt }, $push: { metaHistory: { at: jetzt, meta, source } } })
      // cumulativeMeta flach mischen
      await col.updateOne(
        { jobId },
        [{ $set: { cumulativeMeta: { $mergeObjects: ['$cumulativeMeta', meta] }, updatedAt: jetzt } }] as unknown as Update,
      )
    },
  }
}

/** Alle Zugriffe der Domaene in MongoDB. */
export function mongoExternalJobs(): ExternalJobsSpeicher {
  return { ...mongoJobsSchreiben(), ...mongoJobsTrace(), ...mongoJobsLesen(), ...mongoJobsWorker() }
}
