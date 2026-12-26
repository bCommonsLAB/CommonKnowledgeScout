/**
 * @fileoverview Domaene `queries` in MongoDB (Server), Welle P3: Fragen-Log und Cache.
 *
 * Schnittstelle in `queries-speicher.ts`; Verwaltung (Gruppen, Verwerfen) in
 * `queries-verwaltung-mongo.ts`. Abfragen unveraendert aus `src/lib/db/queries-*.ts`;
 * die Ausgaben kommen ohne `_id`.
 */

import 'server-only'
import { getCollection } from '@/lib/mongodb-service'
import type { Collection, UpdateFilter, WithId } from 'mongodb'
import type { QueryLog } from '@/types/query-log'
import type { VerbrauchZeile } from '@/lib/verbrauch/rechnen'
import type { FrageZeile } from '@/lib/db/queries-popular'
import { cacheTrefferFilter } from '@/lib/db/query-cache-regel'
import type { FragenSpeicher } from './queries-speicher'
import { mongoFragenVerwaltung, NICHT_ENTFERNT } from './queries-verwaltung-mongo'

const COLLECTION_NAME = 'queries'

export async function getQueriesCollection(): Promise<Collection<QueryLog>> {
  const col = await getCollection<QueryLog>(COLLECTION_NAME)
  try {
    await Promise.all([
      // Basis-Indexe
      col.createIndex({ queryId: 1 }, { unique: true, name: 'queryId_unique' }),
      col.createIndex({ libraryId: 1, createdAt: -1 }, { name: 'library_createdAt_desc' }),
      col.createIndex({ userEmail: 1, createdAt: -1 }, { name: 'user_createdAt_desc' }),
      col.createIndex({ sessionId: 1, createdAt: -1 }, { name: 'sessionId_createdAt_desc' }),
      col.createIndex({ chatId: 1, createdAt: -1 }, { name: 'chatId_createdAt_desc' }),
      // Hash-basierte Indexe für schnelle Cache-Lookups (findQueryByQuestionAndContext)
      col.createIndex(
        { cacheHash: 1, libraryId: 1, userEmail: 1 },
        { name: 'cache_hash_user', partialFilterExpression: { userEmail: { $exists: true }, cacheHash: { $exists: true } } }
      ),
      col.createIndex(
        { cacheHash: 1, libraryId: 1, sessionId: 1 },
        { name: 'cache_hash_session', partialFilterExpression: { sessionId: { $exists: true }, cacheHash: { $exists: true } } }
      ),
    ])
  } catch {
    // Indizes existieren bereits (best effort)
  }
  return col
}

/** Ohne `_id` (Leitplanke 1: keine Treiber-Formen nach aussen). */
export function ohneId<T extends object>(doc: WithId<T> | T | null): T | null {
  if (!doc) return null
  const { _id: _ignoriert, ...rest } = doc as WithId<T>
  return rest as T
}

const LISTEN_FELDER = { _id: 0, queryId: 1, chatId: 1, createdAt: 1, question: 1, shortTitle: 1, mode: 1, status: 1, queryType: 1, answer: 1, references: 1, suggestedQuestions: 1, answerLength: 1, retriever: 1, targetLanguage: 1, character: 1, accessPerspective: 1, socialContext: 1, genderInclusive: 1, facetsSelected: 1, processingLogs: 1, cacheParams: 1 } as const

export function mongoFragen(): FragenSpeicher {
  return {
    async anlegen(log) {
      const col = await getQueriesCollection()
      await col.insertOne({ ...log })
    },
    async schrittAnhaengen(queryId, schritt) {
      const col = await getQueriesCollection()
      const update: UpdateFilter<QueryLog> = { $push: { retrieval: schritt } }
      await col.updateOne({ queryId, ...NICHT_ENTFERNT }, update)
    },
    async teilweiseAendern(queryId, felder) {
      const col = await getQueriesCollection()
      const update: UpdateFilter<QueryLog> = { $set: felder as Record<string, unknown> }
      await col.updateOne({ queryId, ...NICHT_ENTFERNT }, update)
    },
    async lesen(libraryId, queryId) {
      const col = await getQueriesCollection()
      return ohneId(await col.findOne({ queryId, libraryId, ...NICHT_ENTFERNT }))
    },
    async juengste(besitz, ort, limit) {
      const col = await getQueriesCollection()
      const rows = await col.find({ ...besitz, ...ort, ...NICHT_ENTFERNT }, { projection: LISTEN_FELDER }).sort({ createdAt: -1 }).limit(limit).toArray()
      return rows as QueryLog[]
    },
    async loeschen(queryId, bedingung) {
      const col = await getQueriesCollection()
      const result = await col.deleteOne({ queryId, ...bedingung })
      return result.deletedCount > 0
    },
    async cacheTreffer(cacheHash, libraryId) {
      const col = await getQueriesCollection()
      return ohneId(await col.findOne(cacheTrefferFilter(cacheHash, libraryId), { sort: { createdAt: -1 } }))
    },
    async fragenSeit(libraryId, seit, max) {
      const col = await getQueriesCollection()
      return (await col
        .find({ libraryId, createdAt: { $gte: seit } }, { projection: { _id: 0, question: 1, queryType: 1, 'cacheParams.queryType': 1, 'cacheParams.facetsSelected.fileId': 1 }, sort: { createdAt: -1 }, limit: max })
        .toArray()) as unknown as FrageZeile[]
    },
    async verbrauchZeilen(libraryId, von, bis, max) {
      const col = await getQueriesCollection()
      return (await col
        .find(
          { libraryId, createdAt: { $gte: von, $lt: bis }, status: 'ok' },
          {
            projection: { _id: 0, createdAt: 1, userEmail: 1, sessionId: 1, 'tokenUsage.totalTokens': 1, 'tokenUsage.cost': 1, 'retrieval.cacheFound': 1, 'prompt.model': 1, 'cacheParams.llmModel': 1, 'cacheParams.queryType': 1, queryType: 1 },
            sort: { createdAt: -1 },
            limit: max,
          },
        )
        .toArray()) as unknown as VerbrauchZeile[]
    },
    ...mongoFragenVerwaltung(getQueriesCollection),
  }
}
