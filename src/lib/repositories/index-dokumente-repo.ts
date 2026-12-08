/**
 * @fileoverview Lesesicht auf die Dokumente im Index einer Library (ADR 0015, Stufe 1).
 *
 * @description
 * „Im Index" heisst: Es gibt ein Meta-Dokument (`kind: 'meta'`) in der
 * Vektor-Sammlung der Library. Diese Sicht liefert, was die Verzeichnis-Schritte
 * (Embedding-Dateien, Veroeffentlichungsstand im Frontmatter) je Dokument
 * brauchen — in Seiten, sortiert nach `fileId`, damit ein Aufrufer mit
 * Zeitlimit dort weitermachen kann, wo er aufgehoert hat. Welle P6: unter
 * `postgres` dieselben Abfragen auf `index_dokumente` (§11.10).
 *
 * @module repositories
 */

import 'server-only'
import type { Document, Filter } from 'mongodb'
import { UEBERSETZUNGS_FELDER } from '@/lib/ingestion/uebersetzungen-bewahren'
import { f, type IndexFilter } from './index-filter'
import { waehleIndex, type IndexOrt } from './index-ort'

export interface IndexDokument {
  fileId: string
  fileName: string | null
  /** Zeitpunkt des letzten Ingests (ISO); null = Bestand ohne Zeitstempel. */
  upsertedAt: string | null
  /** Angaben des Twin-Kerns am eingelesenen Frontmatter; fehlen bei aelterem Bestand. */
  vorlage: string | null
  sprache: string | null
  /** `docMetaJson.publication`, wie gespeichert; null = kein Eintrag. */
  publication: Record<string, unknown> | null
}

function text(wert: unknown): string | null {
  return typeof wert === 'string' && wert.trim() !== '' ? wert : null
}

export interface IndexSeite {
  dokumente: IndexDokument[]
  /** `fileId`, ab der die naechste Seite beginnt; null = Ende erreicht. */
  weiterAb: string | null
}

export async function listeIndexDokumente(args: {
  ort: IndexOrt
  fileIds?: string[]
  /** Nur Dokumente mit `fileId` groesser als dieser Wert. */
  ab?: string
  anzahl: number
}): Promise<IndexSeite> {
  const projection = {
    fileId: 1, fileName: 1, upsertedAt: 1,
    'docMetaJson.template': 1, 'docMetaJson.language': 1, 'docMetaJson.publication': 1,
  }
  const zeilen = await waehleIndex<Document[]>(args.ort, {
    mongodb: (col) => {
      const filter: Filter<Document> = { kind: 'meta', libraryId: args.ort.libraryId }
      const fileId: Record<string, unknown> = {}
      if (args.fileIds) fileId.$in = args.fileIds
      if (args.ab !== undefined) fileId.$gt = args.ab
      if (Object.keys(fileId).length > 0) filter.fileId = fileId
      return col.find(filter, { projection }).sort({ fileId: 1 }).limit(args.anzahl + 1).toArray()
    },
    postgres: (ix) => {
      const filter: IndexFilter = [f.gleich('kind', 'meta')]
      if (args.fileIds) filter.push(f.einer('fileId', args.fileIds))
      if (args.ab !== undefined) filter.push(f.groesser('fileId', args.ab))
      return ix.finde(filter, { projektion: projection, sortierung: { fileId: 1 }, anzahl: args.anzahl + 1 })
    },
  })
  const seite = zeilen.slice(0, args.anzahl)
  const dokumente = seite.map((zeile): IndexDokument => {
    const meta = (zeile.docMetaJson ?? {}) as Record<string, unknown>
    const publication = meta.publication
    return {
      fileId: String(zeile.fileId),
      fileName: text(zeile.fileName),
      upsertedAt: text(zeile.upsertedAt),
      vorlage: text(meta.template),
      sprache: text(meta.language),
      publication: publication && typeof publication === 'object' ? (publication as Record<string, unknown>) : null,
    }
  })
  return {
    dokumente,
    weiterAb: zeilen.length > args.anzahl && dokumente.length > 0 ? dokumente[dokumente.length - 1].fileId : null,
  }
}

/** Ein gespeicherter Vektor eines Dokuments, mit den Feldern, die die Embedding-Datei traegt. */
export interface IndexVektor {
  kind: string
  chunkIndex: number | null
  embedding: number[]
  text: string | null
  startChar: number | null
  endChar: number | null
  page: number | null
  headingContext: string | null
  /**
   * Weitere Angaben, soweit gesetzt: Herkunft aus einem Anhang (`sourceType`,
   * `anhangIndex`, `anhangTitle`, `anhangQuelle`) und bei Kapitel-Vektoren das
   * Kapitel (`chapterId`, `chapterTitle`, `chapterOrder`, `startChunk`, `endChunk`, `keywords`).
   */
  anhang: Record<string, unknown>
}

