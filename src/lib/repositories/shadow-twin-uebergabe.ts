/**
 * @fileoverview Twin-Dokument in der Ziel-Library anlegen (Wunschliste 8, W8-3).
 *
 * @description
 * `familie_uebergeben` gibt eine Quelle samt Familie von Library A nach B.
 * Hier entsteht das Twin-Dokument in `shadow_twins__<B>`:
 *
 * - **mit:** Transkript und Transformationen (`artifacts`) unveraendert, die
 *   Quellkennung (`sourceContentHash`, `sourceSize`, `sourceHashedAt`).
 * - **nicht mit:** `checkStand` (Plan-Cache von A, in B wertlos),
 *   `compositeSources` (Storage-Ids von A), `binaryFragments` (Blob-Adressen
 *   gehoeren der Library A; Seitenbilder entstehen in B neu, Owner-Entscheid 5
 *   des Plans), `filesystemSync` (der Export in B setzt ihn neu).
 *
 * `insertOne`, kein Upsert: Steht zu der neuen sourceId schon ein Dokument,
 * ist das ein Fehler (unique-Index), kein stilles Ueberschreiben.
 *
 * @module repositories
 */

import 'server-only'
import type { Quellkennung } from '@/lib/shadow-twin/quellkennung'
import { waehleUmsetzung } from '@/lib/db/umsetzung'
import { ensureShadowTwinIndexes, getShadowTwinCollection, type ShadowTwinDocument } from './shadow-twin-repo'
import { sqlShadowTwinPflege } from './shadow-twin-pflege-sql'
import type { ShadowTwinPflege } from './shadow-twin-speicher'

/** MongoDB: `insertOne`, der eindeutige Index wirft bei einem Duplikat (Welle P5: SQL in `shadow-twin-pflege-sql.ts`). */
const mongo: Pick<ShadowTwinPflege, 'legeAn'> = {
  async legeAn(doc) {
    await ensureShadowTwinIndexes(doc.libraryId)
    await (await getShadowTwinCollection(doc.libraryId)).insertOne(doc)
  },
}

export async function legeTwinInZielAn(args: {
  quelle: ShadowTwinDocument
  nachLibraryId: string
  sourceId: string
  sourceName: string
  parentId: string
  userEmail: string
  quellkennung: Quellkennung
}): Promise<void> {
  const { quelle, nachLibraryId, sourceId, sourceName, parentId, userEmail, quellkennung } = args
  if (quelle.libraryId === nachLibraryId) throw new Error('legeTwinInZielAn: Ziel ist dieselbe Library — dafuer gibt es moveFamily')
  const jetzt = new Date().toISOString()
  const neu: ShadowTwinDocument = {
    libraryId: nachLibraryId,
    sourceId,
    sourceName,
    parentId,
    userEmail,
    artifacts: quelle.artifacts,
    filesystemSync: { enabled: false, shadowTwinFolderId: null, lastSyncedAt: null },
    createdAt: jetzt,
    updatedAt: jetzt,
    ...quellkennung,
  }
  await (await waehleUmsetzung<Pick<ShadowTwinPflege, 'legeAn'>>({ mongodb: () => mongo, postgres: sqlShadowTwinPflege })).legeAn(neu)
}
