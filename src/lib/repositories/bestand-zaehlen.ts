/**
 * @fileoverview Bestand einer Library zaehlen, ohne Dateiinhalte zu lesen
 * (Welle K5, Grundlage der Hochrechnung).
 *
 * Zwei Quellen, beide in MongoDB:
 * - Twins (`shadow_twins__<libraryId>`): je Quelle Name, Transkript ja/nein,
 *   Zahl der Transformationen, Seitenzahl (hoechste Seitennummer der
 *   abgelegten Seitenbilder, sonst das Feld `pages` im Frontmatter einer
 *   Transformation), Dauer aus dem Frontmatter des Transkripts.
 * - Index (Meta-Dokumente der Vektor-Sammlung): welche Dokumente ingestiert sind.
 *
 * Markdown wird nicht uebertragen: Die Pipeline rechnet in der Datenbank und
 * liefert nur Zahlen und den Namen der Quelle.
 */

import 'server-only'
import type { Document } from 'mongodb'
import { waehleUmsetzung } from '@/lib/db/umsetzung'
import { getShadowTwinCollection } from './shadow-twin-repo'
import type { ShadowTwinAbfragen } from './shadow-twin-speicher'
import { sqlShadowTwinZaehlungen } from './shadow-twin-sql-abfragen'
import { f } from './index-filter'
import { waehleIndex, type IndexOrt } from './index-ort'

export interface TwinBestandZeile {
  sourceId: string
  sourceName: string
  hatTranskript: boolean
  transformationen: number
  /** Seitenzahl der Quelle; `null`, wenn sie nirgends steht. */
  seiten: number | null
  /**
   * Woher die Seitenzahl stammt: `seitenbilder` = hoechste `pageNumber` der
   * abgelegten Seitenbilder; `transformation` = Feld `pages` im Frontmatter
   * einer Transformation — vom Sprachmodell aus dem Text gelesen, also keine
   * Abrechnungsgroesse des Anbieters.
   */
  seitenAus: 'seitenbilder' | 'transformation' | null
  /** `audio_duration` bzw. `video_duration` am Transkript (Sekunden); `null`, wenn keines da steht. */
  sekunden: number | null
}

/** Pipeline: je Twin eine Zeile mit Zahlen, ohne Markdown. */
export function twinBestandPipeline(libraryId: string): Document[] {
  const sprachen = { $cond: [{ $eq: [{ $type: '$$vorlage.v' }, 'object'] }, { $size: { $objectToArray: '$$vorlage.v' } }, 0] }
  const vorlagen = { $objectToArray: { $cond: [{ $eq: [{ $type: '$artifacts.transformation' }, 'object'] }, '$artifacts.transformation', {}] } }
  // Groesste Zahl unter `pages` ueber alle Vorlagen und Sprachen; alles andere (Text, null) zaehlt nicht.
  const seitenJeVorlage = {
    $max: {
      $map: {
        input: { $objectToArray: { $cond: [{ $eq: [{ $type: '$$vorlage.v' }, 'object'] }, '$$vorlage.v', {}] } },
        as: 'sprache',
        in: { $cond: [{ $isNumber: '$$sprache.v.frontmatter.pages' }, '$$sprache.v.frontmatter.pages', null] },
      },
    },
  }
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
        seitenTransformation: { $max: { $map: { input: vorlagen, as: 'vorlage', in: seitenJeVorlage } } },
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
  const ausBildern = positiveZahl(roh['seiten'])
  // Nur ganze Seiten: eine gebrochene Zahl waere kein Seitenzaehler.
  const gelesen = positiveZahl(roh['seitenTransformation'])
  const ausTransformation = gelesen !== null && Number.isInteger(gelesen) ? gelesen : null
  return {
    sourceId,
    sourceName: typeof roh['sourceName'] === 'string' ? roh['sourceName'] : '',
    hatTranskript: roh['hatTranskript'] === true,
    transformationen: positiveZahl(roh['transformationen']) ?? 0,
    seiten: ausBildern ?? ausTransformation,
    seitenAus: ausBildern !== null ? 'seitenbilder' : ausTransformation !== null ? 'transformation' : null,
    sekunden: positiveZahl(roh['audioDauer']) ?? positiveZahl(roh['videoDauer']),
  }
}

/** Je Quelle der Library eine Zeile; ein Twin ohne Namen behaelt den leeren Namen (Art „sonstige"). */
export async function zaehleTwinBestand(libraryId: string): Promise<TwinBestandZeile[]> {
  // MongoDB: Pipeline oben; SQL (Welle P5) in `shadow-twin-sql-abfragen.ts`.
  const speicher = await waehleUmsetzung<Pick<ShadowTwinAbfragen, 'bestand'>>({
    mongodb: () => ({ bestand: async (id) => (await getShadowTwinCollection(id)).aggregate<Document>(twinBestandPipeline(id)).toArray() }),
    postgres: sqlShadowTwinZaehlungen,
  })
  return (await speicher.bestand(libraryId)).map(zeile)
}

/** `fileId` aller ingestierten Dokumente (Meta-Dokumente) im Index der Library. */
export async function leseIngestierteFileIds(ort: IndexOrt): Promise<string[]> {
  const projection = { _id: 0, fileId: 1 }
  const roh = await waehleIndex<Document[]>(ort, {
    mongodb: (col) => col.find({ kind: 'meta', libraryId: ort.libraryId }, { projection }).toArray(),
    postgres: (ix) => ix.finde([f.gleich('kind', 'meta')], { projektion: projection }),
  })
  return roh.flatMap((r) => (typeof r['fileId'] === 'string' && r['fileId'] !== '' ? [r['fileId']] : []))
}
