/**
 * @fileoverview Libraries der Person an der verbundenen Web-Instanz (Welle O4, H2).
 *
 * Erster lesender Aufruf ueber die Fern-Route (`libraries.meine`). Bei Erfolg
 * merkt sich die App die Kennungen mit der Adresse als Datenort, auch ueber
 * einen Neustart (`datenort-merken.ts`). Lehnt die Web-Instanz das Geraet ab
 * (widerrufen), vergisst sie alle; ist sie nur nicht erreichbar, bleibt der
 * gemerkte Stand, und jeder Zugriff sagt das. Eine Kennung, die es auch auf
 * diesem Geraet gibt, wird markiert und gilt als doppelt.
 */
import 'server-only'
import { vergissVerbundeneLibraries } from '@/lib/db/datenort'
import { parseFernLibraries, type FernLibrary } from '@/lib/geraete/fern-typen'
import { merkeLibrariesDerVerbindung, vergissLibrariesDerVerbindung } from './datenort-merken'
import { fernAufruf, type FernGrund } from './fern-client'

export interface VerbundeneLibrary extends FernLibrary {
  /** Dieselbe Kennung liegt auch in der Datenbank dieses Geraets. */
  auchAufDiesemGeraet: boolean
}

export type VerbundeneLibrariesAntwort =
  | { status: 'ok'; adresse: string; libraries: VerbundeneLibrary[] }
  | { status: FernGrund; meldung: string; adresse?: string }

async function nachFehlschlag(grund: FernGrund): Promise<void> {
  switch (grund) {
    case 'abgelehnt':
      await vergissLibrariesDerVerbindung()
      return
    case 'nicht-verbunden':
      vergissVerbundeneLibraries()
      return
    case 'kein-zugriff':
    case 'nicht-erreichbar':
    case 'fehler':
      return
    default: {
      const unbekannt: never = grund
      throw new Error(`Unbekannter Grund: ${String(unbekannt)}`)
    }
  }
}

export async function verbundeneLibrariesAbrufen(eigeneKennungen: string[]): Promise<VerbundeneLibrariesAntwort> {
  const ergebnis = await fernAufruf('libraries.meine')
  if (!ergebnis.ok) {
    await nachFehlschlag(ergebnis.grund)
    return { status: ergebnis.grund, meldung: ergebnis.meldung, adresse: ergebnis.adresse }
  }
  let libraries: FernLibrary[]
  try {
    libraries = parseFernLibraries(ergebnis.daten)
  } catch (error) {
    return { status: 'fehler', adresse: ergebnis.adresse, meldung: error instanceof Error ? error.message : String(error) }
  }
  const eigene = new Set(eigeneKennungen)
  const verbundene = libraries.map((l) => ({ ...l, auchAufDiesemGeraet: eigene.has(l.id) }))
  await merkeLibrariesDerVerbindung(verbundene)
  return { status: 'ok', adresse: ergebnis.adresse, libraries: verbundene }
}
