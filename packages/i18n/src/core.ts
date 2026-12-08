/**
 * i18n Utility Library — ALLE Woerterbuecher auf einmal (Server, Tests, Embed).
 *
 * Einfache, JSON-basierte Internationalisierung für 5 Sprachen:
 * - Deutsch (de)
 * - Italienisch (it)
 * - Englisch (en) - Standard
 * - Französisch (fr)
 * - Spanisch (es)
 *
 * ACHTUNG (Welle L1, 07.12.2026): Diese Datei bindet alle fuenf Woerterbuecher
 * fest ein (332 KB). Code, der im Browser der Anwendung laeuft, holt sie NICHT
 * von hier: `useTranslation` liest aus `woerterbuch.ts`, das nur die aktive
 * Sprache nachlaedt. Wer nur die Sprache ermitteln will, nimmt `locale.ts`.
 * Der Waechter `tests/unit/i18n/nur-aktive-sprache.test.tsx` prueft das.
 */

import deTranslations from './translations/de.json'
import itTranslations from './translations/it.json'
import enTranslations from './translations/en.json'
import frTranslations from './translations/fr.json'
import esTranslations from './translations/es.json'
import { DEFAULT_LOCALE, normalizeLocale, type Locale } from './locale'
import { uebersetzeAus } from './uebersetzen'

export { DEFAULT_LOCALE, SUPPORTED_LOCALES, getLocale } from './locale'
export type { Locale } from './locale'

// Übersetzungsdaten
const translations: Record<Locale, typeof enTranslations> = {
  de: deTranslations,
  it: itTranslations,
  en: enTranslations,
  fr: frTranslations,
  es: esTranslations,
}

/**
 * Lädt Übersetzungen für eine bestimmte Sprache
 * Fallback auf Standard-Sprache wenn Sprache nicht unterstützt wird
 */
export function getTranslations(locale: string): typeof enTranslations {
  const normalizedLocale = normalizeLocale(locale)
  return translations[normalizedLocale] || translations[DEFAULT_LOCALE]
}

/**
 * Übersetzt einen Schlüssel mit optionalen Parametern
 *
 * @param locale - Die aktuelle Sprache
 * @param key - Der Übersetzungsschlüssel (z.B. 'home.hero.title')
 * @param params - Optionale Parameter für Platzhalter (z.B. {name: 'John'})
 * @returns Die übersetzte Zeichenkette
 */
export function t(
  locale: string,
  key: string,
  params?: Record<string, string | number>
): string {
  return uebersetzeAus(getTranslations(locale), deTranslations, key, params)
}
