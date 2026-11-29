/**
 * @fileoverview Kennzahlen ALLER Sammlungen der Datenbank (`$collStats`) und
 * die Liste aller Libraries — die Rohdaten der Speicher-Uebersicht.
 *
 * `$collStats` liest nur Verwaltungsdaten der Sammlung, keine Dokumente: die
 * Uebersicht ist billig, auch bei grossen Vektor-Sammlungen. Scheitert eine
 * einzelne Sammlung, steht sie mit Grund in `fehler` — sie fehlt nicht still.
 */

import { connectToDatabase } from '@/lib/mongodb-service'
import { LibraryService } from '@/lib/services/library-service'
import type { LibraryKennung, SammlungStat } from './zuordnen'

const GLEICHZEITIG = 8

interface CollStatsZeile {
  storageStats?: { count?: number; size?: number; storageSize?: number; totalIndexSize?: number }
}

const zahl = (wert: unknown, feld: string, name: string): number => {
  if (typeof wert !== 'number' || !Number.isFinite(wert)) throw new Error(`$collStats von "${name}" ohne Zahl in "${feld}"`)
  return wert
}

export async function leseSammlungen(): Promise<{ sammlungen: SammlungStat[]; fehler: Array<{ name: string; grund: string }> }> {
  const db = await connectToDatabase()
  const namen = (await db.listCollections({ type: 'collection' }, { nameOnly: true }).toArray())
    .map((c) => c.name)
    .filter((name) => !name.startsWith('system.'))
    .sort()

  const sammlungen: SammlungStat[] = []
  const fehler: Array<{ name: string; grund: string }> = []
  for (let i = 0; i < namen.length; i += GLEICHZEITIG) {
    await Promise.all(
      namen.slice(i, i + GLEICHZEITIG).map(async (name) => {
        try {
          const zeile = (await db.collection(name).aggregate<CollStatsZeile>([{ $collStats: { storageStats: {} } }]).next()) ?? {}
          const s = zeile.storageStats
          if (!s) throw new Error(`$collStats von "${name}" ohne storageStats`)
          sammlungen.push({
            name,
            dokumente: zahl(s.count, 'count', name),
            datenBytes: zahl(s.size, 'size', name),
            speicherBytes: zahl(s.storageSize, 'storageSize', name),
            indexBytes: zahl(s.totalIndexSize, 'totalIndexSize', name),
          })
        } catch (error) {
          fehler.push({ name, grund: error instanceof Error ? error.message : String(error) })
        }
      }),
    )
  }
  return { sammlungen, fehler }
}

export async function leseLibraryKennungen(): Promise<LibraryKennung[]> {
  const zeilen = await LibraryService.getInstance().listAllLibrariesWithOwner()
  return zeilen.map(({ ownerEmail, library }) => {
    const name = library.config?.chat?.vectorStore?.collectionName
    return {
      id: library.id,
      label: library.label,
      ownerEmail,
      vektorSammlung: typeof name === 'string' && name.trim() !== '' ? name : null,
    }
  })
}
