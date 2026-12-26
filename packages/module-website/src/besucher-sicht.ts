/**
 * Was Fremde von einer Website-Seite bekommen (Owner 25.12.2026, „Tuerschild“).
 *
 * Fremd ist, wer keinen Lesezugang zur Library hat. Geschuetzt sind:
 * - in einem Wir-Raum (nicht oeffentlich) IMMER Fragen (`story`), Themen
 *   (`topics`) und Dokumentenliste (`banner`, auch das angehaengte Raster),
 * - ueberall jeder Abschnitt mit `sichtbar=teilnehmende`.
 *
 * An ihre Stelle tritt das Tuerschild: ein leerer Abschnitt
 * `<!-- section … sichtbar=teilnehmende -->`. Mehrere hintereinander ergeben
 * EINES. Aeltere eingebettete Fassungen kennen das Attribut nicht und zeigen dort
 * nichts, statt am Marker zu scheitern. Reine Funktion; angewandt wird sie auf dem
 * SERVER (`src/lib/website/besucher-seite.ts`), nicht erst im Browser.
 */

import { parseWebsiteSections, pruefeMarkerPaare, sektionsRohtexte } from './parse-website-sections'
import type { SectionBg, SectionLayout, WebsiteSection } from './types'

/** Zeigt der Sektionstyp den Bestand (Fragen, Themen, Dokumente)? Exhaustiv: ein neuer Typ bricht den Typcheck. */
export const ZEIGT_BESTAND: Readonly<Record<SectionLayout, boolean>> = {
  'image-left': false,
  'image-right': false,
  'full-image': false,
  'text-only': false,
  video: false,
  'contact-form': false,
  story: true,
  topics: true,
  banner: true,
}

export interface BesucherSichtOptionen {
  /** Nicht oeffentliche Library: Fragen, Themen und Dokumentenliste sind immer geschuetzt. */
  wirRaum: boolean
  /** Haengt unter der Seite das Raster der Dokumente (kein `banner_hidden`, keine Fusszeile)? */
  rasterUnterSeite: boolean
}

export interface GeschuetzterAbschnitt {
  /** Nummer des Abschnitts ab 1; `null` = Raster unter der Seite. */
  nummer: number | null
  layout: SectionLayout
}

export interface BesucherSicht {
  markdown: string
  geschuetzt: GeschuetzterAbschnitt[]
  /** Die Dokumentenliste der Seite ist geschuetzt — sie darf auch nicht unter die Seite rutschen. */
  bannerGeschuetzt: boolean
  /** Steht noch ein offenes Kontaktformular auf der Seite? */
  kontaktOffen: boolean
}

export function tuerschildMarker(bg: SectionBg = 'default'): string {
  return `<!-- section bg=${bg} sichtbar=teilnehmende -->\n<!-- /section -->`
}

/** Ein geschuetzter Abschnitt ohne Inhalt: hier steht das Tuerschild. */
export function istTuerschild(s: WebsiteSection): boolean {
  return s.nurTeilnehmende === true && s.layout === 'text-only' && !s.markdown && !s.imageUrl && !s.kicker
}

/** Wirft bei ungueltigen Markern — der Aufrufer auf dem Server liefert dann nichts vom Text aus. */
export function besucherSicht(markdown: string, optionen: BesucherSichtOptionen): BesucherSicht {
  const sektionen = parseWebsiteSections(markdown)
  if (optionen.wirRaum) pruefeMarkerPaare(markdown)
  const roh = sektionsRohtexte(markdown)
  const markiert = (s: WebsiteSection) => s.nurTeilnehmende === true || (optionen.wirRaum && ZEIGT_BESTAND[s.layout])
  // Themen stellen ihre Fragen in der Story-Sektion: Ohne sie haben sie kein Ziel.
  const storyZu = sektionen.some((s) => s.layout === 'story' && markiert(s))
  const zu = sektionen.map((s) => markiert(s) || (storyZu && s.layout === 'topics'))
  const hatBanner = sektionen.some((s) => s.layout === 'banner')
  const rasterZu = optionen.wirRaum && optionen.rasterUnterSeite && !hatBanner

  const geschuetzt: GeschuetzterAbschnitt[] = sektionen.flatMap((s, i) => (zu[i] ? [{ nummer: i + 1, layout: s.layout }] : []))
  if (rasterZu) geschuetzt.push({ nummer: null, layout: 'banner' })
  const bannerGeschuetzt = rasterZu || sektionen.some((s, i) => zu[i] && s.layout === 'banner')
  const kontaktOffen = sektionen.some((s, i) => !zu[i] && s.layout === 'contact-form')
  if (geschuetzt.length === 0) return { markdown, geschuetzt, bannerGeschuetzt, kontaktOffen }

  // Neu zusammensetzen statt herausschneiden: Text ausserhalb der Marker zeigt die Seite nie,
  // er darf dann auch nicht mitgehen.
  const teile: string[] = []
  sektionen.forEach((s, i) => {
    if (!zu[i]) teile.push(roh.length > 0 ? roh[i] : `<!-- section -->\n${markdown}\n<!-- /section -->`)
    else if (i === 0 || !zu[i - 1]) teile.push(tuerschildMarker(s.bg))
  })
  if (rasterZu && zu[zu.length - 1] !== true) teile.push(tuerschildMarker())
  return { markdown: teile.join('\n\n'), geschuetzt, bannerGeschuetzt, kontaktOffen }
}
