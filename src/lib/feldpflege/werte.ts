/**
 * Feldpflege: welche Werte ein Feld annehmen darf. Reine Funktionen.
 *
 * Die Auswahlliste kommt aus dem Wörterbuch der Facette (`werte`) und aus dem,
 * was in der Galerie schon vorkommt. Neue Werte sind nur bei
 * `auswahl-und-neu` erlaubt; unterscheidet sich ein neuer Wert von einem
 * vorhandenen nur in Groß- und Kleinschreibung, gilt die vorhandene
 * Schreibweise. So entstehen keine zwei Filterwerte für dasselbe.
 */

import type { FacetDef } from '@/lib/chat/dynamic-facets'
import { FeldpflegeFehler } from './fehler'

export const MAX_WERT_LAENGE = 120

export interface PflegeOption {
  wert: string
  label: string
}

export type PflegbaresFeld = FacetDef & { pflege: NonNullable<FacetDef['pflege']> }

export const nameVon = (def: FacetDef): string => def.label || def.metaKey

const gleich = (text: string): string => text.normalize('NFC').toLocaleLowerCase('de')

/** Auswahlliste eines Feldes: zuerst das Wörterbuch in seiner Reihenfolge, dann Vorhandenes nach Alphabet. */
export function baueOptionen(def: PflegbaresFeld, vorhanden: readonly string[]): PflegeOption[] {
  const optionen: PflegeOption[] = (def.werte ?? []).map((w) => ({ wert: w.wert, label: w.label }))
  // Feste Liste: Mit Wörterbuch zählt nur das Wörterbuch.
  if (def.pflege === 'auswahl' && optionen.length > 0) return optionen
  const bekannt = new Set(optionen.map((o) => gleich(o.wert)))
  const weitere = vorhanden.map((w) => w.trim()).filter((w) => w !== '').sort((a, b) => a.localeCompare(b, 'de'))
  for (const wert of weitere) {
    if (bekannt.has(gleich(wert))) continue
    bekannt.add(gleich(wert))
    optionen.push({ wert, label: wert })
  }
  return optionen
}

/** Prüft einen neuen Wert und liefert ihn in der gültigen Schreibweise; leer heißt „noch offen“. */
export function pruefeWert(def: PflegbaresFeld, roh: string, optionen: readonly PflegeOption[]): string {
  const name = nameVon(def)
  // Steuerzeichen und Umbrüche gehören in kein Auswahlfeld und brächen die Zeile im Dateikopf.
  if (/[\p{Cc}\u2028\u2029]/u.test(roh)) throw new FeldpflegeFehler(`„${name}“: Der Wert muss in einer Zeile stehen.`, 'ungueltig')
  const wert = roh.normalize('NFC').trim().replace(/ {2,}/g, ' ')
  if (wert === '') return ''
  const exakt = optionen.find((o) => o.wert === wert)
  if (exakt) return exakt.wert
  if (def.pflege === 'auswahl') {
    throw new FeldpflegeFehler(`„${name}“: „${wert.slice(0, MAX_WERT_LAENGE)}“ steht nicht in der Auswahl.`, 'ungueltig')
  }
  const bekannt = optionen.find((o) => gleich(o.wert) === gleich(wert) || gleich(o.label) === gleich(wert))
  if (bekannt) return bekannt.wert
  if (wert.length > MAX_WERT_LAENGE) throw new FeldpflegeFehler(`„${name}“: höchstens ${MAX_WERT_LAENGE} Zeichen.`, 'ungueltig')
  return wert
}

/**
 * Wert eines Feldes als Text: `undefined`, wenn das Feld fehlt; `null`, wenn dort
 * etwas steht, das sich nicht über eine Auswahl ändern lässt (Liste, Objekt).
 */
export function alsText(meta: Record<string, unknown>, key: string): string | null | undefined {
  const wert = meta[key]
  if (wert === undefined || wert === null) return key in meta ? '' : undefined
  if (typeof wert === 'string') return /[\r\n]/.test(wert) || /^\s*[[{]/.test(wert) ? null : wert
  if (typeof wert === 'number' || typeof wert === 'boolean') return String(wert)
  return null
}
