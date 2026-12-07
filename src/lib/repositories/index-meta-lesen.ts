/**
 * @fileoverview Lesezugriffe auf Meta-Dokumente des Index (`kind: 'meta'`).
 *
 * @description
 * Domäne P6 (`library-lebenszyklus.plan.md` §11, §11.10). Die Repos bekommen
 * den `IndexOrt` (Library-Kennung) und Filter als Beschreibung
 * (`index-filter.ts`). Unter `mongodb` laufen dieselben Abfragen wie vor P6
 * (Filter über `inMongoFilter`), unter `postgres` die Tabelle
 * `index_dokumente`. Meta-`_id`-Schema: `${fileId}-meta`.
 */

import 'server-only'
import type { Document } from 'mongodb'
import { f, type IndexFilter } from './index-filter'
import { inMongoFilter } from './index-filter-mongo'
import { indexLesen, waehleIndex, type IndexOrt } from './index-ort'
import { indexWeb } from './index-web'
import type { IndexProjektion } from './index-sql-hilfen'

/** Ein Index-Dokument, wie die Sammlung es liefert. */
export type IndexZeile = Document
export type { IndexFilter } from './index-filter'
export type { IndexProjektion } from './index-sql-hilfen'

function metaId(fileId: string): string {
  return `${fileId}-meta`
}

const META = f.gleich('kind', 'meta')

export async function countMetaDocs(ort: IndexOrt): Promise<number> {
  return indexLesen(ort, indexWeb.countMetaDocs(), () => waehleIndex(ort, {
    mongodb: (col) => col.countDocuments({ kind: 'meta' }),
    postgres: (ix) => ix.zaehle([META]),
  }))
}

/** Das Meta-Dokument einer Datei mit den genannten Feldern; null, wenn es keins gibt. */
export async function findMetaDoc(ort: IndexOrt, fileId: string, projection: IndexProjektion): Promise<IndexZeile | null> {
  return indexLesen(ort, indexWeb.findMetaDoc(fileId, projection), () => waehleIndex<IndexZeile | null>(ort, {
    mongodb: (col) => col.findOne({ _id: metaId(fileId), kind: 'meta' } as Partial<Document>, { projection }),
    postgres: (ix) => ix.eins([f.gleich('_id', metaId(fileId)), META], projection),
  }))
}

/** Meta-Dokumente mehrerer Dateien über ihre Meta-`_id`. */
export async function findMetaDocsByFileIds(ort: IndexOrt, fileIds: string[], projection: IndexProjektion): Promise<IndexZeile[]> {
  return waehleIndex<IndexZeile[]>(ort, {
    mongodb: (col) =>
      col.find({ _id: { $in: fileIds.map(metaId) }, kind: 'meta' } as unknown as Document, { projection }).toArray(),
    postgres: (ix) => ix.finde([f.einer('_id', fileIds.map(metaId)), META], { projektion: projection }),
  })
}

/** Meta-Dokumente mehrerer Dateien einer Library über das Feld `fileId`. */
export async function findLibraryMetaDocsOfFiles(ort: IndexOrt, fileIds: string[], projection: IndexProjektion): Promise<IndexZeile[]> {
  return waehleIndex<IndexZeile[]>(ort, {
    mongodb: (col) => col.find({ kind: 'meta', libraryId: ort.libraryId, fileId: { $in: fileIds } }, { projection }).toArray(),
    postgres: (ix) => ix.finde([META, f.einer('fileId', fileIds)], { projektion: projection }),
  })
}

/** Alle Meta-Dokumente einer Library (optional begrenzt). */
export async function findLibraryMetaDocs(ort: IndexOrt, projection: IndexProjektion, limit?: number): Promise<IndexZeile[]> {
  return waehleIndex<IndexZeile[]>(ort, {
    mongodb: (col) => {
      const cursor = col.find({ kind: 'meta', libraryId: ort.libraryId } as unknown as Document, { projection })
      return (limit !== undefined ? cursor.limit(limit) : cursor).toArray()
    },
    postgres: (ix) => ix.finde([META], { projektion: projection, anzahl: limit }),
  })
}

