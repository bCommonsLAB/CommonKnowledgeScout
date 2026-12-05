/**
 * @fileoverview Vermerk am Index-Eintrag: aus welchem Stand der Dateien er aufgebaut wurde (ADR 0015, Stufe 2).
 *
 * @description
 * `bibliothek_aus_verzeichnis` zieht nur nach, was sich im Ordner geaendert
 * hat (E14). Dafuer traegt das Meta-Dokument eines Dokuments, das aus dem
 * Ordner aufgebaut wurde, das Feld `verzeichnisAufbau` mit dem Fingerabdruck
 * von Twin-Datei und Embedding-Datei. Ein normaler Ingest laesst das Feld
 * stehen (`$set` ersetzt nur genannte Felder); weicht dann die Datei ab, wird
 * das Dokument beim naechsten Nachziehen aus dem Ordner neu aufgebaut — ohne
 * Embedding-Aufruf. Das Feld steht ausserhalb von `docMetaJson` und erscheint
 * nirgends in der Anzeige.
 *
 * @module repositories
 */

import type { Document } from 'mongodb'
import { getCollectionOnly } from './vector-repo'

export interface IndexStand {
  /** Ein Meta-Dokument existiert. */
  imIndex: boolean
  /** Fingerabdruck der Dateien beim letzten Aufbau aus dem Ordner; null = nie aus dem Ordner aufgebaut. */
  verzeichnisAufbau: string | null
}

/** Stand im Index je Quelle (`fileId`); Quellen ohne Meta-Dokument fehlen in der Karte. */
export async function ladeIndexStaende(libraryKey: string, fileIds: string[]): Promise<Map<string, IndexStand>> {
  const staende = new Map<string, IndexStand>()
  if (fileIds.length === 0) return staende
  const col = await getCollectionOnly(libraryKey)
  const zeilen = await col
    .find({ kind: 'meta', fileId: { $in: fileIds } }, { projection: { _id: 0, fileId: 1, verzeichnisAufbau: 1 } })
    .toArray()
  for (const zeile of zeilen) {
    const vermerk = zeile.verzeichnisAufbau
    staende.set(String(zeile.fileId), { imIndex: true, verzeichnisAufbau: typeof vermerk === 'string' ? vermerk : null })
  }
  return staende
}

/**
 * Nach dem Aufbau aus dem Ordner: Fingerabdruck vermerken und — wenn die
 * Twin-Datei ihn nennt — den Zeitpunkt des Ingests (`indexed_at`) uebernehmen.
 * Die Vektoren stammen aus diesem Ingest, nicht aus dem Aufbau.
 */
export async function vermerkeAufbau(libraryKey: string, fileId: string, args: { verzeichnisAufbau: string; upsertedAt: string | null }): Promise<void> {
  const col = await getCollectionOnly(libraryKey)
  if (args.upsertedAt !== null) {
    await col.updateMany({ fileId } as Document, { $set: { upsertedAt: args.upsertedAt } })
  }
  const res = await col.updateOne({ _id: `${fileId}-meta`, kind: 'meta' } as Document, { $set: { verzeichnisAufbau: args.verzeichnisAufbau } })
  if (res.matchedCount === 0) throw new Error(`Kein Meta-Dokument fuer ${fileId} nach dem Aufbau`)
}
