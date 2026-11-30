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
 * Reine Lesewege ohne `createIndex`: Die Stichprobe liest auch fremde Libraries
 * und darf dort nichts anlegen.
 */

import type { Document } from 'mongodb'
import { getShadowTwinCollection } from './shadow-twin-repo'
import { getCollectionOnly } from './vector-repo'

export interface TwinUmfangZeile {
  sourceId: string
  /** Zeichen des Transkripts; `null`, wenn der Twin keines als Text traegt. */
  transkriptZeichen: number | null
  /** `llm_model` der Transformationen, die eines tragen (hoechstens so viele wie Transformationen). */
  modelle: string[]
}

/** Pipeline: je Twin die Laenge des Transkripts und die Modelle der Transformationen. `sourceIds` schraenkt ein. */
export function twinUmfangPipeline(libraryId: string, sourceIds: ReadonlyArray<string> | null): Document[] {
  const alsObjekt = (pfad: string) => ({ $objectToArray: { $cond: [{ $eq: [{ $type: pfad }, 'object'] }, pfad, {}] } })
  const modelleJeVorlage = { $map: { input: alsObjekt('$$vorlage.v'), as: 'sprache', in: '$$sprache.v.frontmatter.llm_model' } }
  return [
    { $match: sourceIds === null ? { libraryId } : { libraryId, sourceId: { $in: [...sourceIds] } } },
    {
      $project: {
        _id: 0,
        sourceId: 1,
        transkriptZeichen: {
          $cond: [{ $eq: [{ $type: '$artifacts.transcript.markdown' }, 'string'] }, { $strLenCP: '$artifacts.transcript.markdown' }, null],
        },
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
    transkriptZeichen: typeof zeichen === 'number' && Number.isFinite(zeichen) && zeichen > 0 ? zeichen : null,
    modelle: modelle.flatMap((m) => (typeof m === 'string' && m.trim() !== '' ? [m.trim()] : [])),
  }
}

/** Umfang je Quelle; `sourceIds: null` zaehlt alle Twins der Library. Eine leere Liste fragt nicht an. */
export async function zaehleTwinUmfang(libraryId: string, sourceIds: ReadonlyArray<string> | null): Promise<Map<string, TwinUmfangZeile>> {
  if (sourceIds !== null && sourceIds.length === 0) return new Map()
  const col = await getShadowTwinCollection(libraryId)
  const roh = await col.aggregate<Document>(twinUmfangPipeline(libraryId, sourceIds)).toArray()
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

/** Zeichen der Chunks je Dokument; ein Dokument ohne Chunks fehlt in der Karte. Eine leere Liste fragt nicht an. */
export async function zaehleIndexUmfang(libraryKey: string, libraryId: string, fileIds: ReadonlyArray<string> | null): Promise<Map<string, number>> {
  if (fileIds !== null && fileIds.length === 0) return new Map()
  const col = await getCollectionOnly(libraryKey)
  const roh = await col.aggregate<Document>(indexUmfangPipeline(libraryId, fileIds)).toArray()
  const karte = new Map<string, number>()
  for (const r of roh) {
    const fileId = r['_id']
    const zeichen = r['zeichen']
    if (typeof fileId === 'string' && fileId !== '' && typeof zeichen === 'number' && Number.isFinite(zeichen) && zeichen > 0) karte.set(fileId, zeichen)
  }
  return karte
}
