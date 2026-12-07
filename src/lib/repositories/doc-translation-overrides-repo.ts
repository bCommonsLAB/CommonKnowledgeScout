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

import 'server-only'
import type { IndexOrt } from './index-ort'
import { setzeMetaDokument } from './index-meta-schreiben'

export interface DocMetaJsonPatch {
  /** Pfade relativ zu `docMetaJson`. */
  set: Record<string, unknown>
  unset: string[]
}

/** @returns false, wenn es das Meta-Dokument nicht gibt. */
export async function patchDocMetaJson(ort: IndexOrt, fileId: string, patch: DocMetaJsonPatch): Promise<boolean> {
  const set: Record<string, unknown> = {}
  for (const [path, value] of Object.entries(patch.set)) set[`docMetaJson.${path}`] = value
  const unset = patch.unset.map((path) => `docMetaJson.${path}`)
  if (Object.keys(set).length === 0 && unset.length === 0) throw new Error('patchDocMetaJson: leerer Patch')
  return setzeMetaDokument(ort, fileId, set, unset)
}
