/**
 * Sprachen der Oberflaeche und ihre Ermittlung — OHNE die Woerterbuecher.
 *
 * Diese Datei ist bewusst von `core.ts` getrennt (Welle L1, 07.12.2026): Wer im
 * Browser nur wissen will, WELCHE Sprache gilt, darf dafuer nicht alle fuenf
 * Woerterbuecher mitladen. `core.ts` haelt die Woerterbuecher fuer den Server,
 * `woerterbuch.ts` laedt im Browser nur die aktive Sprache.
 */

// Unterstützte Sprachen
export const SUPPORTED_LOCALES = ['en', 'de', 'it', 'fr', 'es'] as const
export type Locale = typeof SUPPORTED_LOCALES[number]

// Standard-Sprache ist Englisch
export const DEFAULT_LOCALE: Locale = 'en'

/**
 * Normalisiert einen Locale-String zu einem unterstützten Locale
 */
export function normalizeLocale(locale: string): Locale {
  const lower = locale.toLowerCase()
  // Unterstütze sowohl 'de-DE' als auch 'de'
  const lang = lower.split('-')[0]
  if (SUPPORTED_LOCALES.includes(lang as Locale)) {
    return lang as Locale
  }
  return DEFAULT_LOCALE
}

/**
 * Ermittelt die aktuelle Sprache aus verschiedenen Quellen
 * Priorität: URL-Parameter > Cookie > Browser-Sprache > Standard
 *
 * Standard-Verhalten: Browser-Sprache wird respektiert (wie bei den meisten Webseiten üblich),
 * aber nur wenn sie unterstützt wird. Wenn nicht, wird DEFAULT_LOCALE verwendet.
 *
 * @param searchParams - URL-Suchparameter (z.B. ?lang=de)
 * @param cookieValue - Cookie-Wert für Sprache (wird gesetzt, wenn Benutzer explizit Sprache wählt)
 * @param acceptLanguage - Accept-Language Header vom Browser (z.B. 'de-DE,de;q=0.9,en;q=0.8')
 * @returns Die ermittelte Sprache
 */
export function getLocale(
  searchParams?: URLSearchParams | string,
  cookieValue?: string,
  acceptLanguage?: string
): Locale {
  // 1. URL-Parameter hat höchste Priorität
  if (searchParams) {
    const params = typeof searchParams === 'string'
      ? new URLSearchParams(searchParams)
      : searchParams
    const langParam = params.get('lang')
    if (langParam) {
      const normalized = normalizeLocale(langParam)
      if (SUPPORTED_LOCALES.includes(normalized)) {
        return normalized
      }
    }
  }

  // 2. Cookie-Wert (wird gesetzt, wenn Benutzer explizit Sprache wählt)
  if (cookieValue) {
    const normalized = normalizeLocale(cookieValue)
    if (SUPPORTED_LOCALES.includes(normalized)) {
      return normalized
    }
  }

  // 3. Browser-Sprache respektieren (nur wenn unterstützt)
  if (acceptLanguage) {
    const languages = acceptLanguage
      .split(',')
      .map(lang => lang.split(';')[0].trim())

    for (const lang of languages) {
      const normalized = normalizeLocale(lang)
      if (SUPPORTED_LOCALES.includes(normalized)) {
        return normalized
      }
    }
  }

  // 4. Standard (DEFAULT_LOCALE, wenn Browser-Sprache nicht unterstützt wird)
  return DEFAULT_LOCALE
}

/**
 * Die Sprache, die im Browser gilt: Adresszeile > Cookie > Browser-Sprache.
 * Nur im Browser aufrufen (liest `window`, `document`, `navigator`).
 */
export function browserLocale(): Locale {
  const cookieValue = document.cookie
    .split('; ')
    .find(row => row.startsWith('locale='))
    ?.split('=')[1]
  return getLocale(window.location.search, cookieValue, navigator.language)
}
