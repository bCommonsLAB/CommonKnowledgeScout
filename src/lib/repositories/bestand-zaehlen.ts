/**
 * @fileoverview Bestand einer Library zaehlen, ohne Dateiinhalte zu lesen
 * (Welle K5, Grundlage der Hochrechnung).
 *
 * Zwei Quellen, beide in MongoDB:
 * - Twins (`shadow_twins__<libraryId>`): je Quelle Name, Transkript ja/nein,
 *   Zahl der Transformationen, hoechste Seitennummer der abgelegten
 *   Seitenbilder, Dauer aus dem Frontmatter des Transkripts.
 * - Index (Meta-Dokumente der Vektor-Sammlung): welche Dokumente ingestiert sind.
 *
 * Markdown wird nicht uebertragen: Die Pipeline rechnet in der Datenbank und
 * liefert nur Zahlen und den Namen der Quelle.
 */

import type { Document } from 'mongodb'
import { getShadowTwinCollection } from './shadow-twin-repo'
import { getCollectionOnly } from './vector-repo'

export interface TwinBestandZeile {
  sourceId: string
  sourceName: string
  hatTranskript: boolean
  transformationen: number
  /** Hoechste `pageNumber` der Seitenbilder; `null`, wenn keine abgelegt sind. */
  seiten: number | null
  /** `audio_duration` bzw. `video_duration` am Transkript (Sekunden); `null`, wenn keines da steht. */
  sekunden: number | null
}

/** Pipeline: je Twin eine Zeile mit Zahlen, ohne Markdown. */
export function twinBestandPipeline(libraryId: string): Document[] {
  const sprachen = { $cond: [{ $eq: [{ $type: '$$vorlage.v' }, 'object'] }, { $size: { $objectToArray: '$$vorlage.v' } }, 0] }
  return [
    { $match: { libraryId } },
    {
      $project: {
        _id: 0,
        sourceId: 1,
        sourceName: 1,
        hatTranskript: { $eq: [{ $type: '$artifacts.transcript' }, 'object'] },
        transformationen: {
          $sum: {
            $map: {
              input: { $objectToArray: { $cond: [{ $eq: [{ $type: '$artifacts.transformation' }, 'object'] }, '$artifacts.transformation', {}] } },
              as: 'vorlage',
              in: sprachen,
            },
          },
        },
        seiten: { $max: '$binaryFragments.pageNumber' },
        audioDauer: '$artifacts.transcript.frontmatter.audio_duration',
        videoDauer: '$artifacts.transcript.frontmatter.video_duration',
      },
    },
  ]
}

function positiveZahl(wert: unknown): number | null {
  return typeof wert === 'number' && Number.isFinite(wert) && wert > 0 ? wert : null
}

function zeile(roh: Document): TwinBestandZeile {
  const sourceId = roh['sourceId']
  if (typeof sourceId !== 'string' || sourceId === '') throw new Error('Twin ohne sourceId')
  return {
    sourceId,
    sourceName: typeof roh['sourceName'] === 'string' ? roh['sourceName'] : '',
    hatTranskript: roh['hatTranskript'] === true,
    transformationen: positiveZahl(roh['transformationen']) ?? 0,
    seiten: positiveZahl(roh['seiten']),
    sekunden: positiveZahl(roh['audioDauer']) ?? positiveZahl(roh['videoDauer']),
  }
}

/** Je Quelle der Library eine Zeile; ein Twin ohne Namen behaelt den leeren Namen (Art „sonstige"). */
export async function zaehleTwinBestand(libraryId: string): Promise<TwinBestandZeile[]> {
  const col = await getShadowTwinCollection(libraryId)
  const roh = await col.aggregate<Document>(twinBestandPipeline(libraryId)).toArray()
  return roh.map(zeile)
}

/** `fileId` aller ingestierten Dokumente (Meta-Dokumente) im Index der Library. */
export async function leseIngestierteFileIds(libraryKey: string, libraryId: string): Promise<string[]> {
  const col = await getCollectionOnly(libraryKey)
  const roh = await col.find({ kind: 'meta', libraryId }, { projection: { _id: 0, fileId: 1 } }).toArray()
  return roh.flatMap((r) => (typeof r['fileId'] === 'string' && r['fileId'] !== '' ? [r['fileId']] : []))
}
