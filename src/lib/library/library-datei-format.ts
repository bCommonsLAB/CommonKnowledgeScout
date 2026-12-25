/**
 * @fileoverview Format der Library-Datei `.knowledgescout/library.json` (reine Funktionen).
 *
 * @description
 * ADR 0015: Die Datei ist die Wahrheit. Die Einstellungen einer Library liegen
 * ohne Geheimnisse als Datei in ihrem Wurzelordner (Plan `library-lebenszyklus`,
 * E11). Das Format ist als Contract veroeffentlicht
 * (`docs/contracts/library-datei-format.md`, Gegenpruefung S6), damit fremde
 * Software die Datei lesen kann.
 *
 * In der Datei steht, was die Library ausmacht: Kennung, Name, Einstellungen.
 * NICHT in der Datei steht, was zur Instanz gehoert: Speicherart, Pfad,
 * Speicher-Verbindung, Lesezeichen (Storage-Ids), Mitglieder.
 *
 * Kein stiller Fallback: Eine Datei mit unbekanntem Format oder neuerer
 * Version wird abgewiesen, nicht geraten. Ein Geheimnis, das die Deny-List
 * (`config-export.ts`) nicht kennt, bricht das Schreiben ab.
 *
 * @module library/library-datei-format
 */

import type { Library, StorageConfig } from '@/types/library'
import { stripLibraryConfigSecrets } from './config-export'
import { FREIGABE_WERTE, istFreigabe } from '@/lib/freigabe/freigabe'
import { OriginalEinstellungFehler, pruefeOriginalLibraryConfig } from '@/lib/originale/originale'

export const LIBRARY_DATEI_ORDNER = '.knowledgescout'
export const LIBRARY_DATEI_NAME = 'library.json'
export const LIBRARY_DATEI_FORMAT = 'knowledgescout.library'
/** Hoechste Formatversion, die diese Anwendung schreibt und liest. */
export const LIBRARY_DATEI_VERSION = 1

/** Was die Library ausmacht — ohne Geheimnisse, ohne Instanz-Angaben. */
export interface LibraryDateiInhalt {
  id: string
  label: string
  icon?: string
  isEnabled: boolean
  /** Fehlt bei Libraries, die das Feld nie bekommen haben (Befund 26.12.2026). */
  transcription?: Library['transcription']
  config: StorageConfig
}

export interface LibraryDatei {
  format: typeof LIBRARY_DATEI_FORMAT
  formatVersion: number
  /** ISO-Zeitpunkt des Schreibens; zaehlt beim Vergleich nicht mit. */
  geschriebenAm: string
  library: LibraryDateiInhalt
}

export class LibraryDateiFehler extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'LibraryDateiFehler'
  }
}

/**
 * Feldnamen, die auf ein Geheimnis ENDEN (Sicherheitsnetz hinter der Deny-List).
 * Am Wortende verankert: `secretaryService` und `maxTokens` sind keine Treffer.
 */
const GEHEIMNIS_SCHLUESSEL = /(api[_-]?key|secret|passwor[dt]([_-]?hash)?|connection[_-]?string|token)$/i

function istObjekt(wert: unknown): wert is Record<string, unknown> {
  return typeof wert === 'object' && wert !== null && !Array.isArray(wert)
}

/** Entfernt leere Geheimnis-Felder und meldet gefuellte (Pfad in Punkt-Schreibweise). */
function bereinige(wert: unknown, pfad: string, gefunden: string[]): unknown {
  if (Array.isArray(wert)) return wert.map((eintrag, i) => bereinige(eintrag, `${pfad}[${i}]`, gefunden))
  if (!istObjekt(wert)) return wert
  const ergebnis: Record<string, unknown> = {}
  for (const [schluessel, inhalt] of Object.entries(wert)) {
    const hier = pfad ? `${pfad}.${schluessel}` : schluessel
    if (GEHEIMNIS_SCHLUESSEL.test(schluessel)) {
      // Die Deny-List leert bekannte Geheimnisse; was hier noch Text traegt, kennt sie nicht.
      if (typeof inhalt === 'string' && inhalt.trim() !== '') gefunden.push(hier)
      if (inhalt === undefined || inhalt === null || typeof inhalt === 'string') continue
    }
    ergebnis[schluessel] = bereinige(inhalt, hier, gefunden)
  }
  return ergebnis
}

/** Baut den Inhalt der Library-Datei. Wirft, wenn ein Geheimnis uebrig bliebe. */
export function baueLibraryDatei(library: Library, jetzt: Date = new Date()): LibraryDatei {
  const gefunden: string[] = []
  const config = bereinige(stripLibraryConfigSecrets(library.config ?? {}), 'config', gefunden) as StorageConfig
  if (gefunden.length > 0) {
    throw new LibraryDateiFehler(
      `Library-Datei nicht geschrieben: Feld(er) mit Geheimnis-Namen tragen einen Wert (${gefunden.join(', ')}). ` +
      'Die Deny-List in src/lib/library/config-export.ts muss dieses Feld kennen.',
    )
  }
  return {
    format: LIBRARY_DATEI_FORMAT,
    formatVersion: LIBRARY_DATEI_VERSION,
    geschriebenAm: jetzt.toISOString(),
    library: {
      id: library.id,
      label: library.label,
      ...(library.icon ? { icon: library.icon } : {}),
      isEnabled: library.isEnabled,
      ...(library.transcription === undefined ? {} : { transcription: library.transcription }),
      config,
    },
  }
}

