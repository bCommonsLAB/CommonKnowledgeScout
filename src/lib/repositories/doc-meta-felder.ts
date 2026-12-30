/**
 * @fileoverview Flache Felder eines Meta-Dokuments (Galerie-Eintrag) setzen.
 *
 * @description
 * Ein Meta-Dokument traegt seine Felder zweimal: vollstaendig in `docMetaJson`
 * und fuer einige Facetten gespiegelt auf oberster Ebene
 * (`meta-document-builder.ts`). Wer ein Feld aendert, muss beide Ablagen
 * treffen, sonst filtert die Galerie anders, als die Detailansicht zeigt.
 * Das ist der guenstige Weg fuer Feld-Patches; der volle Ingest bleibt der
 * Weg fuer Textaenderungen.
 *
 * @module repositories
 */

import 'server-only'
import type { Document } from 'mongodb'
import { f } from './index-filter'
import { waehleIndex, type IndexOrt } from './index-ort'

/** Felder, die `buildMetaDocument` zusaetzlich auf oberster Ebene ablegt. */
export const TOP_LEVEL_SPIEGEL: ReadonlySet<string> = new Set([
  'year', 'authors', 'region', 'docType', 'source', 'tags', 'topics',
  'title', 'shortTitle', 'slug', 'summary', 'teaser',
])

/**
 * Setzt Felder am Meta-Dokument `<fileId>-meta`. `false` = kein Meta-Dokument,
 * die Quelle ist nicht publiziert (der Aufrufer sagt das dem Menschen).
 */
export async function patchMetaDokumentFelder(
  ort: IndexOrt,
  fileId: string,
  felder: Record<string, unknown>,
  /** Facetten der Library: `buildMetaDocument` legt sie ebenfalls oben ab, dort filtert die Galerie. */
  facetten: readonly string[] = [],
): Promise<boolean> {
  const keys = Object.keys(felder)
  if (keys.length === 0) return true
  const set: Record<string, unknown> = { upsertedAt: new Date().toISOString() }
  for (const key of keys) {
    set[`docMetaJson.${key}`] = felder[key]
    if (TOP_LEVEL_SPIEGEL.has(key) || facetten.includes(key)) set[key] = felder[key]
  }
  return waehleIndex(ort, {
    mongodb: async (col) => {
      const ergebnis = await col.updateOne(
        { _id: `${fileId}-meta`, kind: 'meta' } as Partial<Document>,
        { $set: set },
      )
      return ergebnis.matchedCount > 0
    },
    postgres: async (ix) => (await ix.setze([f.gleich('_id', `${fileId}-meta`), f.gleich('kind', 'meta')], set, [], false)).getroffen > 0,
  })
}

/**
 * Zieht dieselben Felder an den Chunks `<fileId>-<n>` nach (Welle C). Die
 * Chunks tragen die Facettenwerte als Kopie fuers Retrieval; bleibt sie
 * stehen, filtert die Galerie anders, als der Chat antwortet. Liefert die
 * Zahl der geaenderten Chunks; 0 bei einer Quelle ohne Chunks.
 */
export async function patchChunkFelder(
  ort: IndexOrt,
  fileId: string,
  felder: Record<string, unknown>,
): Promise<number> {
  const keys = Object.keys(felder)
  if (keys.length === 0) return 0
  const set: Record<string, unknown> = { upsertedAt: new Date().toISOString() }
  for (const key of keys) set[key] = felder[key]
  return waehleIndex(ort, {
    mongodb: async (col) => (await col.updateMany({ kind: 'chunk', fileId } as Partial<Document>, { $set: set })).modifiedCount,
    postgres: async (ix) => (await ix.setze([f.gleich('kind', 'chunk'), f.gleich('fileId', fileId)], set, [], true)).geaendert,
  })
}
