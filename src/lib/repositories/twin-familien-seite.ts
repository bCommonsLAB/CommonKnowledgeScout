/**
 * @fileoverview Twin-Familien einer Library seitenweise lesen (ADR 0015).
 *
 * @description
 * Fuer Verzeichnis-Schritte, die ueber ALLE Twins gehen (nicht nur ueber die
 * Dokumente im Index): sortiert nach `sourceId`, damit ein Aufrufer mit
 * Zeitlimit dort weitermachen kann, wo er aufgehoert hat. Liest nur.
 *
 * @module repositories
 */

import type { Filter } from 'mongodb'
import { getShadowTwinCollection, type ShadowTwinDocument } from './shadow-twin-repo'

export interface TwinFamilienSeite {
  familien: ShadowTwinDocument[]
  /** `sourceId`, ab der die naechste Seite beginnt; null = Ende erreicht. */
  weiterAb: string | null
}

export async function listeTwinFamilien(args: {
  libraryId: string
  sourceIds?: string[]
  /** Nur Familien mit `sourceId` groesser als dieser Wert. */
  ab?: string
  anzahl: number
}): Promise<TwinFamilienSeite> {
  const col = await getShadowTwinCollection(args.libraryId)
  const filter: Filter<ShadowTwinDocument> = { libraryId: args.libraryId }
  const sourceId: Record<string, unknown> = {}
  if (args.sourceIds) sourceId.$in = args.sourceIds
  if (args.ab !== undefined) sourceId.$gt = args.ab
  if (Object.keys(sourceId).length > 0) filter.sourceId = sourceId
  const zeilen = await col
    .find(filter, { projection: { _id: 0, binaryFragments: 0, sourceFrontmatter: 0 } })
    .sort({ sourceId: 1 })
    .limit(args.anzahl + 1)
    .toArray()
  const familien = zeilen.slice(0, args.anzahl)
  return {
    familien,
    weiterAb: zeilen.length > args.anzahl && familien.length > 0 ? familien[familien.length - 1].sourceId : null,
  }
}
