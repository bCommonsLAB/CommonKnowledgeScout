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

import { getShadowTwinCollection } from './shadow-twin-repo'

export interface IndexVermerk {
  sourceId: string
  sourceName: string
  vorlage: string
  sprache: string
}

/** `sourceIds`: nur diese Quellen (Nachzug einzelner Dokumente); weglassen = ganze Library. */
export async function findeIndexVermerke(libraryId: string, sourceIds?: string[]): Promise<IndexVermerk[]> {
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
