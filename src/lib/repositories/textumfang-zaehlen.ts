/**
 * @fileoverview Textumfang zaehlen, ohne Text zu uebertragen (Welle K5,
 * Nachtrag 2.102.0) — Bezugsgroesse der Preise je Zeichen (`umfangspreise.ts`).
 *
 * Zwei Zaehlungen, beide rechnen in MongoDB und liefern nur Zahlen:
 * - Twins: Zeichen des Transkripts je Quelle und, je Transformation, das Modell
 *   aus `llm_model` im Frontmatter (seit 2.102.0 gestempelt; aelterer Bestand
 *   traegt es nicht).
 * - Index: Zeichen der Chunks je Dokument. Der gespeicherte Chunk-Text ist auf
 *   1.200 Zeichen gekuerzt; wo der Chunk seine Lage im eingebetteten Text traegt
 *   (`startChar`, `endChar`), zaehlt die Spanne, sonst die Laenge des Textes —
 *   jeweils der groessere der beiden Werte.
 *
 * Fuer den Preis je Zeichen der Transformation taugt das Transkript nur, wenn es
 * auch der Eingang des Modells war: nicht bei Text- und Markdown-Quellen (die
 * Datei selbst geht hinaus) und nicht bei Sammeldateien (der Text ihrer
 * Quellen). Die Zeile nennt deshalb Namen und Sammeldatei-Merker; ein
 * Transkript im alten Aufbau ist da, aber nicht gezaehlt.
 *
 * Reine Lesewege ohne `createIndex`: Die Stichprobe liest auch fremde Libraries
 * und darf dort nichts anlegen.
 */

import 'server-only'
import type { Document } from 'mongodb'
import { waehleUmsetzung } from '@/lib/db/umsetzung'
import { getShadowTwinCollection } from './shadow-twin-repo'
import type { ShadowTwinAbfragen } from './shadow-twin-speicher'
import { sqlShadowTwinZaehlungen } from './shadow-twin-sql-abfragen'
import { waehleIndex, type IndexOrt } from './index-ort'
import { indexUmfangSql } from './index-sql-umfang'

/** Obergrenze fuer die Zaehlung der Chunks einer Library; danach gilt der Umfang als nicht bekannt. */
export const INDEX_UMFANG_MAX_MS = 60_000

/** Die Zaehlung im Index hat `INDEX_UMFANG_MAX_MS` ueberschritten — kein Ergebnis, kein Teilergebnis. */
export class UmfangZeitlimitError extends Error {
  constructor(libraryId: string) {
    super(`Zaehlung der Chunks im Index der Library ${libraryId} hat das Zeitlimit von ${INDEX_UMFANG_MAX_MS / 1000} s ueberschritten`)
    this.name = 'UmfangZeitlimitError'
  }
}

/** MongoDB meldet ein ueberschrittenes `maxTimeMS` mit Code 50 (`MaxTimeMSExpired`). */
function istZeitlimit(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false
  const e = error as { code?: unknown; codeName?: unknown }
  return e.code === 50 || e.codeName === 'MaxTimeMSExpired'
}

export interface TwinUmfangZeile {
  sourceId: string
  sourceName: string
  /** Zeichen des Transkripts; `null`, wenn der Twin keines als Text traegt. */
  transkriptZeichen: number | null
  /** true = ein Transkript ist da, aber im alten, nach Sprache geschluesselten Aufbau: seine Laenge wird nicht gezaehlt. */
  transkriptAlterAufbau: boolean
  /** true = Sammeldatei (`compositeSources` am Twin): Ihr Eingang ist der Text ihrer Quellen, nicht dieses Transkript. */
  sammeldatei: boolean
  /** `llm_model` der Transformationen, die eines tragen (hoechstens so viele wie Transformationen). */
  modelle: string[]
}

/** Pipeline: je Twin die Laenge des Transkripts und die Modelle der Transformationen. `sourceIds` schraenkt ein. */
export function twinUmfangPipeline(libraryId: string, sourceIds: ReadonlyArray<string> | null): Document[] {
  const alsObjekt = (pfad: string) => ({ $objectToArray: { $cond: [{ $eq: [{ $type: pfad }, 'object'] }, pfad, {}] } })
  const modelleJeVorlage = { $map: { input: alsObjekt('$$vorlage.v'), as: 'sprache', in: '$$sprache.v.frontmatter.llm_model' } }
  const alsText = { $eq: [{ $type: '$artifacts.transcript.markdown' }, 'string'] }
  return [
    { $match: sourceIds === null ? { libraryId } : { libraryId, sourceId: { $in: [...sourceIds] } } },
    {
      $project: {
        _id: 0,
        sourceId: 1,
        sourceName: 1,
        transkriptZeichen: { $cond: [alsText, { $strLenCP: '$artifacts.transcript.markdown' }, null] },
        // Transkript-Objekt ohne eigenen Text = alter Aufbau `Record<Sprache, Record>` (siehe `ShadowTwinDocument`).
        transkriptAlterAufbau: { $and: [{ $eq: [{ $type: '$artifacts.transcript' }, 'object'] }, { $not: [alsText] }] },
        sammeldatei: { $gt: [{ $size: { $cond: [{ $isArray: '$compositeSources' }, '$compositeSources', []] } }, 0] },
        modelle: {
          $reduce: {
            input: { $map: { input: alsObjekt('$artifacts.transformation'), as: 'vorlage', in: modelleJeVorlage } },
            initialValue: [],
            in: { $concatArrays: ['$$value', '$$this'] },
          },
        },
      },
    },
  ]
}

