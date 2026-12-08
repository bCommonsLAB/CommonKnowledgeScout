/**
 * @fileoverview Twins, deren Frontmatter „im Index" vermerkt (ADR 0015, Stufe 1).
 *
 * @description
 * Der Veroeffentlichungsstand steht im Frontmatter der Transformation
 * (`indexed: true`). Wird ein Dokument aus dem Index genommen, bleibt der
 * Vermerk zunaechst stehen. Diese Abfrage liefert alle Transformationen mit
 * dem Vermerk — EINE Aggregation ueber das gespeicherte Frontmatter, ohne
 * Markdown zu uebertragen (Muster `findKorrekturKandidaten`).
 *
 * @module repositories
 */

import 'server-only'
import { waehleUmsetzung } from '@/lib/db/umsetzung'
import { getShadowTwinCollection } from './shadow-twin-repo'
import type { ShadowTwinAbfragen } from './shadow-twin-speicher'
import { sqlShadowTwinZaehlungen } from './shadow-twin-sql-abfragen'

export interface IndexVermerk {
  sourceId: string
  sourceName: string
  vorlage: string
  sprache: string
}

/** `sourceIds`: nur diese Quellen (Nachzug einzelner Dokumente); weglassen = ganze Library. */
export async function findeIndexVermerke(libraryId: string, sourceIds?: string[]): Promise<IndexVermerk[]> {
  const speicher = await waehleUmsetzung<Pick<ShadowTwinAbfragen, 'indexVermerke'>>({ mongodb: () => mongo, postgres: sqlShadowTwinZaehlungen })
  return speicher.indexVermerke(libraryId, sourceIds)
}

/** MongoDB: eine Aggregation (Welle P5: SQL in `shadow-twin-sql-abfragen.ts`). */
const mongo: Pick<ShadowTwinAbfragen, 'indexVermerke'> = { indexVermerke: mongoIndexVermerke }

async function mongoIndexVermerke(libraryId: string, sourceIds?: string[]): Promise<IndexVermerk[]> {
  const col = await getShadowTwinCollection(libraryId)
  return col
    .aggregate<IndexVermerk>([
      { $match: sourceIds ? { libraryId, sourceId: { $in: sourceIds } } : { libraryId } },
      { $project: { _id: 0, sourceId: 1, sourceName: 1, tpl: { $objectToArray: { $ifNull: ['$artifacts.transformation', {}] } } } },
      { $unwind: '$tpl' },
      { $project: { sourceId: 1, sourceName: 1, vorlage: '$tpl.k', lang: { $objectToArray: '$tpl.v' } } },
      { $unwind: '$lang' },
      { $match: { 'lang.v.frontmatter.indexed': true } },
      { $project: { sourceId: 1, sourceName: 1, vorlage: 1, sprache: '$lang.k' } },
    ])
    .toArray()
}
