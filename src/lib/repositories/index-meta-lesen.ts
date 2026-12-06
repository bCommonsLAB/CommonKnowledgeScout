/**
 * @fileoverview Lesezugriffe auf Meta-Dokumente des Index (`kind: 'meta'`).
 *
 * @description
 * Domäne P6 (`library-lebenszyklus.plan.md` §11). Bis zur Naht (Stufe 3)
 * holten sich Routen, Retriever und Graph-Dienste die rohe Sammlung über
 * `getCollectionOnly` und fragten selbst ab; die Abfragen stehen jetzt hier,
 * unverändert. Meta-`_id`-Schema: `${fileId}-meta`.
 *
 * Zwei Mongo-Formen bleiben bis P6 an der Schnittstelle (§11.3): der
 * `libraryKey` (Name der Index-Sammlung) und Filter aus Facetten, Suche und
 * Veröffentlichung (`IndexFilter`). Die Drizzle-Umsetzung übersetzt beide.
 */

import type { Document } from 'mongodb'
import { getCollectionOnly } from './vector-repo'

/** Ein Index-Dokument, wie die Sammlung es liefert. */
export type IndexZeile = Document
/** Filter in Mongo-Form (Facetten, Suche, Veröffentlichung). */
export type IndexFilter = Record<string, unknown>
/** Felder, die geladen (1) oder ausgelassen (0) werden. */
export type IndexProjektion = Record<string, number>

function metaId(fileId: string): string {
  return `${fileId}-meta`
}

export async function countMetaDocs(libraryKey: string): Promise<number> {
  const col = await getCollectionOnly(libraryKey)
  return col.countDocuments({ kind: 'meta' })
}

/** Das Meta-Dokument einer Datei mit den genannten Feldern; null, wenn es keins gibt. */
export async function findMetaDoc(
  libraryKey: string,
  fileId: string,
  projection: IndexProjektion,
): Promise<IndexZeile | null> {
  const col = await getCollectionOnly(libraryKey)
  return col.findOne({ _id: metaId(fileId), kind: 'meta' } as Partial<Document>, { projection })
}

/** Meta-Dokumente mehrerer Dateien über ihre Meta-`_id`. */
export async function findMetaDocsByFileIds(
  libraryKey: string,
  fileIds: string[],
  projection: IndexProjektion,
): Promise<IndexZeile[]> {
  const col = await getCollectionOnly(libraryKey)
  return col
    .find({ _id: { $in: fileIds.map(metaId) }, kind: 'meta' } as unknown as Document, { projection })
    .toArray()
}

/** Meta-Dokumente mehrerer Dateien einer Library über das Feld `fileId`. */
export async function findLibraryMetaDocsOfFiles(
  libraryKey: string,
  libraryId: string,
  fileIds: string[],
  projection: IndexProjektion,
): Promise<IndexZeile[]> {
  const col = await getCollectionOnly(libraryKey)
  return col.find({ kind: 'meta', libraryId, fileId: { $in: fileIds } }, { projection }).toArray()
}

/** Alle Meta-Dokumente einer Library (optional begrenzt). */
export async function findLibraryMetaDocs(
  libraryKey: string,
  libraryId: string,
  projection: IndexProjektion,
  limit?: number,
): Promise<IndexZeile[]> {
  const col = await getCollectionOnly(libraryKey)
  const cursor = col.find({ kind: 'meta', libraryId } as unknown as Document, { projection })
  return (limit !== undefined ? cursor.limit(limit) : cursor).toArray()
}

/** Meta-Dokumente einer Library, deren Feld einen der Werte trägt. */
export async function findLibraryMetaDocsByFieldValues(
  libraryKey: string,
  libraryId: string,
  feld: string,
  werte: unknown[],
): Promise<IndexZeile[]> {
  const col = await getCollectionOnly(libraryKey)
  return col
    .find({ kind: 'meta', libraryId, [feld]: { $in: werte } }, { projection: { fileId: 1, [feld]: 1, _id: 0 } })
    .toArray()
}

/** Meta-Dokumente mit einem der Kurztitel (`docMetaJson.shortTitle`). */
export async function findMetaDocsByShortTitles(libraryKey: string, shortTitles: string[]): Promise<IndexZeile[]> {
  const col = await getCollectionOnly(libraryKey)
  return col
    .find(
      { kind: 'meta', 'docMetaJson.shortTitle': { $in: shortTitles } },
      { projection: { fileId: 1, 'docMetaJson.shortTitle': 1, _id: 0 } },
    )
    .toArray()
}

/** Meta-Dokument mit dem Slug (`docMetaJson.slug`, als Objekt gespeichert). */
export async function findMetaDocBySlug(libraryKey: string, slug: string): Promise<IndexZeile | null> {
  const col = await getCollectionOnly(libraryKey)
  return col.findOne(
    { kind: 'meta', 'docMetaJson.slug': slug },
    { projection: { _id: 0, fileId: 1, fileName: 1, docMetaJson: 1 } },
  )
}

/** Meta-Dokumente für die Slug-Suche von Hand (docMetaJson als String gespeichert). */
export async function listMetaDocsForSlugScan(libraryKey: string, limit: number): Promise<IndexZeile[]> {
  const col = await getCollectionOnly(libraryKey)
  return col
    .find({ kind: 'meta' }, { projection: { _id: 0, fileId: 1, fileName: 1, docMetaJson: 1 } })
    .limit(limit)
    .toArray()
}

/** Index-Dokumente nach einem Filter (Galerie, Teppich, Massenaktionen). */
export async function findIndexDocsByFilter(
  libraryKey: string,
  filter: IndexFilter,
  projection?: IndexProjektion,
): Promise<IndexZeile[]> {
  const col = await getCollectionOnly(libraryKey)
  return col.find(filter as unknown as Document, projection ? { projection } : undefined).toArray()
}

/**
 * Meta-Dokumente, die zusätzlich zum Filter passen (Welle P3: aus
 * `queries-repo` hierher, Cache-Hash zählt gefilterte Dokumente). Leerer
 * Filter zählt alle Meta-Dokumente.
 */
export async function countMetaDocsByFilter(libraryKey: string, filter: IndexFilter): Promise<number> {
  const col = await getCollectionOnly(libraryKey)
  return col.countDocuments({ kind: 'meta', ...filter })
}
