/**
 * @fileoverview Der Zugang endet am Library-Ordner: gemeinsame Pruefung aller Provider.
 *
 * @description
 * Kennungen und Namen kommen von aussen (Browser, Bruecke, gespeicherte
 * Verweise). Jeder Provider prueft sie HIER, bevor er sie in einen Pfad oder
 * eine Adresse einsetzt. Ein Verstoss wirft laut; nichts wird umgedeutet
 * (kein Basename, kein Rueckfall auf die Wurzel). Die Meldungen nennen weder
 * den Library-Ordner noch den abgewiesenen Pfad.
 *
 * Laeuft in Browser und Server. Verknuepfungen im Dateisystem prueft
 * zusaetzlich `lokale-grenze.ts` (nur Server).
 *
 * @see docs/contracts/storage-contracts.md §11
 * @module storage
 */

import { relativerPfadAusKennung } from './pfad-kennung'
import { StorageError } from './types'

export type GrenzVerstoss = 'OUTSIDE_LIBRARY' | 'INVALID_NAME' | 'INVALID_ID' | 'ROOT_PROTECTED'

const STATUS: Record<GrenzVerstoss, number> = {
  OUTSIDE_LIBRARY: 403,
  INVALID_NAME: 400,
  INVALID_ID: 400,
  ROOT_PROTECTED: 403,
}

/** Verstoss gegen die Grenze; `status` nehmen die Storage-Routen als HTTP-Status. */
export class LibraryGrenzeFehler extends StorageError {
  readonly status: number

  constructor(message: string, code: GrenzVerstoss, provider: string) {
    super(message, code, provider)
    this.name = 'LibraryGrenzeFehler'
    this.status = STATUS[code]
  }
}

export function ausserhalbDerLibrary(provider: string): LibraryGrenzeFehler {
  return new LibraryGrenzeFehler('Zugriff abgelehnt: Das Element liegt nicht im Ordner dieser Library.', 'OUTSIDE_LIBRARY', provider)
}

/** Loest prozentkodierte Punkte und Trenner auf, auch mehrfach kodierte. */
function entschluesselt(text: string): string {
  let aktuell = text
  // Jeder Durchgang verkuerzt den Text; die Schleife endet also immer.
  for (;;) {
    const naechster = aktuell.replace(/%(25|2e|2f|5c|00)/gi, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)))
    if (naechster === aktuell) return aktuell
    aktuell = naechster
  }
}

const istPunktTeil = (teil: string): boolean => teil.trim() === '.' || teil.trim() === '..'

/** Traegt der Pfad einen Teil, der in irgendeiner Schreibweise aus dem Ordner fuehrt? */
function fuehrtHinaus(relativerPfad: string): boolean {
  return entschluesselt(relativerPfad).split(/[/\\]/).some(istPunktTeil)
}

/**
 * Prueft den Namen einer neuen Datei oder eines neuen Ordners und gibt ihn
 * unveraendert zurueck. Umlaute, Sonderzeichen, Prozentzeichen und mehrere
 * Punkte („Teil..2.pdf") sind erlaubt.
 */
export function pruefeEintragsname(name: unknown, provider: string): string {
  const ungueltig = (grund: string) => new LibraryGrenzeFehler(`Ungueltiger Name: ${grund}`, 'INVALID_NAME', provider)
  if (typeof name !== 'string' || name.trim() === '') throw ungueltig('Der Name fehlt.')
  const klar = entschluesselt(name)
  if (/[/\\]/.test(klar)) throw ungueltig('Schraegstriche sind nicht erlaubt.')
  if (istPunktTeil(klar)) throw ungueltig('Der Name darf nicht nur aus Punkten bestehen.')
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(klar)) throw ungueltig('Steuerzeichen sind nicht erlaubt.')
  return name
}

/** Prueft einen Pfad relativ zum Library-Ordner (Trenner `/`); '' ist die Wurzel. */
export function pruefeRelativenPfad(relativerPfad: string, provider: string): string {
  if (relativerPfad.includes('\0') || relativerPfad.startsWith('/') || fuehrtHinaus(relativerPfad)) {
    throw ausserhalbDerLibrary(provider)
  }
  return relativerPfad
}

/**
 * Relativer Pfad (Trenner `/`, '' = Library-Ordner) aus einer Pfad-Kennung.
 * Wirft bei fremder Bauart und bei Pfaden, die aus dem Ordner fuehren.
 */
export function pfadAusKennung(kennung: string, provider: string): string {
  if (kennung === 'root') return ''
  const relativ = relativerPfadAusKennung(kennung)
  if (relativ === null) {
    throw new LibraryGrenzeFehler(
      `Kennung "${kennung.slice(0, 60)}" ist keine Pfad-Kennung dieser Library ` +
        '(alte Kennung oder Kennung eines anderen Speichers). Datei im Archiv neu waehlen.',
      'INVALID_ID',
      provider,
    )
  }
  return pruefeRelativenPfad(relativ, provider)
}

/** Loeschen, Verschieben und Umbenennen gelten nie dem Library-Ordner selbst. */
export function pruefeNichtWurzel(kennung: string, provider: string): void {
  if (kennung === 'root') {
    throw new LibraryGrenzeFehler('Der Ordner der Library selbst kann nicht geloescht, verschoben oder umbenannt werden.', 'ROOT_PROTECTED', provider)
  }
}

/** HTTP-Status eines Grenzverstosses, sonst `null`. */
export function grenzStatus(error: unknown): number | null {
  return error instanceof LibraryGrenzeFehler ? error.status : null
}
