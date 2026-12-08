/**
 * @fileoverview Abschnitte (`kind: 'chunk'`), Zählungen und Löschen im Index.
 *
 * @description
 * Domäne P6 (`library-lebenszyklus.plan.md` §11, §11.10); Abfragen aus den
 * Retrievern (`chunk-summary`, `chunks`) und den Routen `stats`, `ingest` und
 * `index-status`. Unter `mongodb` unverändert, unter `postgres` die Tabelle
 * `index_dokumente`. Meta-Dokumente: `index-meta-lesen.ts`.
 */

import 'server-only'
import type { Document } from 'mongodb'
import { f, type IndexFilter } from './index-filter'
import { inMongoFilter } from './index-filter-mongo'
import { waehleIndex, type IndexOrt } from './index-ort'
import type { IndexProjektion, IndexZeile } from './index-meta-lesen'

/** Alle Abschnitte der Dateien, nach Datei und Reihenfolge (höchstens 10.000). */
export async function findChunksOfFiles(
  ort: IndexOrt,
  args: { user: string; fileIds: string[] },
  projection: IndexProjektion,
): Promise<IndexZeile[]> {
  return waehleIndex<IndexZeile[]>(ort, {
    mongodb: (col) =>
      col
        .find({ kind: 'chunk', libraryId: ort.libraryId, user: args.user, fileId: { $in: args.fileIds } }, { projection })
        .sort({ fileId: 1, chunkIndex: 1 })
        .limit(10000)
        .toArray(),
    postgres: (ix) =>
      ix.finde([f.gleich('kind', 'chunk'), f.gleich('user', args.user), f.einer('fileId', args.fileIds)], {
        projektion: projection,
        sortierung: { fileId: 1, chunkIndex: 1 },
        anzahl: 10000,
      }),
  })
}

/** Abschnitte einer Library über ihre `_id` (Nachbarn eines Treffers), ohne Embedding. */
export async function findChunksByIds(ort: IndexOrt, ids: string[]): Promise<IndexZeile[]> {
  return waehleIndex<IndexZeile[]>(ort, {
    mongodb: (col) =>
      col
        .find({ _id: { $in: ids }, kind: 'chunk', libraryId: ort.libraryId } as Partial<Document>, { projection: { embedding: 0 } })
        .toArray(),
    postgres: (ix) => ix.finde([f.einer('_id', ids), f.gleich('kind', 'chunk')], { projektion: { embedding: 0 } }),
  })
}

export interface IndexAufschluesselung {
  meta: number
  chapterSummary: number
  chunk: number
  uniqueDocs: number
}

/** Zählt Meta-Dokumente, Kapitel und Abschnitte unter dem Filter, dazu eindeutige Dateien. */
export async function countIndexBreakdown(ort: IndexOrt, baseFilter: IndexFilter): Promise<IndexAufschluesselung> {
  return waehleIndex<IndexAufschluesselung>(ort, {
    mongodb: async (col) => {
      const basis = inMongoFilter(baseFilter)
      const [meta, chapterSummary, chunk] = await Promise.all([
        col.countDocuments({ ...basis, kind: 'meta' }),
        col.countDocuments({ ...basis, kind: 'chapterSummary' }),
        col.countDocuments({ ...basis, kind: 'chunk' }),
      ])
      const uniqueDocs = await col.distinct('fileId', { ...basis, kind: 'meta' })
      return { meta, chapterSummary, chunk, uniqueDocs: uniqueDocs.length }
    },
    postgres: async (ix) => {
      const mit = (kind: string): IndexFilter => [...baseFilter, f.gleich('kind', kind)]
      const [meta, chapterSummary, chunk] = await Promise.all([ix.zaehle(mit('meta')), ix.zaehle(mit('chapterSummary')), ix.zaehle(mit('chunk'))])
      const uniqueDocs = await ix.verschiedene('fileId', mit('meta'))
      return { meta, chapterSummary, chunk, uniqueDocs: uniqueDocs.length }
    },
  })
}

/** `libraryId` der ersten Meta-Dokumente unter dem Filter (Diagnose). */
export async function findMetaLibraryIds(ort: IndexOrt, baseFilter: IndexFilter, limit: number): Promise<IndexZeile[]> {
  return waehleIndex<IndexZeile[]>(ort, {
    mongodb: (col) => col.find({ ...inMongoFilter(baseFilter), kind: 'meta' }, { projection: { libraryId: 1 } }).limit(limit).toArray(),
    postgres: (ix) => ix.finde([...baseFilter, f.gleich('kind', 'meta')], { projektion: { libraryId: 1 }, anzahl: limit }),
  })
}

/** Zahl der Vektoren (Abschnitte und Kapitel) und der Meta-Dokumente. */
export async function countVectorAndMetaDocs(ort: IndexOrt): Promise<{ vectorCount: number; metaCount: number }> {
  return waehleIndex(ort, {
    mongodb: async (col) => {
      const vectorCount = await col.countDocuments({ kind: { $in: ['chunk', 'chapterSummary'] } })
      const metaCount = await col.countDocuments({ kind: 'meta' })
      return { vectorCount, metaCount }
    },
    postgres: async (ix) => ({
      vectorCount: await ix.zaehle([f.einer('kind', ['chunk', 'chapterSummary'])]),
      metaCount: await ix.zaehle([f.gleich('kind', 'meta')]),
    }),
  })
}

/** Liegt überhaupt ein Dokument im Index der Library? */
export async function hasIndexDocs(ort: IndexOrt): Promise<boolean> {
  return waehleIndex(ort, {
    mongodb: async (col) => (await col.countDocuments({})) > 0,
    postgres: async (ix) => (await ix.zaehle([], 1)) > 0,
  })
}

/** Löscht alle Index-Dokumente der Library (Meta, Kapitel, Abschnitte). */
export async function deleteAllIndexDocsOfLibrary(ort: IndexOrt): Promise<void> {
  await waehleIndex(ort, {
    mongodb: async (col) => {
      await col.deleteMany({ libraryId: ort.libraryId })
    },
    postgres: async (ix) => {
      await ix.loesche([])
    },
  })
}