function twinZeile(roh: Document): TwinUmfangZeile {
  const sourceId = roh['sourceId']
  if (typeof sourceId !== 'string' || sourceId === '') throw new Error('Twin ohne sourceId')
  const zeichen = roh['transkriptZeichen']
  const modelle: unknown[] = Array.isArray(roh['modelle']) ? roh['modelle'] : []
  return {
    sourceId,
    sourceName: typeof roh['sourceName'] === 'string' ? roh['sourceName'] : '',
    transkriptZeichen: typeof zeichen === 'number' && Number.isFinite(zeichen) && zeichen > 0 ? zeichen : null,
    transkriptAlterAufbau: roh['transkriptAlterAufbau'] === true,
    sammeldatei: roh['sammeldatei'] === true,
    modelle: modelle.flatMap((m) => (typeof m === 'string' && m.trim() !== '' ? [m.trim()] : [])),
  }
}
/** Umfang je Quelle; `sourceIds: null` zaehlt alle Twins der Library. Eine leere Liste fragt nicht an. */
export async function zaehleTwinUmfang(libraryId: string, sourceIds: ReadonlyArray<string> | null): Promise<Map<string, TwinUmfangZeile>> {
  if (sourceIds !== null && sourceIds.length === 0) return new Map()
  // MongoDB: Pipeline oben; SQL (Welle P5) in `shadow-twin-sql-abfragen.ts`.
  const speicher = await waehleUmsetzung<Pick<ShadowTwinAbfragen, 'umfang'>>({
    mongodb: () => ({ umfang: async (id, ids) => (await getShadowTwinCollection(id)).aggregate<Document>(twinUmfangPipeline(id, ids)).toArray() }),
    postgres: sqlShadowTwinZaehlungen,
  })
  const roh = await speicher.umfang(libraryId, sourceIds)
  return new Map(roh.map(twinZeile).map((z) => [z.sourceId, z]))
}

/** Pipeline: je Dokument (`fileId`) die Summe der Zeichen seiner Chunks. `fileIds` schraenkt ein. */
export function indexUmfangPipeline(libraryId: string, fileIds: ReadonlyArray<string> | null): Document[] {
  const spanne = {
    $cond: [
      { $and: [{ $isNumber: '$startChar' }, { $isNumber: '$endChar' }, { $gt: ['$endChar', '$startChar'] }] },
      { $subtract: ['$endChar', '$startChar'] },
      0,
    ],
  }
  const textLaenge = { $cond: [{ $eq: [{ $type: '$text' }, 'string'] }, { $strLenCP: '$text' }, 0] }
  return [
    { $match: fileIds === null ? { kind: 'chunk', libraryId } : { kind: 'chunk', libraryId, fileId: { $in: [...fileIds] } } },
    { $group: { _id: '$fileId', zeichen: { $sum: { $max: [spanne, textLaenge] } }, chunks: { $sum: 1 } } },
  ]
}

/**
 * Zeichen der Chunks je Dokument; ein Dokument ohne Chunks fehlt in der Karte.
 * Eine leere Liste fragt nicht an. Wirft `UmfangZeitlimitError`, wenn die
 * Zaehlung laenger als `INDEX_UMFANG_MAX_MS` braucht.
 */
export async function zaehleIndexUmfang(ort: IndexOrt, fileIds: ReadonlyArray<string> | null): Promise<Map<string, number>> {
  if (fileIds !== null && fileIds.length === 0) return new Map()
  const libraryId = ort.libraryId
  let roh: Document[]
  try {
    roh = await waehleIndex<Document[]>(ort, {
      // Die Zaehlung liest jeden Chunk der Library; ein vorhandener Index auf { kind, libraryId, fileId } wird vom Planer benutzt, angelegt wird keiner.
      mongodb: (col) => col.aggregate<Document>(indexUmfangPipeline(libraryId, fileIds), { maxTimeMS: INDEX_UMFANG_MAX_MS }).toArray(),
      // SQL (Welle P6): dieselbe Summe; ohne Zeitlimit (PGlite kennt kein statement_timeout je Abfrage), §11.10.
      postgres: (ix) => indexUmfangSql(ix, fileIds),
    })
  } catch (error) {
    if (istZeitlimit(error)) throw new UmfangZeitlimitError(libraryId)
    throw error
  }
  const karte = new Map<string, number>()
  for (const r of roh) {
    const fileId = r['_id']
    const zeichen = r['zeichen']
    if (typeof fileId === 'string' && fileId !== '' && typeof zeichen === 'number' && Number.isFinite(zeichen) && zeichen > 0) karte.set(fileId, zeichen)
  }
  return karte
}
