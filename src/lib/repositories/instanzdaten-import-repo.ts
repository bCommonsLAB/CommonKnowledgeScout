/**
 * @fileoverview Schreibseite des Imports einer Instanz-Sicherung (ADR 0015, Stufe 2, UC14).
 *
 * @description
 * Fuegt einen Datensatz nur ein, wenn es ihn in der Ziel-Library noch nicht
 * gibt — erkannt am fachlichen Schluessel (`instanzdaten-import.ts`), nicht
 * an der `_id` der fremden Instanz. Nie ein Ersetzen, nie ein Aktualisieren:
 * ein vorhandener Datensatz bleibt, wie er ist. Ein Treffer des eindeutigen
 * Indexes der Sammlung beim Einfuegen gilt ebenfalls als „vorhanden".
 *
 * @module repositories
 */

import 'server-only'
import type { Document } from 'mongodb'
import type { ZeilenArt } from '@/lib/library/instanzdaten-format'
import { getCollection } from '@/lib/mongodb-service'
import { sammlungFuerArt } from './instanzdaten-repo'

export type EinfuegeErgebnis = 'neu' | 'vorhanden'

function istDoppelterSchluessel(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { code?: unknown }).code === 11000
}

/** Gibt es den Datensatz (fachlicher Schluessel) in der Ziel-Library schon? */
export async function datensatzVorhanden(art: ZeilenArt, libraryId: string, schluessel: Document): Promise<boolean> {
  const { name, filterNachLibrary } = sammlungFuerArt(art, libraryId)
  const col = await getCollection<Document>(name)
  const filter = filterNachLibrary ? { ...schluessel, libraryId } : schluessel
  return (await col.findOne(filter, { projection: { _id: 1 } })) !== null
}

/** Fuegt ein, wenn der Schluessel frei ist. `daten` traegt keine `_id` (die Instanz vergibt eine neue). */
export async function fuegeEinWennNeu(art: ZeilenArt, libraryId: string, schluessel: Document, daten: Document): Promise<EinfuegeErgebnis> {
  if (await datensatzVorhanden(art, libraryId, schluessel)) return 'vorhanden'
  const col = await getCollection<Document>(sammlungFuerArt(art, libraryId).name)
  try {
    await col.insertOne(daten)
    return 'neu'
  } catch (error) {
    if (istDoppelterSchluessel(error)) return 'vorhanden'
    throw error
  }
}
