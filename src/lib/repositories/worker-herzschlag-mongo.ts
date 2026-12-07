/**
 * @fileoverview Domaene `worker_heartbeats` in MongoDB (Welle P4).
 * Alte Herzschlaege raeumt MongoDB per TTL-Index weg. Zugriffe unveraendert
 * aus `worker-herzschlag-repo.ts` vor der Welle.
 */

import 'server-only'
import type { Collection } from 'mongodb'
import { getCollection } from '@/lib/mongodb-service'
import { HERZSCHLAG_TTL_SEKUNDEN, type HerzschlagSpeicher, type WorkerHerzschlag } from './worker-herzschlag-speicher'

export const HERZSCHLAG_COLLECTION = 'worker_heartbeats'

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

export function mongoHerzschlag(): HerzschlagSpeicher {
  return {
    async schreiben(workerId, felder, jetzt) {
      const col = await herzschlagCollection()
      await col.updateOne(
        { workerId },
        { $set: { ...felder, lastSeen: jetzt }, $setOnInsert: { startedAt: jetzt } },
        { upsert: true },
      )
    },
    async lebende(ids, cutoff) {
      const col = await herzschlagCollection()
      const rows = await col
        .find({ workerId: { $in: ids }, lastSeen: { $gte: cutoff } }, { projection: { workerId: 1, _id: 0 } })
        .toArray()
      return new Set(rows.map((r) => r.workerId))
    },
  }
}
