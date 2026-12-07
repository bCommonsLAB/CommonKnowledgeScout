/**
 * @fileoverview Verwaltungssicht auf das Fragen-Log in MongoDB (Server), Welle P3.
 *
 * Teil der Mongo-Umsetzung von `queries-speicher.ts` (eingebunden in
 * `queries-mongo.ts`). Abfragen unveraendert aus `src/lib/db/queries-verwaltung.ts`:
 * Gruppen je Cache-Hash, gueltige Antworten zaehlen, verwerfen (nie loeschen).
 */

import 'server-only'
import type { Collection, Filter } from 'mongodb'
import type { QueryLog } from '@/types/query-log'
import type { StoryTopicsData } from '@/types/story-topics'
import type { FragenLogGruppe } from '@/lib/db/queries-verwaltung'
import type { FragenSpeicher } from './queries-speicher'

/** `null` matcht fehlend UND null — das Feld fehlt an allen Einträgen vor dieser Welle. */
const NICHT_VERWORFEN = { cacheInvalidatedAt: null as unknown as Date }

/**
 * Antwort oder Themenübersicht vorhanden — nur solche Einträge sind Cache-Kandidaten.
 * `null` steht ausdrücklich in `$nin`: der Mongo-Treiber schreibt `undefined`
 * als null, und ein Fehler-Log mit `answer: null` darf keine Antwort sein.
 */
const MIT_ANTWORT: Filter<QueryLog> = {
  $or: [
    { answer: { $nin: ['', null as unknown as string] } },
    { storyTopicsData: { $exists: true, $ne: null as unknown as StoryTopicsData } },
  ],
}

function regexSicher(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

type Verwaltung = Pick<FragenSpeicher, 'gruppen' | 'gueltigeAntworten' | 'verwerfen' | 'eintragOhneErsteller'>

export function mongoFragenVerwaltung(sammlung: () => Promise<Collection<QueryLog>>): Verwaltung {
  return {
    async gruppen(filter, max) {
      const col = await sammlung()
      const match: Record<string, unknown> = { libraryId: filter.libraryId, ...MIT_ANTWORT }
      const suche = filter.suche?.trim()
      if (suche) match.question = { $regex: regexSicher(suche), $options: 'i' }
      if (filter.nurTreffer) match.cacheInvalidatedAt = null
      return col
        .aggregate<FragenLogGruppe>([
          { $match: match },
          { $sort: { createdAt: -1 } },
          {
            $group: {
              _id: { $ifNull: ['$cacheHash', '$queryId'] },
              queryId: { $first: '$queryId' },
              question: { $first: '$question' },
              shortTitle: { $first: '$shortTitle' },
              createdAt: { $first: '$createdAt' },
              status: { $first: '$status' },
              cacheHash: { $first: '$cacheHash' },
              cacheParams: { $first: '$cacheParams' },
              cacheInvalidatedAt: { $first: '$cacheInvalidatedAt' },
              anzahlQuellen: { $first: { $size: { $ifNull: ['$references', []] } } },
              anzahlEintraege: { $sum: 1 },
            },
          },
          { $sort: { createdAt: -1 } },
          { $limit: max },
          { $project: { _id: 0 } },
        ])
        .toArray()
    },
    async gueltigeAntworten(libraryId) {
      const col = await sammlung()
      const rows = await col
        .aggregate<{ anzahl: number }>([
          { $match: { libraryId, ...MIT_ANTWORT, ...NICHT_VERWORFEN } },
          { $group: { _id: { $ifNull: ['$cacheHash', '$queryId'] } } },
          { $count: 'anzahl' },
        ])
        .toArray()
      return rows[0]?.anzahl ?? 0
    },
    async verwerfen(libraryId, ziel, zeitpunkt) {
      const col = await sammlung()
      const noch: Filter<QueryLog> = { libraryId, ...NICHT_VERWORFEN, ...MIT_ANTWORT }
      if ('alle' in ziel) {
        const r = await col.updateMany(noch, { $set: { cacheInvalidatedAt: zeitpunkt } })
        return { verworfen: r.modifiedCount }
      }
      const treffer = await col
        .find({ libraryId, queryId: { $in: ziel.queryIds } }, { projection: { _id: 0, queryId: 1, cacheHash: 1 } })
        .toArray()
      const hashes = [...new Set(treffer.map((t) => t.cacheHash).filter((h): h is string => typeof h === 'string' && h.length > 0))]
      const ohneHash = treffer.filter((t) => !t.cacheHash).map((t) => t.queryId)
      if (hashes.length === 0 && ohneHash.length === 0) return { verworfen: 0, gefunden: 0 }
      const r = await col.updateMany(
        { ...noch, $and: [MIT_ANTWORT, { $or: [{ cacheHash: { $in: hashes } }, { queryId: { $in: ohneHash } }] }] },
        { $set: { cacheInvalidatedAt: zeitpunkt } },
      )
      return { verworfen: r.modifiedCount, gefunden: treffer.length }
    },
    async eintragOhneErsteller(libraryId, queryId) {
      const col = await sammlung()
      const log = await col.findOne({ queryId, libraryId }, { projection: { _id: 0, userEmail: 0, sessionId: 0 } })
      return log ?? null
    },
  }
}
