/**
 * @fileoverview Ort/Name — und bei Bedarf die Identitaet — eines Twin-Dokuments nachziehen.
 *
 * @description
 * Nach einem Familien-Umzug (move-family.ts) muessen `sourceName` und
 * `parentId` im Twin-Dokument dem neuen Storage-Zustand folgen. Auf Providern
 * mit pfadbasierten Ids (Nextcloud, Filesystem: base64 des Pfads) aendert ein
 * Umbenennen oder Verschieben auch die `sourceId` — dann wird das Dokument
 * umgeschluesselt (Befund 23.09.2026: der alte Schluessel blieb, Export und
 * Schaufenster liefen mit einer Id, die es nicht mehr gab).
 * Eigenes Modul statt Erweiterung von shadow-twin-repo.ts (Datei-Groessen-Limit).
 *
 * @module repositories
 */

import 'server-only'
import { waehleUmsetzung } from '@/lib/db/umsetzung'
import { getCollection } from '@/lib/mongodb-service'
import {
  getShadowTwinCollectionName,
  type ShadowTwinDocument,
} from '@/lib/repositories/shadow-twin-repo'
import { sqlShadowTwinPflege } from './shadow-twin-pflege-sql'
import type { ShadowTwinPflege } from './shadow-twin-speicher'

type OrtSpeicher = Pick<ShadowTwinPflege, 'gibtEs' | 'setzeOrt'>

/** MongoDB (Welle P5: SQL in `shadow-twin-pflege-sql.ts`). */
const mongo: OrtSpeicher = {
  async gibtEs(libraryId, sourceId) {
    const col = await getCollection<ShadowTwinDocument>(getShadowTwinCollectionName(libraryId))
    return (await col.countDocuments({ libraryId, sourceId }, { limit: 1 })) > 0
  },
  async setzeOrt(libraryId, sourceId, ort, jetzt) {
    const col = await getCollection<ShadowTwinDocument>(getShadowTwinCollectionName(libraryId))
    const res = await col.updateOne(
      { libraryId, sourceId },
      {
        $set: {
          sourceName: ort.sourceName,
          parentId: ort.parentId,
          ...(ort.neueSourceId ? { sourceId: ort.neueSourceId } : {}),
          updatedAt: jetzt,
        },
      },
    )
    return res.matchedCount > 0
  },
}

/**
 * Setzt `sourceName`/`parentId` des Twin-Dokuments; mit `newSourceId` (≠
 * `sourceId`) auch den Schluessel. Wirft, wenn kein Dokument existiert oder
 * der neue Schluessel schon belegt ist — still nichts zu tun waere ein
 * verschleierter Zustandsfehler (`no-silent-fallbacks`).
 */
export async function updateShadowTwinSourceLocation(args: {
  libraryId: string
  sourceId: string
  sourceName: string
  parentId: string
  newSourceId?: string
}): Promise<void> {
  const { libraryId, sourceId, sourceName, parentId } = args
  const newSourceId = args.newSourceId && args.newSourceId !== sourceId ? args.newSourceId : undefined
  const speicher = await waehleUmsetzung<OrtSpeicher>({ mongodb: () => mongo, postgres: sqlShadowTwinPflege })

  if (newSourceId) {
    // Der Schluessel (libraryId, sourceId) ist eindeutig — ein Duplikat wuerde die
    // Familie zerlegen statt umziehen.
    if (await speicher.gibtEs(libraryId, newSourceId)) {
      throw new Error(
        `updateShadowTwinSourceLocation: unter der neuen sourceId=${newSourceId} liegt schon ein Twin-Dokument — ` +
          'erst twins_pruefen/twins_synchronisieren, dann erneut umziehen',
      )
    }
  }

  const getroffen = await speicher.setzeOrt(libraryId, sourceId, { sourceName, parentId, neueSourceId: newSourceId }, new Date().toISOString())
  if (!getroffen) {
    throw new Error(`updateShadowTwinSourceLocation: kein Twin-Dokument fuer sourceId=${sourceId}`)
  }
}