const ANHANG_FELDER = ['sourceType', 'anhangIndex', 'anhangTitle', 'anhangQuelle'] as const
/** Nur an Kapitel-Vektoren gelesen: An Abschnitten koennte z. B. `keywords` eine Facette sein. */
const KAPITEL_FELDER = ['chapterId', 'chapterTitle', 'chapterOrder', 'startChunk', 'endChunk', 'keywords'] as const

function zahl(wert: unknown): number | null {
  return typeof wert === 'number' && Number.isFinite(wert) ? wert : null
}

/** Alle Dokumente der Quelle, die einen Vektor tragen (Abschnitte, Kapitel, Meta-Dokument). */
export async function ladeIndexVektoren(ort: IndexOrt, fileId: string): Promise<IndexVektor[]> {
  const projection: Record<string, 1> = { kind: 1, chunkIndex: 1, embedding: 1, text: 1, startChar: 1, endChar: 1, page: 1, headingContext: 1 }
  for (const feld of [...ANHANG_FELDER, ...KAPITEL_FELDER]) projection[feld] = 1
  const zeilen = await waehleIndex<Document[]>(ort, {
    mongodb: (col) => col.find({ fileId, embedding: { $type: 'array' } }, { projection }).toArray(),
    postgres: (ix) => ix.finde([f.gleich('fileId', fileId), f.istListe('embedding')], { projektion: projection }),
  })
  return zeilen.map((zeile): IndexVektor => {
    const anhang: Record<string, unknown> = {}
    for (const feld of zeile.kind === 'chapterSummary' ? [...ANHANG_FELDER, ...KAPITEL_FELDER] : ANHANG_FELDER) {
      if (zeile[feld] !== undefined && zeile[feld] !== null) anhang[feld] = zeile[feld]
    }
    return {
      kind: String(zeile.kind),
      chunkIndex: zahl(zeile.chunkIndex),
      embedding: zeile.embedding as number[],
      text: typeof zeile.text === 'string' ? zeile.text : null,
      startChar: zahl(zeile.startChar), endChar: zahl(zeile.endChar), page: zahl(zeile.page),
      headingContext: text(zeile.headingContext),
      anhang,
    }
  })
}

/** Das Meta-Dokument der Quelle (ueber das Feld `fileId`) mit den genannten Feldern. */
function metaMitFeldern(ort: IndexOrt, fileId: string, projection: Record<string, 1>): Promise<Document | null> {
  return waehleIndex<Document | null>(ort, {
    mongodb: (col) => col.findOne({ fileId, kind: 'meta' }, { projection }),
    postgres: (ix) => ix.eins([f.gleich('fileId', fileId), f.gleich('kind', 'meta')], projection),
  })
}

/** Der beim Ingest abgelegte Body (`docMetaJson.markdown`); null = nicht vorhanden. */
export async function ladeIndexMarkdown(ort: IndexOrt, fileId: string): Promise<string | null> {
  const zeile = await metaMitFeldern(ort, fileId, { 'docMetaJson.markdown': 1 })
  const markdown = (zeile?.docMetaJson as Record<string, unknown> | undefined)?.markdown
  return typeof markdown === 'string' ? markdown : null
}

/** Die Uebersetzungs-Felder des Meta-Dokuments (`translations*` in `docMetaJson`); null = kein Meta-Dokument. */
export async function ladeIndexUebersetzungen(ort: IndexOrt, fileId: string): Promise<Record<string, unknown> | null> {
  const projection: Record<string, 1> = {}
  for (const wurzel of UEBERSETZUNGS_FELDER) {
    projection[`docMetaJson.${wurzel}`] = 1
  }
  const zeile = await metaMitFeldern(ort, fileId, projection)
  if (!zeile) return null
  return (zeile.docMetaJson ?? {}) as Record<string, unknown>
}

/** Setzt Felder auf oberster Ebene des Meta-Dokuments (z. B. umgeschriebene Adressen); false = kein Meta-Dokument. */
export async function setzeMetaFelder(ort: IndexOrt, fileId: string, set: Record<string, unknown>): Promise<boolean> {
  if (Object.keys(set).length === 0) throw new Error('setzeMetaFelder: nichts zu setzen')
  if ('_id' in set || 'kind' in set || 'fileId' in set) throw new Error('setzeMetaFelder: _id, kind und fileId bleiben')
  return waehleIndex(ort, {
    mongodb: async (col) => {
      const res = await col.updateOne({ _id: `${fileId}-meta`, kind: 'meta' } as Partial<Document>, { $set: set })
      return res.matchedCount > 0
    },
    postgres: async (ix) => (await ix.setze([f.gleich('_id', `${fileId}-meta`), f.gleich('kind', 'meta')], set, [], false)).getroffen > 0,
  })
}
