/**
 * @fileoverview Domaene `transcript_segments` in MongoDB (Welle P5): eine
 * Sammlung je Library, `transcript_segments__<libraryId>`. Schnittstelle in
 * `transcript-segments-speicher.ts`; Abfragen unveraendert aus dem Repo.
 */

import 'server-only'
import type { Collection } from 'mongodb'
import { getCollection } from '@/lib/mongodb-service'
import type { TranscriptSegmentsDocument } from './transcript-segments-repo'
import type { TranscriptSegmentsSpeicher } from './transcript-segments-speicher'

const collectionCache = new Map<string, Collection<TranscriptSegmentsDocument>>()
const indexCache = new Set<string>()

export function getTranscriptSegmentsCollectionName(libraryId: string): string {
  return `transcript_segments__${libraryId}`
}

async function getCol(libraryId: string): Promise<Collection<TranscriptSegmentsDocument>> {
  const name = getTranscriptSegmentsCollectionName(libraryId)
  const cached = collectionCache.get(name)
  if (cached) return cached
  const col = await getCollection<TranscriptSegmentsDocument>(name)
  collectionCache.set(name, col)
  return col
}

async function ensureIndexes(libraryId: string): Promise<void> {
  const name = getTranscriptSegmentsCollectionName(libraryId)
  if (indexCache.has(name)) return
  const col = await getCol(libraryId)
  await col.createIndex({ libraryId: 1, sourceId: 1 }, { unique: true })
  indexCache.add(name)
}

export function mongoTranscriptSegments(): TranscriptSegmentsSpeicher {
  return {
    async speichere(args, jetzt) {
      await ensureIndexes(args.libraryId)
      const col = await getCol(args.libraryId)
      const { libraryId, sourceId, ...rest } = args
      await col.updateOne(
        { libraryId, sourceId },
        { $set: { ...rest, updatedAt: jetzt }, $setOnInsert: { libraryId, sourceId, createdAt: jetzt } },
        { upsert: true },
      )
    },
    async lies(libraryId, sourceId) {
      return (await getCol(libraryId)).findOne({ libraryId, sourceId }, { projection: { _id: 0 } })
    },
    async ersetzeSegmente(libraryId, sourceId, segments, jetzt) {
      const res = await (await getCol(libraryId)).updateOne({ libraryId, sourceId }, { $set: { segments, updatedAt: jetzt } })
      return res.matchedCount > 0
    },
    async schluesselNeu(libraryId, alteSourceId, neueSourceId, jetzt) {
      const res = await (await getCol(libraryId)).updateMany(
        { libraryId, sourceId: alteSourceId },
        { $set: { sourceId: neueSourceId, updatedAt: jetzt } },
      )
      return res.modifiedCount
    },
    async loesche(libraryId, sourceId) {
      await (await getCol(libraryId)).deleteOne({ libraryId, sourceId })
    },
  }
}
