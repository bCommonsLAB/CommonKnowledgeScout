/**
 * @fileoverview Kennzahlen ALLER Sammlungen der Datenbank (`$collStats`) — die
 * Rohdaten des Speicher-Schnappschusses (Welle K6).
 *
 * `$collStats` liest nur Verwaltungsdaten der Sammlung, keine Dokumente: der
 * Lauf ist billig, auch bei grossen Vektor-Sammlungen. Gelesen wird in
 * begrenzter Zahl zugleich. Scheitert eine einzelne Sammlung, steht sie mit
 * Grund in `fehler` — sie fehlt nicht still, und der Schnappschuss gilt dann
 * als unvollstaendig (er wird nicht zum Verteilen benutzt).
 */

import { begrenztParallel } from '@/lib/admin/begrenzt-parallel'
import { connectToDatabase } from '@/lib/mongodb-service'
import type { SammlungStat } from './zuordnen'

/** So viele Sammlungen werden gleichzeitig gelesen. */
export const SAMMLUNGEN_PARALLEL = 6
/** Laenger wartet die Messung auf eine einzelne Sammlung nicht; danach steht sie in `fehler`. */
export const COLLSTATS_MAX_MS = 30_000

interface CollStatsZeile {
  storageStats?: { count?: unknown; size?: unknown; storageSize?: unknown; totalIndexSize?: unknown }
}

export interface SammlungFehler {
  name: string
  grund: string
}

function zahl(wert: unknown, feld: string, name: string): number {
  if (typeof wert !== 'number' || !Number.isFinite(wert)) throw new Error(`$collStats von "${name}" ohne Zahl in "${feld}"`)
  return wert
}

/** `storageStats` einer Sammlung → Kennzahlen; wirft, wenn ein Wert fehlt (nie 0 statt „unbekannt"). */
export function sammlungAusCollStats(name: string, zeile: CollStatsZeile | null): SammlungStat {
  const s = zeile?.storageStats
  if (!s) throw new Error(`$collStats von "${name}" ohne storageStats`)
  return {
    name,
    dokumente: zahl(s.count, 'count', name),
    datenBytes: zahl(s.size, 'size', name),
    speicherBytes: zahl(s.storageSize, 'storageSize', name),
    indexBytes: zahl(s.totalIndexSize, 'totalIndexSize', name),
  }
}

/** Alle Sammlungen der Datenbank mit ihren Kennzahlen, nach Name sortiert. */
export async function leseSammlungen(): Promise<{ sammlungen: SammlungStat[]; fehler: SammlungFehler[] }> {
  const db = await connectToDatabase()
  const namen = (await db.listCollections({ type: 'collection' }, { nameOnly: true }).toArray())
    .map((c) => c.name)
    .filter((name) => !name.startsWith('system.'))
    .sort()

  const fehler: SammlungFehler[] = []
  const gelesen = await begrenztParallel(namen, SAMMLUNGEN_PARALLEL, async (name): Promise<SammlungStat | null> => {
    try {
      const zeile = await db.collection(name).aggregate<CollStatsZeile>([{ $collStats: { storageStats: {} } }], { maxTimeMS: COLLSTATS_MAX_MS }).next()
      return sammlungAusCollStats(name, zeile)
    } catch (error) {
      // Die Sammlung bleibt sichtbar: mit Grund in `fehler`, und sie fehlt dann erklaert in den Summen.
      fehler.push({ name, grund: error instanceof Error ? error.message : String(error) })
      return null
    }
  })
  return { sammlungen: gelesen.filter((s): s is SammlungStat => s !== null), fehler: fehler.sort((a, b) => a.name.localeCompare(b.name)) }
}
