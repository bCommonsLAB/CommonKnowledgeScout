/**
 * @fileoverview Wartungs-Zugriffe auf `external_jobs`: verwaiste Jobs, Neustart.
 *
 * @description
 * Domäne P4 (`library-lebenszyklus.plan.md` §11). Ergänzt
 * `src/lib/external-jobs-repository.ts` um die Abfragen, die bis zur Naht
 * (Stufe 3) in `external-jobs/verwaiste-jobs.ts` und in der Start-Route
 * standen; Filter und Updates unverändert. Die Entscheidung, WAS mit einem
 * verwaisten Job geschieht, bleibt in `verwaiste-jobs.ts`.
 */

import { getCollection } from '@/lib/mongodb-service'
import { currentWorkerPoolMongoMatch } from '@/lib/env'
import type { ExternalJob } from '@/types/external-job'

const COLLECTION = 'external_jobs'

export interface VerwaistKandidat {
  jobId: string
  workerId: string
  job_type: string
  operation?: string
  restartRequeues?: number
}

/** Schlüssel eines verwaisten Jobs: nur treffen, solange er noch `running` bei der toten `workerId` ist. */
export interface VerwaistSchluessel {
  jobId: string
  workerId: string
}

/**
 * Laufende Jobs dieses Pools mit fremder `workerId`, geclaimt vor `cutoff`
 * (höchstens 50 je Lauf).
 */
export async function findeVerwaisteKandidaten(eigeneWorkerId: string, cutoff: Date): Promise<VerwaistKandidat[]> {
  const col = await getCollection<ExternalJob>(COLLECTION)
  return (await col
    .find(
      { status: 'running', workerId: { $exists: true, $ne: eigeneWorkerId }, claimedAt: { $lt: cutoff }, ...currentWorkerPoolMongoMatch() },
      { projection: { jobId: 1, workerId: 1, job_type: 1, operation: 1, restartRequeues: 1, _id: 0 } },
    )
    .limit(50)
    .toArray()) as unknown as VerwaistKandidat[]
}

function verwaistFilter(s: VerwaistSchluessel) {
  return { jobId: s.jobId, status: 'running' as const, workerId: s.workerId }
}

/** Zurück auf `queued`, Zähler +1, Sperren gelöscht; true, wenn genau dieser Job getroffen wurde. */
export async function reiheVerwaistenJobNeuEin(s: VerwaistSchluessel, jetzt: Date): Promise<boolean> {
  const col = await getCollection<ExternalJob>(COLLECTION)
  const res = await col.updateOne(verwaistFilter(s), {
    $set: { status: 'queued', updatedAt: jetzt },
    $inc: { restartRequeues: 1 },
    $unset: { workerId: '', claimedAt: '', startLock: '' },
  })
  return res.modifiedCount === 1
}

/** Auf `failed` mit Fehler; true, wenn genau dieser Job getroffen wurde. */
export async function gibVerwaistenJobAuf(
  s: VerwaistSchluessel,
  jetzt: Date,
  error: { code: string; message: string; details: Record<string, unknown> },
): Promise<boolean> {
  const col = await getCollection<ExternalJob>(COLLECTION)
  const res = await col.updateOne(verwaistFilter(s), { $set: { status: 'failed', updatedAt: jetzt, error } })
  return res.modifiedCount === 1
}

/** Löscht die `processId` eines fehlgeschlagenen Jobs, damit neue Callbacks angenommen werden. */
export async function loescheProcessIdFuerNeustart(jobId: string): Promise<void> {
  const col = await getCollection<ExternalJob>(COLLECTION)
  await col.updateOne({ jobId }, { $unset: { processId: '' }, $set: { updatedAt: new Date() } })
}
