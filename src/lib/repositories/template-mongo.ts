/**
 * @fileoverview Domaene `templates` in MongoDB (Server). Schnittstelle in
 * `template-speicher.ts`.
 */

import 'server-only'
import type { Collection, Filter } from 'mongodb'
import { getCollection } from '@/lib/mongodb-service'
import type { TemplateDocument } from '@/lib/templates/template-types'
import type { TemplateSpeicher } from './template-speicher'

const COLLECTION_NAME = 'templates'
let collectionCache: Collection<TemplateDocument> | null = null

async function sammlung(): Promise<Collection<TemplateDocument>> {
  if (collectionCache) return collectionCache
  const col = await getCollection<TemplateDocument>(COLLECTION_NAME)
  try {
    await Promise.all([
      // Vorlagen-Namen sind je Library eindeutig.
      col.createIndex({ libraryId: 1, name: 1 }, { unique: true, name: 'libraryId_name_unique' }),
      col.createIndex({ libraryId: 1 }, { name: 'libraryId' }),
      col.createIndex({ user: 1 }, { name: 'user' }),
      col.createIndex({ updatedAt: -1 }, { name: 'updatedAt_desc' }),
    ])
  } catch (error) {
    // Ein Index mit anderen Optionen kann schon bestehen; das Lesen geht trotzdem.
    console.debug('[template-mongo] Index-Erstellung:', error instanceof Error ? error.message : String(error))
  }
  collectionCache = col
  return col
}

function mitGrenze(id: string, libraryId: string | undefined): Filter<TemplateDocument> {
  return libraryId === undefined ? { _id: id } : { _id: id, libraryId }
}

export function mongoTemplates(): TemplateSpeicher {
  return {
    async liste({ libraryId, kind }) {
      const filter: Filter<TemplateDocument> = libraryId === undefined ? {} : { libraryId }
      if (kind === 'schema') filter.$or = [{ kind: 'schema' }, { kind: { $exists: false } }]
      else if (kind === 'wizard') filter.kind = 'wizard'
      return (await sammlung()).find(filter).sort({ updatedAt: -1 }).toArray()
    },
    async finde(id, libraryId) {
      return (await sammlung()).findOne(mitGrenze(id, libraryId))
    },
    async legeAn(doc) {
      await (await sammlung()).insertOne(doc)
    },
    async aendere(id, libraryId, aenderung) {
      const ergebnis = await (await sammlung()).findOneAndUpdate(mitGrenze(id, libraryId), { $set: aenderung }, { returnDocument: 'after' })
      return ergebnis || null
    },
    async loesche(id, libraryId) {
      return (await (await sammlung()).deleteOne(mitGrenze(id, libraryId))).deletedCount > 0
    },
  }
}
