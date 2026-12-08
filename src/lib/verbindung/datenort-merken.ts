/**
 * @fileoverview Datenort verbundener Libraries ueber Neustarts merken (Welle H2).
 *
 * Das Verzeichnis in `src/lib/db/datenort.ts` lebt im Prozess. Diese Datei
 * haelt es mit der gespeicherten Verbindung (`verbindung-ablage.ts`) gleich:
 * - Nach einem Neustart fuellt `stelleDatenortBereit` es einmal aus der
 *   Ablage, ohne die Web-Instanz zu fragen. Die Wahlstelle ruft das vor der
 *   ersten Wahl je Library.
 * - Ein Abruf der Liste ersetzt die gemerkten Libraries; ein Steckbrief
 *   bleibt erhalten, solange die Library in der Liste bleibt.
 * - Lehnt die Web-Instanz das Geraet ab (widerrufen), vergisst die App alle
 *   Libraries dieser Verbindung, in der Ablage und im Prozess.
 *
 * Ist die Web-Instanz nur nicht erreichbar, bleibt alles gemerkt: Die
 * Library liegt weiter dort, und jeder Zugriff sagt, dass sie gerade nicht
 * erreichbar ist (kein Ausweichen auf lokale Daten).
 */
import 'server-only'
import { merkeVerbundeneLibraries, vergissVerbundeneLibraries } from '@/lib/db/datenort'
import { holeGeraeteBruecke } from './geraete-bruecke'
import { leseVerbindung, schreibeVerbindung, type GemerkteLibrary, type GespeicherteVerbindung } from './verbindung-ablage'

let geladen = false

function insVerzeichnis(v: GespeicherteVerbindung): void {
  const libraries = v.libraries ?? []
  merkeVerbundeneLibraries(v.adresse, libraries.map((l) => l.id), libraries.filter((l) => l.auchAufDiesemGeraet).map((l) => l.id))
}

/**
 * Fuellt das Verzeichnis einmal je Prozess aus der Ablage. Ohne Bruecke
 * (Web-Instanz, Development ohne Electron) gibt es nichts zu merken.
 * Eine beschaedigte Ablage wirft: Welche Library wo liegt, ist dann unbekannt.
 */
export async function stelleDatenortBereit(): Promise<void> {
  if (geladen) return
  const bruecke = holeGeraeteBruecke()
  const v = bruecke ? await leseVerbindung(bruecke) : null
  if (v) insVerzeichnis(v)
  geladen = true
}

/** Nur fuer Tests: wie nach einem Neustart. */
export function datenortWieNachNeustart(): void {
  geladen = false
  vergissVerbundeneLibraries()
}

async function verbindungZumAendern(): Promise<{ v: GespeicherteVerbindung; schreiben: (n: GespeicherteVerbindung) => Promise<void> } | null> {
  const bruecke = holeGeraeteBruecke()
  if (!bruecke) return null
  const v = await leseVerbindung(bruecke)
  return v ? { v, schreiben: (n) => schreibeVerbindung(bruecke, n) } : null
}

/** Ersetzt die gemerkten Libraries nach einem Abruf der Liste. */
export async function merkeLibrariesDerVerbindung(libraries: Omit<GemerkteLibrary, 'steckbrief'>[]): Promise<void> {
  const z = await verbindungZumAendern()
  if (!z) throw new Error('Libraries einer Verbindung lassen sich ohne gespeicherte Verbindung nicht merken.')
  const steckbriefe = new Map((z.v.libraries ?? []).map((l) => [l.id, l.steckbrief]))
  const neu = { ...z.v, libraries: libraries.map((l) => ({ ...l, steckbrief: steckbriefe.get(l.id) })) }
  await z.schreiben(neu)
  insVerzeichnis(neu)
  geladen = true
}

/** Merkt den Steckbrief einer geoeffneten Library; sie muss zur Verbindung gehoeren. */
export async function merkeSteckbrief(libraryId: string, steckbrief: Record<string, unknown>): Promise<void> {
  const z = await verbindungZumAendern()
  const libraries = z?.v.libraries ?? []
  if (!z || !libraries.some((l) => l.id === libraryId)) {
    throw new Error(`Library ${libraryId} gehört zu keiner gemerkten Verbindung.`)
  }
  await z.schreiben({ ...z.v, libraries: libraries.map((l) => (l.id === libraryId ? { ...l, steckbrief } : l)) })
}

/**
 * Vergisst alle Libraries der Verbindung (widerrufen) und die dafuer
 * uebernommenen Secretary-Zugaenge (E10); die Verbindung selbst bleibt zum
 * Trennen, ein von Hand eingetragener Secretary auch.
 */
export async function vergissLibrariesDerVerbindung(): Promise<void> {
  vergissVerbundeneLibraries()
  const z = await verbindungZumAendern()
  if (z?.v.libraries || z?.v.secretary?.libraries) {
    const ohne: GespeicherteVerbindung = { ...z.v }
    delete ohne.libraries
    if (ohne.secretary) {
      const secretary = { ...ohne.secretary }
      delete secretary.libraries
      ohne.secretary = secretary
    }
    await z.schreiben(ohne)
  }
}

/** Gemerkte Libraries mit Adresse, fuer Listen der Oberflaeche; leer ohne Verbindung. */
export async function gemerkteLibraries(): Promise<{ adresse: string; libraries: GemerkteLibrary[] } | null> {
  const z = await verbindungZumAendern()
  return z ? { adresse: z.v.adresse, libraries: z.v.libraries ?? [] } : null
}
