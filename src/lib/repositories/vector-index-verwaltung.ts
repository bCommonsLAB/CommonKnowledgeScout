/**
 * @fileoverview Anlegen und Löschen des Vektor-Suchindex einer Library.
 *
 * @description
 * Domäne P6 (`library-lebenszyklus.plan.md` §11). Auf dem Server ist das ein
 * Atlas-Search-Index (`createSearchIndexes`/`dropSearchIndex`); die
 * Drizzle-Umsetzung legt stattdessen einen HNSW-Index je Library an. Bis zur
 * Naht (Stufe 3) standen diese Aufrufe in den Routen `index` und
 * `index-status`; Verhalten unverändert.
 */

import type { Library } from '@/types/library'
import { getCollectionOnly, getVectorCollection, VECTOR_SEARCH_INDEX_NAME } from './vector-repo'

/**
 * Basis-Indizes und Vektor-Suchindex der Sammlung anlegen, falls in diesem
 * Prozess noch nicht geschehen (`getVectorCollection`).
 */
export async function ensureVectorIndex(libraryKey: string, dimension: number, library: Library): Promise<void> {
  await getVectorCollection(libraryKey, dimension, library)
}

/**
 * Löscht den Vektor-Suchindex. Erst über die Collection-Methode, sonst über
 * `db.command` (ältere Treiber); Fehler des zweiten Wegs gehen an den Aufrufer.
 */
export async function dropVectorIndex(libraryKey: string): Promise<void> {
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
