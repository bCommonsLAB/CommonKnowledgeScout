/**
 * @fileoverview Abschnitte (`kind: 'chunk'`), Zählungen und Löschen im Index.
 *
 * @description
 * Domäne P6 (`library-lebenszyklus.plan.md` §11); Abfragen unverändert aus
 * den Retrievern (`chunk-summary`, `chunks`) und den Routen `stats`,
 * `ingest` und `index-status` übernommen. Meta-Dokumente:
 * `index-meta-lesen.ts`.
 */

import type { Document } from 'mongodb'
import { getCollectionOnly } from './vector-repo'
import type { IndexFilter, IndexProjektion, IndexZeile } from './index-meta-lesen'

/** Alle Abschnitte der Dateien, nach Datei und Reihenfolge (höchstens 10.000). */
export async function findChunksOfFiles(
  libraryKey: string,
  args: { libraryId: string; user: string; fileIds: string[] },
  projection: IndexProjektion,
): Promise<IndexZeile[]> {
  const col = await getCollectionOnly(libraryKey)
  return col
    .find({ kind: 'chunk', libraryId: args.libraryId, user: args.user, fileId: { $in: args.fileIds } }, { projection })
    .sort({ fileId: 1, chunkIndex: 1 })
    .limit(10000)
    .toArray()
}

/** Abschnitte einer Library über ihre `_id` (Nachbarn eines Treffers), ohne Embedding. */
export async function findChunksByIds(libraryKey: string, libraryId: string, ids: string[]): Promise<IndexZeile[]> {
  const col = await getCollectionOnly(libraryKey)
  return col
    .find({ _id: { $in: ids }, kind: 'chunk', libraryId } as Partial<Document>, { projection: { embedding: 0 } })
    .toArray()
}

export interface IndexAufschluesselung {
  meta: number
  chapterSummary: number
  chunk: number
  uniqueDocs: number
}

/** Zählt Meta-Dokumente, Kapitel und Abschnitte unter dem Filter, dazu eindeutige Dateien. */
export async function countIndexBreakdown(libraryKey: string, baseFilter: IndexFilter): Promise<IndexAufschluesselung> {
  const col = await getCollectionOnly(libraryKey)
  const [meta, chapterSummary, chunk] = await Promise.all([
    col.countDocuments({ ...baseFilter, kind: 'meta' }),
    col.countDocuments({ ...baseFilter, kind: 'chapterSummary' }),
    col.countDocuments({ ...baseFilter, kind: 'chunk' }),
  ])
  const uniqueDocs = await col.distinct('fileId', { ...baseFilter, kind: 'meta' })
  return { meta, chapterSummary, chunk, uniqueDocs: uniqueDocs.length }
}

/** `libraryId` der ersten Meta-Dokumente unter dem Filter (Diagnose). */
export async function findMetaLibraryIds(libraryKey: string, baseFilter: IndexFilter, limit: number): Promise<IndexZeile[]> {
  const col = await getCollectionOnly(libraryKey)
  return col.find({ ...baseFilter, kind: 'meta' }, { projection: { libraryId: 1 } }).limit(limit).toArray()
}

/** Zahl der Vektoren (Abschnitte und Kapitel) und der Meta-Dokumente. */
export async function countVectorAndMetaDocs(libraryKey: string): Promise<{ vectorCount: number; metaCount: number }> {
  const col = await getCollectionOnly(libraryKey)
  const vectorCount = await col.countDocuments({ kind: { $in: ['chunk', 'chapterSummary'] } })
  const metaCount = await col.countDocuments({ kind: 'meta' })
  return { vectorCount, metaCount }
}

/** Liegt überhaupt ein Dokument in der Index-Sammlung? */
export async function hasIndexDocs(libraryKey: string): Promise<boolean> {
  const col = await getCollectionOnly(libraryKey)
  return (await col.countDocuments({})) > 0
}

/** Löscht alle Index-Dokumente der Library (Meta, Kapitel, Abschnitte). */
export async function deleteAllIndexDocsOfLibrary(libraryKey: string, libraryId: string): Promise<void> {
  const col = await getCollectionOnly(libraryKey)
  await col.deleteMany({ libraryId })
}
