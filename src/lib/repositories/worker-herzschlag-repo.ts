/**
 * @fileoverview Repository der Sammlung `worker_heartbeats` (Herzschlag der Job-Prozesse).
 *
 * @description
 * Domäne P4 (`library-lebenszyklus.plan.md` §11). Die Logik (Prozess-Kennung,
 * Schwellen, Timer) liegt in `src/lib/external-jobs/worker-herzschlag.ts`;
 * hier nur Lesen und Schreiben. Alte Herzschläge räumt MongoDB per TTL-Index
 * weg; ein fehlender Herzschlag gilt ohnehin als tot.
 */

import type { Collection } from 'mongodb'
import { getCollection } from '@/lib/mongodb-service'

export const HERZSCHLAG_COLLECTION = 'worker_heartbeats'
const HERZSCHLAG_TTL_SEKUNDEN = 7 * 24 * 3600

export interface WorkerHerzschlag {
  workerId: string
  pool: string
  pid: number
  host: string
  startedAt: Date
  lastSeen: Date
}

let indexBereit: Promise<unknown> | null = null

async function herzschlagCollection(): Promise<Collection<WorkerHerzschlag>> {
  const col = await getCollection<WorkerHerzschlag>(HERZSCHLAG_COLLECTION)
  if (!indexBereit) {
    indexBereit = Promise.all([
      col.createIndex({ workerId: 1 }, { unique: true, name: 'workerId_unique' }),
      col.createIndex({ lastSeen: 1 }, { expireAfterSeconds: HERZSCHLAG_TTL_SEKUNDEN, name: 'lastSeen_ttl' }),
    ])
  }
  await indexBereit
  return col
}

/** Schreibt den Herzschlag eines Prozesses (Upsert auf `workerId`). */
export async function upsertHerzschlag(
  workerId: string,
  felder: { pool: string; pid: number; host: string },
  jetzt: Date,
): Promise<void> {
  const col = await herzschlagCollection()
  await col.updateOne(
    { workerId },
    { $set: { ...felder, lastSeen: jetzt }, $setOnInsert: { startedAt: jetzt } },
    { upsert: true },
  )
}

/** Welche der Kennungen haben einen Herzschlag ab `cutoff`? */
export async function findeLebendeWorkerIds(ids: string[], cutoff: Date): Promise<Set<string>> {
  const col = await herzschlagCollection()
  const rows = await col
    .find({ workerId: { $in: ids }, lastSeen: { $gte: cutoff } }, { projection: { workerId: 1, _id: 0 } })
    .toArray()
  return new Set(rows.map((r) => r.workerId))
}
