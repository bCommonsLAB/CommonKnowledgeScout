/**
 * @fileoverview Index-Dokument → Zeile von `index_dokumente` (Welle P6).
 *
 * Prueft, was MongoDB nicht prueft, die Tabelle aber braucht: Kennung, Art
 * und Datei sind Text; die `libraryId` im Dokument ist die der Zeile (sonst
 * landete ein Dokument still in einer fremden Library); der Vektor ist eine
 * Liste endlicher Zahlen. Er wird nicht gekuerzt, gerundet oder umgerechnet
 * (pgvector speichert 4-Byte-Gleitkommazahlen wie die Modelle sie liefern).
 */

import 'server-only'
import type { indexDokumente as t } from '@/lib/db/schema'
import { wieBson } from './shadow-twin-sql-hilfen'

type IndexDoc = Record<string, unknown>

function text(doc: IndexDoc, feld: string): string {
  const wert = doc[feld]
  if (typeof wert !== 'string' || wert === '') throw new Error(`Index-Dokument ohne ${feld} (Text): ${JSON.stringify(doc._id)}`)
  return wert
}

function vektor(wert: unknown, id: string): number[] | null {
  if (wert === undefined || wert === null) return null
  if (!Array.isArray(wert) || wert.length === 0 || !wert.every((v) => typeof v === 'number' && Number.isFinite(v))) {
    throw new Error(`Index-Dokument ${id}: embedding ist keine Liste endlicher Zahlen`)
  }
  return wert as number[]
}

export function alsIndexZeile(libraryId: string, doc: IndexDoc): typeof t.$inferInsert {
  const id = text(doc, '_id')
  const kind = text(doc, 'kind')
  const fileId = text(doc, 'fileId')
  if (doc.libraryId !== libraryId) {
    throw new Error(`Index-Dokument ${id} gehoert zu Library ${JSON.stringify(doc.libraryId)}, nicht zu ${libraryId}`)
  }
  const { _id: _ohneId, embedding, ...rest } = doc
  void _ohneId
  const werte = vektor(embedding, id)
  return {
    libraryId, id, kind, fileId,
    daten: wieBson(rest),
    embedding: werte,
    dimension: werte ? werte.length : null,
  }
}
