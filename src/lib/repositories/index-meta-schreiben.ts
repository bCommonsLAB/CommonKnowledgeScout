/**
 * @fileoverview Schreibzugriffe auf Felder der Meta-Dokumente des Index.
 *
 * @description
 * Domäne P6 (`library-lebenszyklus.plan.md` §11). Sammel-Update für
 * berechnete Felder (Ähnlichkeits-Nachbarn, Teppich-Lagen) und die Flags der
 * DIVA-Klassifikation; unverändert aus `graph/similarity-persist`,
 * `graph/teppich-persist` und der Route `diva-texture/material-classification`
 * übernommen. Meta-`_id`-Schema: `${fileId}-meta`.
 */

import type { AnyBulkWriteOperation, Document } from 'mongodb'
import { getCollectionOnly } from './vector-repo'

/** Felder eines Meta-Dokuments setzen und (optional) entfernen; Pfade wie `docMetaJson.x`. */
export interface MetaFeldUpdate {
  fileId: string
  set: Record<string, unknown>
  unset?: string[]
}

export interface MetaFeldErgebnis {
  matchedCount: number
  modifiedCount: number
}

/** Ein Round-Trip für viele Meta-Dokumente (`bulkWrite`, ungeordnet). */
export async function updateMetaFieldsBulk(libraryKey: string, updates: MetaFeldUpdate[]): Promise<MetaFeldErgebnis> {
  const col = await getCollectionOnly(libraryKey)
  const ops: AnyBulkWriteOperation<Document>[] = updates.map((u) => ({
    updateOne: {
      filter: { _id: `${u.fileId}-meta`, kind: 'meta' } as unknown as Document,
      update: {
        $set: u.set,
        ...(u.unset && u.unset.length > 0 ? { $unset: Object.fromEntries(u.unset.map((k) => [k, ''])) } : {}),
      },
    },
  }))
  const res = await col.bulkWrite(ops, { ordered: false })
  return { matchedCount: res.matchedCount, modifiedCount: res.modifiedCount }
}

/** Setzt die Flags `classification_locked` / `classification_rejected` am Meta-Dokument. */
export async function setClassificationFlags(
  libraryKey: string,
  fileId: string,
  flags: { classification_locked?: boolean; classification_rejected?: boolean },
): Promise<void> {
  const set: Record<string, unknown> = {}
  if (typeof flags.classification_locked === 'boolean') {
    set['docMetaJson.classification_locked'] = flags.classification_locked
  }
  if (typeof flags.classification_rejected === 'boolean') {
    set['docMetaJson.classification_rejected'] = flags.classification_rejected
  }
  if (Object.keys(set).length === 0) return
  const col = await getCollectionOnly(libraryKey)
  // _id ist im Index-Schema ein String (`<fileId>-meta`), nicht der ObjectId-Default.
  await col.updateOne(
    { _id: `${fileId}-meta`, kind: 'meta' } as unknown as Parameters<typeof col.updateOne>[0],
    { $set: set },
  )
}
