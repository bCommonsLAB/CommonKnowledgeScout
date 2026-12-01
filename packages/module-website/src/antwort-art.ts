/**
 * Art der Antwort in der Fragen-Sektion (Owner 01.12.2026): reine Logik der
 * Auswahl, ohne React.
 *
 * - Zur Wahl stehen die Regelsaetze MIT Bezeichnung (`AntwortArt[]`, vom
 *   Gastgeber) und immer die „Uebersicht mit Belegen" (`null`, ohne Regelsatz).
 * - Vorbelegt ist, was die Sektion mit `rules=<name>` festlegt; ohne `rules`
 *   die Uebersicht.
 * - Hat die Library keinen Regelsatz mit Bezeichnung, gibt es keine Auswahl:
 *   es gilt allein die Vorgabe der Sektion.
 * - Ein Regelsatz ohne Bezeichnung steht nie zur Wahl (kein geratener Name),
 *   bleibt als Vorgabe der Sektion aber wirksam — dann ist in der Auswahl
 *   nichts markiert und die Zeile nennt keine Art.
 */

import type { AntwortArt } from '@ks/contracts'

/** Eine Art in der Auswahl: `name` `null` ist die Uebersicht (Bezeichnung aus der Uebersetzung). */
export interface AntwortArtOption {
  name: string | null
  /** Bezeichnung der Library; fehlt bei der Uebersicht. */
  label?: string
  description?: string
}

/** Vorgabe der Sektion: der Regelsatz aus `rules=<name>`, sonst die Uebersicht (`null`). */
export function antwortArtVorgabe(rules: string | undefined): string | null {
  const name = rules?.trim()
  return name ? name : null
}

/** Die Auswahl: Regelsaetze mit Bezeichnung, danach immer die Uebersicht. Leer ohne waehlbaren Regelsatz. */
export function antwortArtOptionen(arten: readonly AntwortArt[] | undefined): AntwortArtOption[] {
  if (!arten || arten.length === 0) return []
  return [...arten.map((a) => ({ name: a.name, label: a.label, description: a.description })), { name: null }]
}

/**
 * Welche Art gilt: die Wahl des Besuchers, sonst die Vorgabe. `wahl`
 * `undefined` heisst „nichts gewaehlt", `null` heisst „Uebersicht gewaehlt".
 * Ohne Auswahl (kein Regelsatz mit Bezeichnung) zaehlt nur die Vorgabe.
 */
export function wirksameAntwortArt(vorgabe: string | null, wahl: string | null | undefined, optionen: readonly AntwortArtOption[]): string | null {
  if (optionen.length === 0 || wahl === undefined) return vorgabe
  return wahl
}

/** Die Option zur geltenden Art; `undefined`, wenn sie nicht zur Wahl steht (Vorgabe ohne Bezeichnung). */
export function antwortArtOption(optionen: readonly AntwortArtOption[], aktuell: string | null): AntwortArtOption | undefined {
  return optionen.find((o) => o.name === aktuell)
}

/** Direktweg am Ende der Antwort: mit einem Klick die andere Art, oder der Dialog. */
export type AndereAntwortArt = { weg: 'direkt'; option: AntwortArtOption } | { weg: 'dialog' }

/**
 * Bei genau zwei Arten (ein Regelsatz und die Uebersicht) die jeweils andere;
 * bei mehr als zwei — oder wenn die geltende Art nicht zur Wahl steht — der
 * Dialog. `null` ohne Auswahl: kein Knopf.
 */
export function andereAntwortArt(optionen: readonly AntwortArtOption[], aktuell: string | null): AndereAntwortArt | null {
  if (optionen.length === 0) return null
  if (optionen.length !== 2 || !antwortArtOption(optionen, aktuell)) return { weg: 'dialog' }
  const andere = optionen.find((o) => o.name !== aktuell)
  return andere ? { weg: 'direkt', option: andere } : { weg: 'dialog' }
}
