/**
 * @fileoverview Anlegen und Löschen des Vektor-Suchindex einer Library.
 *
 * @description
 * Domäne P6 (`library-lebenszyklus.plan.md` §11). Auf dem Server ist das ein
 * Atlas-Search-Index (`createSearchIndexes`/`dropSearchIndex`). Unter
 * `postgres` (Welle P6) sucht die Instanz exakt über pgvector ohne
 * Näherungs-Index (Plan §11.10): Es gibt keinen Suchindex anzulegen oder zu
 * löschen. `vektorSuchArt()` sagt den Routen `index` und `index-status`, was
 * gilt, damit sie das melden statt Atlas zu fragen.
 */

import 'server-only'
import { waehleUmsetzung } from '@/lib/db/umsetzung'
import type { Library } from '@/types/library'
import { getCollectionOnly, getVectorCollection, VECTOR_SEARCH_INDEX_NAME } from './vector-repo'

/** `atlas`: Atlas-Suchindex je Sammlung (Server); `exakt`: pgvector ohne Suchindex (SQL, §11.10). */
export type VektorSuchArt = 'atlas' | 'exakt'

export async function vektorSuchArt(): Promise<VektorSuchArt> {
  return waehleUmsetzung<VektorSuchArt>({ mongodb: () => 'atlas', postgres: () => 'exakt' })
}

/** Hinweis fuer die Routen unter `postgres`. */
export const HINWEIS_EXAKTE_SUCHE =
  'Exakte Vektorsuche (pgvector) ohne Suchindex: Es gibt keinen Index anzulegen, zu pruefen oder zu loeschen.'

/**
 * Basis-Indizes und Vektor-Suchindex der Sammlung anlegen, falls in diesem
 * Prozess noch nicht geschehen (`getVectorCollection`). Unter `postgres`
 * nichts zu tun (siehe oben).
 */
export async function ensureVectorIndex(libraryKey: string, dimension: number, library: Library): Promise<void> {
  if ((await vektorSuchArt()) === 'exakt') return
  await getVectorCollection(libraryKey, dimension, library)
}

/**
 * Löscht den Vektor-Suchindex. Erst über die Collection-Methode, sonst über
 * `db.command` (ältere Treiber); Fehler des zweiten Wegs gehen an den Aufrufer.
 */
export async function dropVectorIndex(libraryKey: string): Promise<void> {
  if ((await vektorSuchArt()) === 'exakt') return
  const col = await getCollectionOnly(libraryKey)
  try {
    await col.dropSearchIndex(VECTOR_SEARCH_INDEX_NAME)
  } catch {
    await col.db.command({
      dropSearchIndex: col.collectionName,
      name: VECTOR_SEARCH_INDEX_NAME,
    })
  }
}
