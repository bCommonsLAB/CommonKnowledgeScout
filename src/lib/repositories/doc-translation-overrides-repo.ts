/**
 * @fileoverview Schreibzugriff fuer Hand-Korrekturen an Uebersetzungen.
 *
 * @description
 * Ein Patch setzt und entfernt gezielt Pfade unter `docMetaJson` des
 * Meta-Dokuments (dot-notation), damit andere Sprachen und Felder unberuehrt
 * bleiben. Was in den Patch gehoert, entscheidet `src/lib/doc-translations/`.
 *
 * @module repositories
 */

import type { Document } from 'mongodb'
import { getCollectionOnly } from './vector-repo'

export interface DocMetaJsonPatch {
  /** Pfade relativ zu `docMetaJson`. */
  set: Record<string, unknown>
  unset: string[]
}

/** @returns false, wenn es das Meta-Dokument nicht gibt. */
export async function patchDocMetaJson(libraryKey: string, fileId: string, patch: DocMetaJsonPatch): Promise<boolean> {
  const set: Record<string, unknown> = {}
  for (const [path, value] of Object.entries(patch.set)) set[`docMetaJson.${path}`] = value
  const unset: Record<string, ''> = {}
  for (const path of patch.unset) unset[`docMetaJson.${path}`] = ''
  const update: Record<string, unknown> = {}
  if (Object.keys(set).length > 0) update.$set = set
  if (Object.keys(unset).length > 0) update.$unset = unset
  if (Object.keys(update).length === 0) throw new Error('patchDocMetaJson: leerer Patch')
  const col = await getCollectionOnly(libraryKey)
  const res = await col.updateOne({ _id: `${fileId}-meta`, kind: 'meta' } as Partial<Document>, update)
  return res.matchedCount > 0
}
