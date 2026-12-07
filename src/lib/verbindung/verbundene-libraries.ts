/**
 * @fileoverview Libraries der Person an der verbundenen Web-Instanz (Welle O4).
 *
 * Erster lesender Aufruf ueber die Fern-Route (`libraries.meine`). Bei Erfolg
 * traegt die App die Kennungen mit der Adresse als Datenort ein
 * (`src/lib/db/datenort.ts`); bei jedem Fehlschlag leert sie das Verzeichnis,
 * damit nichts auf einen alten Stand zeigt. Eine Kennung, die es auch auf
 * diesem Geraet gibt, wird markiert und gilt als doppelt.
 */
import 'server-only'
import { merkeVerbundeneLibraries, vergissVerbundeneLibraries } from '@/lib/db/datenort'
import { parseFernLibraries, type FernLibrary } from '@/lib/geraete/fern-typen'
import { fernAufruf, type FernGrund } from './fern-client'

export interface VerbundeneLibrary extends FernLibrary {
  /** Dieselbe Kennung liegt auch in der Datenbank dieses Geraets. */
  auchAufDiesemGeraet: boolean
}

export type VerbundeneLibrariesAntwort =
  | { status: 'ok'; adresse: string; libraries: VerbundeneLibrary[] }
  | { status: FernGrund; meldung: string; adresse?: string }

export async function verbundeneLibrariesAbrufen(eigeneKennungen: string[]): Promise<VerbundeneLibrariesAntwort> {
  const ergebnis = await fernAufruf('libraries.meine')
  if (!ergebnis.ok) {
    vergissVerbundeneLibraries()
    return { status: ergebnis.grund, meldung: ergebnis.meldung, adresse: ergebnis.adresse }
  }
  let libraries: FernLibrary[]
  try {
    libraries = parseFernLibraries(ergebnis.daten)
  } catch (error) {
    vergissVerbundeneLibraries()
    return { status: 'fehler', adresse: ergebnis.adresse, meldung: error instanceof Error ? error.message : String(error) }
  }
  const eigene = new Set(eigeneKennungen)
  merkeVerbundeneLibraries(ergebnis.adresse, libraries.map((l) => l.id), eigene)
  return {
    status: 'ok',
    adresse: ergebnis.adresse,
    libraries: libraries.map((l) => ({ ...l, auchAufDiesemGeraet: eigene.has(l.id) })),
  }
}
