/**
 * @fileoverview Abhaengigkeit Sammeldatei → Quellen am Twin-Dokument (Welle E).
 *
 * @description
 * Owner-Entscheidung 08.10.2026: Der Transformations-Job schreibt beim
 * Aufloesen von `_source_files` die Storage-Ids der Quellen an das
 * Twin-Dokument der Sammeldatei (`compositeSources`). Vorher stand die
 * Abhaengigkeit nur im Frontmatter der Markdown-Datei im Storage — „welche
 * Sammeldateien enthalten diese Quelle?" waere ein Vollscan gewesen.
 * Eigene Datei neben `shadow-twin-repo.ts` (200-Zeilen-Regel).
 *
 * @module repositories
 */

import 'server-only'
import { waehleUmsetzung } from '@/lib/db/umsetzung'
import { getShadowTwinCollection, ensureShadowTwinIndexes, type ShadowTwinDocument } from './shadow-twin-repo'
import { sqlShadowTwinPflege } from './shadow-twin-pflege-sql'
import type { ShadowTwinAbfragen, ShadowTwinPflege } from './shadow-twin-speicher'

type SammeldateiSpeicher = Pick<ShadowTwinPflege, 'setzeSammeldatei'> & Pick<ShadowTwinAbfragen, 'sammeldateienMitQuelle'>

/** MongoDB (Welle P5: SQL in `shadow-twin-pflege-sql.ts`). */
const mongo: SammeldateiSpeicher = {
  async setzeSammeldatei({ libraryId, sourceId, kopf, quellenIds, jetzt }) {
    await ensureShadowTwinIndexes(libraryId)
    const col = await getShadowTwinCollection(libraryId)
    await col.updateOne(
      { libraryId, sourceId },
      {
        $set: {
          libraryId, userEmail: kopf.userEmail, sourceId,
          sourceName: kopf.sourceName, parentId: kopf.parentId, updatedAt: jetzt,
          compositeSources: quellenIds,
        },
        $setOnInsert: { createdAt: jetzt, artifacts: {}, filesystemSync: { enabled: false, shadowTwinFolderId: null, lastSyncedAt: null } },
      },
      { upsert: true },
    )
  },
  async sammeldateienMitQuelle(libraryId, sourceId) {
    const col = await getShadowTwinCollection(libraryId)
    return col.find({ libraryId, compositeSources: sourceId }).sort({ sourceName: 1 }).toArray()
  },
}

const speicher = () => waehleUmsetzung<SammeldateiSpeicher>({ mongodb: () => mongo, postgres: sqlShadowTwinPflege })

/**
 * Vermerkt die Quellen einer Sammeldatei. Upsert: Laeuft der Loader vor dem
 * ersten Artefakt, entsteht ein Dokument ohne Artefakte, das der folgende
 * Artefakt-Upsert fuellt. `updatedAt` wird gesetzt wie bei jedem Schreibweg.
 */
export async function setzeSammeldateiQuellen(args: {
  libraryId: string
  userEmail: string
  sourceId: string
  sourceName: string
  parentId: string
  quellenIds: readonly string[]
}): Promise<void> {
  if (!args.sourceId) throw new Error('setzeSammeldateiQuellen: sourceId fehlt')
  await (await speicher()).setzeSammeldatei({
    libraryId: args.libraryId, sourceId: args.sourceId,
    kopf: { userEmail: args.userEmail, sourceName: args.sourceName, parentId: args.parentId },
    quellenIds: [...new Set(args.quellenIds)], jetzt: new Date().toISOString(),
  })
}

/** Twin-Dokumente aller Sammeldateien, die diese Quelle enthalten — eine indizierte Abfrage. */
export async function findeSammeldateienMitQuelle(libraryId: string, sourceId: string): Promise<ShadowTwinDocument[]> {
  if (!sourceId) throw new Error('findeSammeldateienMitQuelle: sourceId fehlt')
  return (await speicher()).sammeldateienMitQuelle(libraryId, sourceId)
}
