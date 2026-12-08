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

import 'server-only'
import type { Filter } from 'mongodb'
import { waehleUmsetzung } from '@/lib/db/umsetzung'
import { getShadowTwinCollection, type ShadowTwinDocument } from './shadow-twin-repo'
import { sqlShadowTwinPflege } from './shadow-twin-pflege-sql'
import type { ShadowTwinAbfragen } from './shadow-twin-speicher'

/** MongoDB (Welle P5: SQL in `shadow-twin-pflege-sql.ts`). */
const mongo: Pick<ShadowTwinAbfragen, 'familienSeite'> = {
  async familienSeite({ libraryId, sourceIds, ab, grenze }) {
    const col = await getShadowTwinCollection(libraryId)
    const filter: Filter<ShadowTwinDocument> = { libraryId }
    const sourceId: Record<string, unknown> = {}
    if (sourceIds) sourceId.$in = sourceIds
    if (ab !== undefined) sourceId.$gt = ab
    if (Object.keys(sourceId).length > 0) filter.sourceId = sourceId
    return col
      .find(filter, { projection: { _id: 0, binaryFragments: 0, sourceFrontmatter: 0 } })
      .sort({ sourceId: 1 })
      .limit(grenze)
      .toArray()
  },
}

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
  const speicher = await waehleUmsetzung<Pick<ShadowTwinAbfragen, 'familienSeite'>>({ mongodb: () => mongo, postgres: sqlShadowTwinPflege })
  const zeilen = await speicher.familienSeite({ libraryId: args.libraryId, sourceIds: args.sourceIds, ab: args.ab, grenze: args.anzahl + 1 })
  const familien = zeilen.slice(0, args.anzahl)
  return {
    familien,
    weiterAb: zeilen.length > args.anzahl && familien.length > 0 ? familien[familien.length - 1].sourceId : null,
  }
}
