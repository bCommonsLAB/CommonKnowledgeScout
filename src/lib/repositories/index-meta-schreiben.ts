/**
 * @fileoverview Schreibzugriffe auf Felder der Meta-Dokumente des Index.
 *
 * @description
 * Domäne P6 (`library-lebenszyklus.plan.md` §11). Sammel-Update für
 * berechnete Felder (Ähnlichkeits-Nachbarn, Teppich-Lagen) und die Flags der
 * DIVA-Klassifikation; unverändert aus `graph/similarity-persist`,
 * `graph/teppich-persist` und der Route `diva-texture/material-classification`
 * übernommen. Meta-`_id`-Schema: `${fileId}-meta`. Welle P6: unter `postgres`
 * die Tabelle `index_dokumente` (§11.10).
 */

import 'server-only'
import type { AnyBulkWriteOperation, Document } from 'mongodb'
import { f } from './index-filter'
import { waehleIndex, type IndexOrt } from './index-ort'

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
export async function updateMetaFieldsBulk(ort: IndexOrt, updates: MetaFeldUpdate[]): Promise<MetaFeldErgebnis> {
  return waehleIndex<MetaFeldErgebnis>(ort, {
    mongodb: async (col) => {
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
    },
    postgres: async (ix) => {
      const summe: MetaFeldErgebnis = { matchedCount: 0, modifiedCount: 0 }
      for (const u of updates) {
        const r = await ix.setze([f.gleich('_id', `${u.fileId}-meta`), f.gleich('kind', 'meta')], u.set, u.unset ?? [], false)
        summe.matchedCount += r.getroffen
        summe.modifiedCount += r.geaendert
      }
      return summe
    },
  })
}

/** Setzt die Flags `classification_locked` / `classification_rejected` am Meta-Dokument. */
export async function setClassificationFlags(
  ort: IndexOrt,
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
  await waehleIndex(ort, {
    mongodb: async (col) => {
      // _id ist im Index-Schema ein String (`<fileId>-meta`), nicht der ObjectId-Default.
      await col.updateOne(
        { _id: `${fileId}-meta`, kind: 'meta' } as unknown as Parameters<typeof col.updateOne>[0],
        { $set: set },
      )
    },
    postgres: async (ix) => {
      await ix.setze([f.gleich('_id', `${fileId}-meta`), f.gleich('kind', 'meta')], set, [], false)
    },
  })
}

/**
 * `$set` (und `$unset`) am Meta-Dokument `<fileId>-meta` (Pfade wie
 * `docMetaJson.x`); false = kein Meta-Dokument. Gemeinsamer Weg der Repos,
 * die einzelne Felder schreiben (Korrekturen, Hebel, Uebersetzungen).
 */
export async function setzeMetaDokument(
  ort: IndexOrt,
  fileId: string,
  set: Record<string, unknown>,
  unset: string[] = [],
): Promise<boolean> {
  return waehleIndex(ort, {
    mongodb: async (col) => {
      const update: Record<string, unknown> = {}
      if (Object.keys(set).length > 0) update.$set = set
      if (unset.length > 0) update.$unset = Object.fromEntries(unset.map((k) => [k, '']))
      const res = await col.updateOne({ _id: `${fileId}-meta`, kind: 'meta' } as Partial<Document>, update)
      return res.matchedCount > 0
    },
    postgres: async (ix) => (await ix.setze([f.gleich('_id', `${fileId}-meta`), f.gleich('kind', 'meta')], set, unset, false)).getroffen > 0,
  })
}
