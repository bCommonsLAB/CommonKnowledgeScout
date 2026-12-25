/**
 * Art der Antwort in der Fragen-Sektion (Owner 01.12.2026): reine Logik der
 * Auswahl, ohne React.
 *
 * - Zur Wahl stehen immer die „Standpunkte" (`null`, ohne Regelsatz — die
 *   Standard-Antwort, an erster Stelle; Owner 01.12.2026, vorher „Zusammenfassung mit
 *   Belegen" am Ende) und danach die Regelsaetze MIT Bezeichnung (`AntwortArt[]`,
 *   vom Gastgeber).
 * - Vorausgewaehlt ist mit Auswahl IMMER „Standpunkte" (Owner 01.12.2026)
 *   — auch wenn die Sektion `rules=<name>` nennt.
 * - Hat die Library keinen Regelsatz mit Bezeichnung, gibt es keine Auswahl:
 *   es gilt allein `rules=<name>` der Sektion.
 * - Ein Regelsatz ohne Bezeichnung steht nie zur Wahl (kein geratener Name).
 */

import type { AntwortArt } from '@ks/contracts'

/** Eine Art in der Auswahl: `name` `null` sind die „Standpunkte" (Bezeichnung aus der Uebersetzung). */
export interface AntwortArtOption {
  name: string | null
  /** Bezeichnung der Library; fehlt bei den Standpunkten. */
  label?: string
  description?: string
}

/** Vorgabe der Sektion: der Regelsatz aus `rules=<name>`, sonst die „Standpunkte" (`null`). */
export function antwortArtVorgabe(rules: string | undefined): string | null {
  const name = rules?.trim()
  return name ? name : null
}

/** Die Auswahl: zuerst immer die „Standpunkte" (`null`), danach die Regelsaetze mit Bezeichnung. Leer ohne waehlbaren Regelsatz. */
export function antwortArtOptionen(arten: readonly AntwortArt[] | undefined): AntwortArtOption[] {
  if (!arten || arten.length === 0) return []
  return [{ name: null }, ...arten.map((a) => ({ name: a.name, label: a.label, description: a.description }))]
}

/**
 * Welche Art gilt. MIT Auswahl (Owner 01.12.2026): die Wahl des Besuchers,
 * sonst immer die „Standpunkte" (`null`) — `rules=` der Sektion wirkt dann
 * nicht mehr. OHNE Auswahl (kein Regelsatz mit Bezeichnung) zaehlt allein die
 * Vorgabe der Sektion. `wahl` `undefined` heisst „nichts gewaehlt", `null`
 * heisst „Standpunkte gewaehlt".
 */
export function wirksameAntwortArt(vorgabe: string | null, wahl: string | null | undefined, optionen: readonly AntwortArtOption[]): string | null {
  if (optionen.length === 0) return vorgabe
  return wahl === undefined ? null : wahl
}
