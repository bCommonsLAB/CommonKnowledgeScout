/**
 * Welche Sektion zeigt die Link-Sicht eines Wir-Raums (Welle BR8)?
 *
 * Wer die Website ueber den Link sieht, ohne teilzunehmen, liest, was die
 * Gruppe auf die Seiten stellt — aber nichts, was den Bestand verraet:
 * - `zeigen`: Text, Bild, Video und Kontakt (Inhalt der Seite selbst).
 * - `hinweis`: Fragen (`story`) und Inhaltsverzeichnis (`topics`) — statt
 *   Eingabe, Beispielfragen, Teppich und Facettenwerten ein Hinweis mit Anmelden.
 * - `ausblenden`: Banner (Raster mit Dokumenten der Galerie).
 * Unbekannte Layouts werden nicht gerendert und laut gemeldet (kein stilles
 * Durchreichen eines spaeter dazukommenden Typs).
 */

import type { SectionLayout } from './types'

export type LinkSichtSektion = 'zeigen' | 'hinweis' | 'ausblenden'

/** Je Sektionstyp die Wahl der Link-Sicht — exhaustiv, ein neuer Typ bricht den Typcheck. */
export const LINK_SICHT_SEKTIONEN: Readonly<Record<SectionLayout, LinkSichtSektion>> = {
  'image-left': 'zeigen',
  'image-right': 'zeigen',
  'full-image': 'zeigen',
  'text-only': 'zeigen',
  video: 'zeigen',
  'contact-form': 'zeigen',
  story: 'hinweis',
  topics: 'hinweis',
  banner: 'ausblenden',
}

export function linkSichtSektion(layout: string): LinkSichtSektion {
  const wahl = (LINK_SICHT_SEKTIONEN as Readonly<Record<string, LinkSichtSektion>>)[layout]
  if (wahl === undefined) {
    console.error(`[link-sicht] Unbekannter Sektionstyp „${layout}" — fuer Besucher ueber den Link nicht gerendert`)
    return 'ausblenden'
  }
  return wahl
}
