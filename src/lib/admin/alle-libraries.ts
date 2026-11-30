/**
 * @fileoverview Alle Libraries der Plattform fuer den Admin (Welle K7).
 *
 * Libraries liegen je Person in der Sammlung, die auch der `LibraryService`
 * liest (`libraries[]` am Dokument der Person). Hier wird jede Library-ID
 * genau einmal geliefert, oeffentlich oder nicht — nur Kennung und Name.
 * Nur hinter `pruefeKsAdmin()` aufrufen.
 *
 * @module admin
 */

import { getCollection } from '@/lib/mongodb-service'

export interface LibraryKurz {
  libraryId: string
  /** null = die Library traegt keinen Namen (wird nicht durch die Kennung ersetzt). */
  label: string | null
}

interface Gruppe {
  _id: string
  label?: unknown
}

/** Dieselbe Sammlung wie `LibraryService` (dort `collectionName`). */
function sammlung(): string {
  const name = process.env.MONGODB_COLLECTION_NAME
  return name !== undefined && name.trim() !== '' ? name : 'libraries'
}

/** Pipeline: Libraries entpacken, je Kennung eine Zeile. `libraryId` schraenkt auf eine ein. */
export function alleLibrariesPipeline(libraryId?: string): Array<Record<string, unknown>> {
  return [
    { $unwind: '$libraries' },
    { $match: { 'libraries.id': libraryId === undefined ? { $type: 'string', $ne: '' } : libraryId } },
    { $group: { _id: '$libraries.id', label: { $first: '$libraries.label' } } },
    { $sort: { label: 1, _id: 1 } },
  ]
}

function kurz(g: Gruppe): LibraryKurz {
  const label = typeof g.label === 'string' && g.label.trim() !== '' ? g.label.trim() : null
  return { libraryId: g._id, label }
}

/** Jede Library der Plattform genau einmal, nach Name sortiert. */
export async function listeAlleLibraries(): Promise<LibraryKurz[]> {
  const col = await getCollection(sammlung())
  const gruppen = await col.aggregate<Gruppe>(alleLibrariesPipeline()).toArray()
  return gruppen.map(kurz)
}

/** Eine Library nach Kennung; null, wenn es sie auf der Plattform nicht gibt. */
export async function findeLibraryKurz(libraryId: string): Promise<LibraryKurz | null> {
  if (libraryId.trim() === '') return null
  const col = await getCollection(sammlung())
  const gruppen = await col.aggregate<Gruppe>(alleLibrariesPipeline(libraryId)).toArray()
  return gruppen.length > 0 ? kurz(gruppen[0]) : null
}

export interface LibraryKennungZeile extends LibraryKurz {
  /** Name der Vektor-Sammlung aus der Config; null = (noch) keine eingetragen. */
  vektorSammlung: string | null
}

/** Wie `listeAlleLibraries`, dazu der Name der Vektor-Sammlung — fuer die Speicher-Zuordnung (Welle K6). */
export async function listeLibraryKennungen(): Promise<LibraryKennungZeile[]> {
  const col = await getCollection(sammlung())
  const gruppen = await col
    .aggregate<Gruppe & { vektorSammlung?: unknown }>([
      { $unwind: '$libraries' },
      { $match: { 'libraries.id': { $type: 'string', $ne: '' } } },
      { $group: { _id: '$libraries.id', label: { $first: '$libraries.label' }, vektorSammlung: { $first: '$libraries.config.chat.vectorStore.collectionName' } } },
      { $sort: { label: 1, _id: 1 } },
    ])
    .toArray()
  return gruppen.map((g) => ({
    ...kurz(g),
    vektorSammlung: typeof g.vektorSammlung === 'string' && g.vektorSammlung.trim() !== '' ? g.vektorSammlung.trim() : null,
  }))
}
