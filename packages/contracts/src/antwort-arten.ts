/**
 * Art der Antwort (Owner 01.12.2026): Ein benannter Regelsatz der Library
 * (`config.chat.antwortregelnVarianten`) kann eine Bezeichnung für Besucher
 * tragen und optional einen Satz Erklärung. Nur Regelsätze MIT Bezeichnung
 * stehen in der Fragen-Sektion der Website zur Wahl — ein Name wird nie
 * geraten. Ohne Bezeichnung bleibt ein Regelsatz über `rules=<name>` nutzbar.
 *
 * Form eines Eintrags, rückwärtskompatibel: reiner Text (wie bisher) ODER
 * `{ text, label?, description?, localized? }`. Bezeichnung und Erklärung
 * haben je Oberflächensprache eine Fassung in `localized` (ADR 0014); die
 * Grundfassung entscheidet, ob ein Regelsatz zur Wahl steht. Pure Helper.
 */

import { pickLocalized, type LocalizedTexts } from './localized-texts'

/** Regelsatz mit Bezeichnung für die Auswahl „Art der Antwort". */
export interface AntwortregelnVariante {
  /** Regeltext (Markdown mit Platzhaltern). */
  text: string
  /** Bezeichnung für Besucher; fehlt sie, steht der Regelsatz nicht zur Wahl. */
  label?: string
  /** Ein Satz Erklärung (Tooltip der Auswahl). */
  description?: string
  /** Fassungen von Bezeichnung und Erklärung je Oberflächensprache (ADR 0014). */
  localized?: LocalizedTexts<'label' | 'description'>
}

/** Ein Eintrag in `antwortregelnVarianten`: reiner Text oder Objekt mit Bezeichnung. */
export type AntwortregelnEintrag = string | AntwortregelnVariante

export const ANTWORT_ART_LABEL_MAX = 60
export const ANTWORT_ART_BESCHREIBUNG_MAX = 240

/** Eine wählbare Art der Antwort, wie die Sektion sie braucht (ohne Regeltext). */
export interface AntwortArt {
  /** Name des Regelsatzes; geht als `rules=<name>` an die Frage-Route. */
  name: string
  label: string
  description?: string
}

/** Regeltext eines Eintrags, gleich in welcher Form er gespeichert ist. */
export function regelsatzText(eintrag: AntwortregelnEintrag): string {
  return typeof eintrag === 'string' ? eintrag : eintrag.text
}

/** Bezeichnung eines Eintrags; `undefined` bei reinem Text oder leerer Bezeichnung. */
export function regelsatzLabel(eintrag: AntwortregelnEintrag): string | undefined {
  if (typeof eintrag === 'string') return undefined
  const label = eintrag.label?.trim()
  return label ? label : undefined
}

/**
 * Die wählbaren Arten aus der Konfiguration: nur Regelsätze mit Bezeichnung,
 * in der Reihenfolge der Konfiguration. Ohne Regeltext — das ist die Sicht,
 * die an den Browser geht.
 */
export function antwortArtenAus(
  varianten: Record<string, AntwortregelnEintrag> | undefined | null,
  locale?: string,
): AntwortArt[] {
  const arten: AntwortArt[] = []
  for (const [name, eintrag] of Object.entries(varianten ?? {})) {
    // Ob der Regelsatz zur Wahl steht, entscheidet die Grundfassung.
    if (!regelsatzLabel(eintrag)) continue
    const sicht = typeof eintrag === 'string' || !locale ? eintrag : pickLocalized(eintrag, locale)
    const label = regelsatzLabel(sicht)
    if (!label) continue
    const description = typeof sicht === 'string' ? undefined : sicht.description?.trim()
    arten.push({ name, label, ...(description ? { description } : {}) })
  }
  return arten
}

/**
 * Prüft Bezeichnung und Erklärung eines Eintrags: Länge, und keine Erklärung
 * ohne Bezeichnung. Liefert die Gründe; leer heißt gültig. Dieselbe Regel für
 * Server-Schema, Settings-Formular und Brücke.
 */
export function pruefeRegelsatzBezeichnung(eintrag: AntwortregelnEintrag): string[] {
  if (typeof eintrag === 'string') return []
  const gruende: string[] = []
  const label = eintrag.label?.trim() ?? ''
  const beschreibung = eintrag.description?.trim() ?? ''
  if (label.length > ANTWORT_ART_LABEL_MAX) gruende.push(`Bezeichnung höchstens ${ANTWORT_ART_LABEL_MAX} Zeichen`)
  if (beschreibung.length > ANTWORT_ART_BESCHREIBUNG_MAX) gruende.push(`Erklärung höchstens ${ANTWORT_ART_BESCHREIBUNG_MAX} Zeichen`)
  if (beschreibung && !label) gruende.push('Erklärung ohne Bezeichnung — ohne Bezeichnung steht der Regelsatz nicht zur Wahl')
  return gruende
}
