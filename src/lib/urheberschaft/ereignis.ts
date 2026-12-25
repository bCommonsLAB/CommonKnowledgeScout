/**
 * @fileoverview Was an einem Stueck geschah: der strukturierte Teil eines
 * Eintrags im Aktions-Protokoll (Welle Z1).
 *
 * Das Protokoll sagt WER, WANN und WARUM; das Ereignis sagt, an WELCHER Datei
 * WAS geschah. Daraus lesen zwei Stellen: „Hochgeladen von …“ fuer Dateien
 * ohne Twin (`quelle-urheber.ts`) und die Liste „Was ist neu?“.
 *
 * @module urheberschaft
 */

export const STUECK_AKTIONEN = [
  'hochgeladen', // neue Datei, auch ueber die Bruecke angelegt
  'ersetzt', // vorhandene Datei mit neuem Inhalt gespeichert
  'aufbereitet', // Transkript oder Transformation erzeugt
  'veroeffentlicht',
  'zurueckgezogen',
  'verschoben', // auch umbenannt
  'geloescht',
] as const
export type StueckAktion = (typeof STUECK_AKTIONEN)[number]

export interface StueckEreignis {
  aktion: StueckAktion
  /** Datei-Kennung NACH der Aktion. */
  sourceId: string
  /** Datei- oder Ordnername; fehlt, wenn er nicht mehr zu ermitteln war. */
  name?: string
  /** Kennung des Ordners, in dem die Datei liegt, soweit bekannt. */
  ordnerId?: string
  /** Kennung VOR der Aktion (`verschoben`, `ersetzt` nach Loeschen und Neuanlegen). */
  vorherigeSourceId?: string
  typ?: 'datei' | 'ordner'
}

/**
 * Technische Ablage (Twin-Ordner `_Quelle.pdf`, `.ks`, `.templates`): Was dort
 * liegt, schreibt die Maschine; es ist kein Hochladen durch eine Person.
 */
export function istTechnischerPfad(pfad: string): boolean {
  return pfad.split('/').some((teil) => teil.startsWith('_') || teil.startsWith('.'))
}