/** Meta-Dokumente einer Library, deren Feld einen der Werte trägt. */
export async function findLibraryMetaDocsByFieldValues(
  ort: IndexOrt,
  feld: string,
  werte: Array<string | number | boolean | null>,
): Promise<IndexZeile[]> {
  const projection = { fileId: 1, [feld]: 1, _id: 0 }
  return waehleIndex<IndexZeile[]>(ort, {
    mongodb: (col) => col.find({ kind: 'meta', libraryId: ort.libraryId, [feld]: { $in: werte } }, { projection }).toArray(),
    postgres: (ix) => ix.finde([META, f.einer(feld, werte)], { projektion: projection }),
  })
}

/** Meta-Dokumente mit einem der Kurztitel (`docMetaJson.shortTitle`). */
export async function findMetaDocsByShortTitles(ort: IndexOrt, shortTitles: string[]): Promise<IndexZeile[]> {
  const projection = { fileId: 1, 'docMetaJson.shortTitle': 1, _id: 0 }
  return waehleIndex<IndexZeile[]>(ort, {
    mongodb: (col) => col.find({ kind: 'meta', 'docMetaJson.shortTitle': { $in: shortTitles } }, { projection }).toArray(),
    postgres: (ix) => ix.finde([META, f.einer('docMetaJson.shortTitle', shortTitles)], { projektion: projection }),
  })
}

const SLUG_FELDER = { _id: 0, fileId: 1, fileName: 1, docMetaJson: 1 }

/** Meta-Dokument mit dem Slug (`docMetaJson.slug`, als Objekt gespeichert). */
export async function findMetaDocBySlug(ort: IndexOrt, slug: string): Promise<IndexZeile | null> {
  return indexLesen(ort, indexWeb.findMetaDocBySlug(slug), () => waehleIndex<IndexZeile | null>(ort, {
    mongodb: (col) => col.findOne({ kind: 'meta', 'docMetaJson.slug': slug }, { projection: SLUG_FELDER }),
    postgres: (ix) => ix.eins([META, f.gleich('docMetaJson.slug', slug)], SLUG_FELDER),
  }))
}

/** Meta-Dokumente für die Slug-Suche von Hand (docMetaJson als String gespeichert). */
export async function listMetaDocsForSlugScan(ort: IndexOrt, limit: number): Promise<IndexZeile[]> {
  return indexLesen(ort, indexWeb.listMetaDocsForSlugScan(limit), () => waehleIndex<IndexZeile[]>(ort, {
    mongodb: (col) => col.find({ kind: 'meta' }, { projection: SLUG_FELDER }).limit(limit).toArray(),
    postgres: (ix) => ix.finde([META], { projektion: SLUG_FELDER, anzahl: limit }),
  }))
}

/** Index-Dokumente nach einem Filter (Galerie, Teppich, Massenaktionen). */
export async function findIndexDocsByFilter(ort: IndexOrt, filter: IndexFilter, projection?: IndexProjektion): Promise<IndexZeile[]> {
  return waehleIndex<IndexZeile[]>(ort, {
    mongodb: (col) => col.find(inMongoFilter(filter) as Document, projection ? { projection } : undefined).toArray(),
    postgres: (ix) => ix.finde(filter, { projektion: projection }),
  })
}

/**
 * Meta-Dokumente, die zusätzlich zum Filter passen (Cache-Hash zählt
 * gefilterte Dokumente). Leerer Filter zählt alle Meta-Dokumente.
 */
export async function countMetaDocsByFilter(ort: IndexOrt, filter: IndexFilter): Promise<number> {
  return waehleIndex(ort, {
    mongodb: (col) => col.countDocuments({ kind: 'meta', ...inMongoFilter(filter) }),
    postgres: (ix) => ix.zaehle([META, ...filter]),
  })
}
