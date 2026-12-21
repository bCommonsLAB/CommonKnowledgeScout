/**
 * Navigation der Link-Sicht eines Wir-Raums (Welle BR8).
 *
 * Wer die Website ueber den Link sieht, ohne Teilnehmende/r zu sein, bekommt
 * nur die Seiten: Wege in Galerie, Dokument oder Story-Modus haben keine
 * Adresse (`null` — der Baustein laesst das Element weg, Vertrag in
 * `navigation.ts`). Der Server sperrt diese Wege ohnehin; hier verschwinden sie,
 * statt auf einen Fehler zu fuehren.
 */

import type { WebsiteNavigation, WebsiteWeg, WebsiteZiel } from './navigation'

export function nurSeitenNavigation(basis: WebsiteNavigation): WebsiteNavigation {
  return {
    weg(ziel: WebsiteZiel): WebsiteWeg | null {
      switch (ziel.art) {
        case 'seite':
          return basis.weg(ziel)
        case 'galerie':
        case 'dokument':
        case 'story':
          return null
        default: {
          const unbekannt: never = ziel
          throw new Error(`Unbekanntes Ziel: ${JSON.stringify(unbekannt)}`)
        }
      }
    },
    fremd: basis.fremd ? (href) => basis.fremd?.(href) ?? null : undefined,
  }
}
