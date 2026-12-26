/**
 * @fileoverview Form der Personen-Angaben fuer die Oberflaeche (ohne E-Mail).
 *
 * @module urheberschaft
 */

import type { EinladeRolle } from '@/types/library-einladung'
import type { StueckAktion } from './ereignis'

export type Person =
  | { stand: 'bekannt'; name: string }
  /** Die Person ist festgehalten, hat aber keinen Namen hinterlegt. */
  | { stand: 'ohne_name' }
  /** Keine Angabe: aelter als die Erfassung oder ausserhalb der App abgelegt. */
  | { stand: 'unbekannt' }

export interface StueckPersonen {
  hochgeladen: Person
  aufbereitet: Person | { stand: 'noch_nicht' }
}

/** Eine Zeile der Liste „Was ist neu?“. */
export interface Neuigkeit {
  aktion: StueckAktion
  zeit: string
  /** `null`, wenn der Name nicht festgehalten werden konnte. */
  name: string | null
  typ: 'datei' | 'ordner'
  person: Person
}

/** „Anna hat Ben eingeladen“ bzw. „Ben ist dabei“ (dann sind `person` und `wen` dieselbe). */
export interface PersonenNeuigkeit {
  aktion: 'eingeladen' | 'beigetreten'
  zeit: string
  person: Person
  wen: Person
  rolle: EinladeRolle
}

export interface Neuigkeiten {
  /** `false`: Diese Installation zeichnet nichts auf (Desktop). */
  aufzeichnung: boolean
  eintraege: Array<Neuigkeit | PersonenNeuigkeit>
  /** Zeitpunkt fuer „Aeltere zeigen“; `null` = Ende. */
  weiter: string | null
}

const TEXTE = { ohne_name: 'Person ohne hinterlegten Namen', unbekannt: 'nicht bekannt', noch_nicht: 'noch nicht aufbereitet' } as const

/** Klartext fuer die Bruecke (die Oberflaeche uebersetzt selbst). */
export function personAlsText(person: Person | { stand: 'noch_nicht' }): string {
  return person.stand === 'bekannt' ? person.name : TEXTE[person.stand]
}
