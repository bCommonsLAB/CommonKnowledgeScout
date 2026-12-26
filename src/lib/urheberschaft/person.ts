/**
 * @fileoverview Form der Personen-Angaben fuer die Oberflaeche (ohne E-Mail).
 *
 * @module urheberschaft
 */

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

const TEXTE = { ohne_name: 'Person ohne hinterlegten Namen', unbekannt: 'nicht bekannt', noch_nicht: 'noch nicht aufbereitet' } as const

/** Klartext fuer die Bruecke (die Oberflaeche uebersetzt selbst). */
export function personAlsText(person: Person | { stand: 'noch_nicht' }): string {
  return person.stand === 'bekannt' ? person.name : TEXTE[person.stand]
}