export function serialisiereLibraryDatei(datei: LibraryDatei): string {
  return `${JSON.stringify(datei, null, 2)}\n`
}

/** Liest und prueft den Text einer Library-Datei. Wirft bei allem, was nicht dem Contract entspricht. */
export function leseLibraryDateiText(text: string): LibraryDatei {
  let roh: unknown
  try {
    roh = JSON.parse(text)
  } catch (error) {
    throw new LibraryDateiFehler(`Library-Datei ist kein gueltiges JSON: ${error instanceof Error ? error.message : String(error)}`)
  }
  if (!istObjekt(roh)) throw new LibraryDateiFehler('Library-Datei: oberste Ebene ist kein Objekt')
  if (roh.format !== LIBRARY_DATEI_FORMAT) {
    throw new LibraryDateiFehler(`Library-Datei: format ist "${String(roh.format)}", erwartet "${LIBRARY_DATEI_FORMAT}"`)
  }
  const version = roh.formatVersion
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
    throw new LibraryDateiFehler(`Library-Datei: formatVersion "${String(version)}" ist keine ganze Zahl ab 1`)
  }
  if (version > LIBRARY_DATEI_VERSION) {
    throw new LibraryDateiFehler(
      `Library-Datei: formatVersion ${version} ist neuer als diese Anwendung (liest bis ${LIBRARY_DATEI_VERSION}) — Anwendung aktualisieren`,
    )
  }
  if (typeof roh.geschriebenAm !== 'string' || Number.isNaN(Date.parse(roh.geschriebenAm))) {
    throw new LibraryDateiFehler('Library-Datei: geschriebenAm fehlt oder ist kein Zeitpunkt')
  }
  const lib = roh.library
  if (!istObjekt(lib)) throw new LibraryDateiFehler('Library-Datei: library fehlt')
  if (typeof lib.id !== 'string' || lib.id.trim() === '') throw new LibraryDateiFehler('Library-Datei: library.id fehlt')
  if (typeof lib.label !== 'string' || lib.label.trim() === '') throw new LibraryDateiFehler('Library-Datei: library.label fehlt')
  if (typeof lib.isEnabled !== 'boolean') throw new LibraryDateiFehler('Library-Datei: library.isEnabled ist kein Wahrheitswert')
  if (lib.transcription !== undefined && lib.transcription !== 'shadowTwin' && lib.transcription !== 'db') {
    throw new LibraryDateiFehler(`Library-Datei: library.transcription "${String(lib.transcription)}" ist unbekannt`)
  }
  if (lib.icon !== undefined && typeof lib.icon !== 'string') throw new LibraryDateiFehler('Library-Datei: library.icon ist kein Text')
  if (!istObjekt(lib.config)) throw new LibraryDateiFehler('Library-Datei: library.config fehlt')
  // E16/F1 (Contract §3): Die Mindest-Freigabe hat feste Werte; ein unbekannter ist ein Fehler, kein Ersatz.
  if (lib.config.mindestFreigabe !== undefined && !istFreigabe(lib.config.mindestFreigabe)) {
    throw new LibraryDateiFehler(
      `Library-Datei: library.config.mindestFreigabe "${String(lib.config.mindestFreigabe)}" ist unbekannt (erlaubt: ${FREIGABE_WERTE.join(', ')})`,
    )
  }
  // Welle Q2: Vorgaben fuer Ablage und Anzeige des Originals — feste Werte, fehlt = Vorgabe.
  try {
    pruefeOriginalLibraryConfig(lib.config, 'Library-Datei: library.config')
  } catch (err) {
    if (err instanceof OriginalEinstellungFehler) throw new LibraryDateiFehler(err.message)
    throw err
  }
  return roh as unknown as LibraryDatei
}

/** JSON mit sortierten Schluesseln — Grundlage fuer den Vergleich zweier Fassungen. */
function stabil(wert: unknown): string {
  if (Array.isArray(wert)) return `[${wert.map(stabil).join(',')}]`
  if (!istObjekt(wert)) return JSON.stringify(wert) ?? 'null'
  const teile = Object.keys(wert).filter((k) => wert[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${stabil(wert[k])}`)
  return `{${teile.join(',')}}`
}

/** Gleicher Inhalt? Zeitpunkt des Schreibens und Reihenfolge der Schluessel zaehlen nicht. */
export function libraryDateiInhaltGleich(a: LibraryDatei, b: LibraryDatei): boolean {
  return a.formatVersion === b.formatVersion && stabil(a.library) === stabil(b.library)
}

/** Oberste Config-Schluessel, in denen sich zwei Fassungen unterscheiden (fuer den Pruefbericht). */
export function abweichendeBereiche(a: LibraryDatei, b: LibraryDatei): string[] {
  const bereiche: string[] = []
  for (const feld of ['id', 'label', 'icon', 'isEnabled', 'transcription'] as const) {
    if (stabil(a.library[feld]) !== stabil(b.library[feld])) bereiche.push(feld)
  }
  const ca = a.library.config as Record<string, unknown>
  const cb = b.library.config as Record<string, unknown>
  for (const schluessel of [...new Set([...Object.keys(ca), ...Object.keys(cb)])].sort()) {
    if (stabil(ca[schluessel]) !== stabil(cb[schluessel])) bereiche.push(`config.${schluessel}`)
  }
  return bereiche
}
