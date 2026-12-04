/**
 * Library-Texte in der Oberflaechensprache des Besuchers (ADR 0013).
 *
 * Die Routen, die Besuchern Library-Daten liefern (Explorer-Steckbrief,
 * Chat-Konfiguration, Facetten), waehlen hier die Fassung der Sprache aus
 * Cookie `locale` bzw. Accept-Language. Die Settings bekommen weiter die
 * Rohform mit `localized` (library-service), damit das Formular nichts
 * ueberschreibt.
 */

import { pickLocalized } from '@ks/contracts'
import type { LibraryChatConfig } from '@ks/contracts'
import { getLocale, type Locale } from '@ks/i18n'
import type { Library } from '@/types/library'

type PublicPublishing = NonNullable<Library['config']>['publicPublishing']
type FacetDefs = NonNullable<NonNullable<LibraryChatConfig['gallery']>['facets']>

interface RequestLike {
  headers: { get(name: string): string | null }
  cookies: { get(name: string): { value: string } | undefined }
}

/** Oberflaechensprache einer Anfrage: Cookie `locale`, sonst Accept-Language, sonst Standard. */
export function requestLocale(request: RequestLike): Locale {
  return getLocale(undefined, request.cookies.get('locale')?.value, request.headers.get('accept-language') || undefined)
}

/** Die Besucher-Texte von `publicPublishing` in der Fassung von `locale`. */
export function localizePublicTexts(pub: PublicPublishing | undefined, locale: string) {
  if (!pub) return undefined
  const top = pickLocalized({ publicName: pub.publicName, description: pub.description, localized: pub.localized }, locale)
  return {
    publicName: top.publicName,
    description: top.description,
    gallery: pickLocalized(pub.gallery, locale),
    story: pickLocalized(pub.story, locale),
    mitreden: pickLocalized(pub.mitreden, locale),
  }
}

/** Chat-Texte (Platzhalter, Hinweis, Fusszeile) in der Fassung von `locale`. */
export function localizeChatTexts(chat: LibraryChatConfig | undefined, locale: string) {
  const sicht = pickLocalized(
    { placeholder: chat?.placeholder, maxCharsWarningMessage: chat?.maxCharsWarningMessage, footerText: chat?.footerText, localized: chat?.localized },
    locale,
  )
  return sicht
}

/**
 * Facetten mit Bezeichnung und Woerterbuch in der Fassung von `locale`.
 * `metaKey` und `wert` bleiben unveraendert — Filter-URLs und Index gleich.
 */
export function localizeFacetDefs(facets: FacetDefs | undefined, locale: string): FacetDefs | undefined {
  if (!facets) return undefined
  return facets.map((facet) => {
    const sicht = pickLocalized(facet, locale)
    if (!sicht.werte) return sicht
    return { ...sicht, werte: sicht.werte.map((w) => ({ ...pickLocalized(w, locale), wert: w.wert })) }
  })
}

/** Anzeige-Bezeichnung je Wert einer Facette (nur Werte mit nicht-leerem Label). */
export function facetValueLabels(facet: FacetDefs[number] | undefined, locale: string): Map<string, string> {
  const labels = new Map<string, string>()
  for (const w of facet?.werte ?? []) {
    const label = pickLocalized(w, locale).label?.trim()
    if (label) labels.set(w.wert, label)
  }
  return labels
}
