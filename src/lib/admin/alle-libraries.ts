/**
 * @fileoverview Alle Libraries der Plattform fuer den Admin (Wellen K7 und K6).
 *
 * Libraries liegen je Person in der Sammlung, die auch der `LibraryService`
 * liest (`libraries[]` am Dokument der Person). Hier wird jede Library-ID
 * genau einmal geliefert, oeffentlich oder nicht — nur Kennung, Name und der
 * Name der Vektor-Sammlung. Nur hinter `pruefeKsAdmin()` aufrufen.
 *
 * Steht dieselbe Kennung in mehreren Dokumenten (Kopien), ist das Ergebnis
 * trotzdem bestimmt: Die Kopien werden nach der Kennung ihres Dokuments
 * geordnet, und je Feld gilt die erste Kopie, die es traegt — eine Kopie ohne
 * Namen verdeckt so nie eine mit Namen.
 *
 * @module admin
 */

import { getCollection } from '@/lib/mongodb-service'
import type { LibraryModellWerte } from '@/lib/llm-models/modell-verwendung'

export interface LibraryKurz {
  libraryId: string
  /** null = die Library traegt keinen Namen (wird nicht durch die Kennung ersetzt). */
  label: string | null
}

export interface LibraryKennungZeile extends LibraryKurz {
  /** Name der Vektor-Sammlung aus der Config; null = (noch) keine eingetragen. */
  vektorSammlung: string | null
}

interface Gruppe {
  _id: string
  labels?: unknown
  vektorSammlungen?: unknown
}

/** Dieselbe Sammlung wie `LibraryService` (dort `collectionName`). */
function sammlung(): string {
  const name = process.env.MONGODB_COLLECTION_NAME
  return name !== undefined && name.trim() !== '' ? name : 'libraries'
}

/** Pipeline: Libraries entpacken, je Kennung eine Zeile mit allen Kopien in fester Reihenfolge. `libraryId` schraenkt auf eine ein. */
export function alleLibrariesPipeline(libraryId?: string): Array<Record<string, unknown>> {
  return [
    { $unwind: '$libraries' },
    { $match: { 'libraries.id': libraryId === undefined ? { $type: 'string', $ne: '' } : libraryId } },
    // Feste Reihenfolge der Kopien — ohne sie waere „die erste" zufaellig.
    { $sort: { _id: 1 } },
    { $group: { _id: '$libraries.id', labels: { $push: '$libraries.label' }, vektorSammlungen: { $push: '$libraries.config.chat.vectorStore.collectionName' } } },
    { $sort: { _id: 1 } },
  ]
}

/** Der erste nicht leere Text der Liste; null, wenn keine Kopie einen traegt. */
function ersterText(werte: unknown): string | null {
  if (!Array.isArray(werte)) return null
  for (const wert of werte) {
    if (typeof wert === 'string' && wert.trim() !== '') return wert.trim()
  }
  return null
}

function kennung(g: Gruppe): LibraryKennungZeile {
  return { libraryId: g._id, label: ersterText(g.labels), vektorSammlung: ersterText(g.vektorSammlungen) }
}

/** Nach Name, dann Kennung; Libraries ohne Namen zuerst. */
function nachName(a: LibraryKurz, b: LibraryKurz): number {
  const x = a.label ?? ''
  const y = b.label ?? ''
  if (x !== y) return x < y ? -1 : 1
  return a.libraryId < b.libraryId ? -1 : a.libraryId > b.libraryId ? 1 : 0
}

/** Jede Library der Plattform genau einmal, mit dem Namen ihrer Vektor-Sammlung — fuer die Speicher-Zuordnung (Welle K6). */
export async function listeLibraryKennungen(): Promise<LibraryKennungZeile[]> {
  const col = await getCollection(sammlung())
  const gruppen = await col.aggregate<Gruppe>(alleLibrariesPipeline()).toArray()
  return gruppen.map(kennung).sort(nachName)
}

/** Jede Library der Plattform genau einmal, nach Name sortiert. */
export async function listeAlleLibraries(): Promise<LibraryKurz[]> {
  return (await listeLibraryKennungen()).map(({ libraryId, label }) => ({ libraryId, label }))
}

/** Eine Library nach Kennung; null, wenn es sie auf der Plattform nicht gibt. */
export async function findeLibraryKurz(libraryId: string): Promise<LibraryKurz | null> {
  if (libraryId.trim() === '') return null
  const col = await getCollection(sammlung())
  const gruppen = await col.aggregate<Gruppe>(alleLibrariesPipeline(libraryId)).toArray()
  if (gruppen.length === 0) return null
  const { libraryId: id, label } = kennung(gruppen[0])
  return { libraryId: id, label }
}

interface ModellZeileRoh {
  email?: unknown
  libraryId: string
  label?: unknown
  transformation?: unknown
  chat?: unknown
}

/**
 * Jede Library-Kopie mit Owner-E-Mail und den Modell-Feldern der Config
 * (`modell-verwendung.ts`). Kopien bleiben einzeln: jede traegt ihre eigene Config.
 */
export async function listeLibraryModellWerte(): Promise<LibraryModellWerte[]> {
  const col = await getCollection(sammlung())
  const zeilen = await col.aggregate<ModellZeileRoh>([
    { $unwind: '$libraries' },
    { $match: { 'libraries.id': { $type: 'string', $ne: '' } } },
    { $project: {
      _id: 0, email: 1, libraryId: '$libraries.id', label: '$libraries.label',
      transformation: '$libraries.config.secretaryService.llmModel', chat: '$libraries.config.chat.models.chat',
    } },
    { $sort: { libraryId: 1, email: 1 } },
  ]).toArray()
  return zeilen.map((z) => ({
    libraryId: z.libraryId,
    label: ersterText([z.label]),
    ownerEmail: ersterText([z.email]),
    werte: { transformation: z.transformation, chat: z.chat },
  }))
}
