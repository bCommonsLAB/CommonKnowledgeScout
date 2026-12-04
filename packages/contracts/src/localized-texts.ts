/**
 * Library-Texte je Oberflaechensprache (ADR 0013).
 *
 * Jede Textgruppe, die ein Owner fuer Besucher einstellt (Galerie-Texte,
 * Story-Texte, Mitreden-Band, Chat-Texte, Facetten-Bezeichnungen, Woerterbuch-
 * Werte, Bezeichnungen der Antwort-Regelsaetze), behaelt ihre bisherigen
 * Strings als GRUNDFASSUNG. Daneben liegt `localized`: je Sprache ein
 * Teilobjekt derselben Felder, z. B.
 *
 *   gallery: { headline: 'Discover…', localized: { fr: { headline: 'Découvrez…' } } }
 *
 * Regel der Ausspielung (bewusst, kein stiller Fallback, sondern der in
 * ADR 0013 festgelegte Vertrag): Hat die gewaehlte Sprache eine nicht-leere
 * Fassung eines Feldes, gilt sie; sonst die Grundfassung. Libraries ohne
 * `localized` laufen damit unveraendert.
 */

import { SUPPORTED_LOCALES, type Locale } from '@ks/i18n'

/** Fassungen einer Textgruppe: je Sprache die uebersetzten Felder. */
export type LocalizedTexts<K extends string> = Partial<Record<Locale, Partial<Record<K, string>>>>

/** Eine Textgruppe mit optionalen Fassungen. */
export interface WithLocalized<K extends string> {
  localized?: LocalizedTexts<K>
}

const LOCALE_SET: ReadonlySet<string> = new Set(SUPPORTED_LOCALES)

/** Ist der Wert eine der Oberflaechensprachen? */
export function isSupportedLocale(value: string): value is Locale {
  return LOCALE_SET.has(value)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

/**
 * Liefert die Gruppe in der Fassung der Sprache `locale`, OHNE `localized`.
 * Felder ohne Fassung behalten die Grundfassung. Idempotent: eine bereits
 * aufgeloeste Gruppe (ohne `localized`) kommt unveraendert zurueck.
 */
export function pickLocalized<T extends object>(group: T, locale: string): Omit<T, 'localized'>
export function pickLocalized<T extends object>(group: T | undefined, locale: string): Omit<T, 'localized'> | undefined
export function pickLocalized<T extends object>(group: T | undefined, locale: string): Omit<T, 'localized'> | undefined {
  if (!group) return undefined
  const { localized, ...base } = group as T & { localized?: unknown }
  if (localized === undefined) return base as Omit<T, 'localized'>
  if (!isRecord(localized)) {
    console.error('[pickLocalized] `localized` ist kein Objekt — Grundfassung', localized)
    return base as Omit<T, 'localized'>
  }
  const fassung = localized[locale]
  if (fassung === undefined) return base as Omit<T, 'localized'>
  if (!isRecord(fassung)) {
    console.error(`[pickLocalized] Fassung „${locale}" ist kein Objekt — Grundfassung`, fassung)
    return base as Omit<T, 'localized'>
  }
  const out: Record<string, unknown> = { ...base }
  for (const [key, value] of Object.entries(fassung)) {
    if (typeof value === 'string' && value.trim().length > 0) out[key] = value
  }
  return out as Omit<T, 'localized'>
}

/**
 * Prueft Fassungen fuer die Schreibwege (Formular, Bruecke, Server-Schema):
 * nur bekannte Sprachen, nur erlaubte Felder, nur Strings. Liefert die Gruende;
 * leer heisst gueltig.
 */
export function pruefeLocalized(value: unknown, allowedKeys: readonly string[], pfad: string): string[] {
  if (value === undefined) return []
  if (!isRecord(value)) return [`${pfad}: muss ein Objekt { <sprache>: { <feld>: text } } sein`]
  const gruende: string[] = []
  const erlaubt = new Set(allowedKeys)
  for (const [locale, fassung] of Object.entries(value)) {
    if (!isSupportedLocale(locale)) {
      gruende.push(`${pfad}.${locale}: unbekannte Sprache — erlaubt: ${SUPPORTED_LOCALES.join(', ')}`)
      continue
    }
    if (!isRecord(fassung)) {
      gruende.push(`${pfad}.${locale}: muss ein Objekt sein`)
      continue
    }
    for (const [key, text] of Object.entries(fassung)) {
      if (!erlaubt.has(key)) gruende.push(`${pfad}.${locale}.${key}: kein übersetzbares Feld — erlaubt: ${allowedKeys.join(', ')}`)
      else if (typeof text !== 'string') gruende.push(`${pfad}.${locale}.${key}: muss Text sein`)
    }
  }
  return gruende
}

/** Uebersetzbare Felder je Gruppe — eine Liste fuer Ausspielung, Schreibwege und Uebersetzer. */
export const LOCALIZED_FIELDS = {
  publicPublishing: ['publicName', 'description'],
  gallery: ['headline', 'subtitle', 'description', 'filterDescription', 'menuLabel', 'moreLinkLabel', 'itemLabel', 'itemLabelPlural'],
  story: ['headline', 'subtitle', 'intro', 'topicsTitle', 'topicsIntro'],
  mitreden: ['headline', 'text', 'buttonLabel'],
  chat: ['placeholder', 'maxCharsWarningMessage', 'footerText'],
  facet: ['label'],
  facetValue: ['label', 'bedeutung'],
  answerRuleSet: ['label', 'description'],
} as const

export type LocalizedGroupName = keyof typeof LOCALIZED_FIELDS

/** Feldname einer Gruppe, z. B. `LocalizedField<'gallery'>` = 'headline' | … */
export type LocalizedField<G extends LocalizedGroupName> = (typeof LOCALIZED_FIELDS)[G][number]
