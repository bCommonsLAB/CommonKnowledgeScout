/**
 * Was eine Website-Seite in der Link-Sicht eines Wir-Raums ausblendet (Welle
 * BR8) — fuer `seite_pruefen` und den Knopf „Seite pruefen“.
 *
 * Reine Funktion ueber den Markdown-Body und die Kopf-Felder der Seite.
 * Dieselbe Regel wie der Renderer (`linkSichtSektion`, `nurSeitenNavigation`):
 * Fragen und Inhaltsverzeichnis werden zum Hinweis, das Banner entfaellt, Wege
 * in Galerie, Dokument oder Story-Modus verschwinden.
 */

import { linkSichtSektion, parseWebsiteSections } from '@ks/module-website'

/** Kachel-/Link-Vokabular, das in der Link-Sicht keine Adresse hat. */
const BESTAND_WEG_RE = /\?(?:view=gallery|mode=story|doc=)/

export function linkSichtAusblendungen(args: {
  markdown: string | undefined
  ctaUrls?: ReadonlyArray<unknown>
  bannerHidden?: boolean
}): string[] {
  const befunde: string[] = []
  const sektionen = args.markdown ? parseWebsiteSections(args.markdown) : []
  let bannerSektion = false
  for (const [i, s] of sektionen.entries()) {
    const wahl = linkSichtSektion(s.layout)
    if (s.layout === 'banner') bannerSektion = true
    if (wahl === 'hinweis') {
      befunde.push(`Sektion ${i + 1} (layout=${s.layout}): ohne Teilnahme statt Fragen und Inhaltsverzeichnis nur der Hinweis „Fragen stellen können die Teilnehmenden dieses Raums“`)
    } else if (wahl === 'ausblenden') {
      befunde.push(`Sektion ${i + 1} (layout=${s.layout}): ohne Teilnahme ausgeblendet`)
    }
  }
  // Ohne banner-Sektion haengt das Raster unter der Seite, solange banner_hidden nicht true ist.
  if (!bannerSektion && args.bannerHidden !== true) {
    befunde.push('Banner „Mehr aus dieser Bibliothek“ unter der Seite: ohne Teilnahme ausgeblendet')
  }
  const wege = [args.markdown ?? '', ...(args.ctaUrls ?? []).filter((u): u is string => typeof u === 'string')]
  if (wege.some((w) => BESTAND_WEG_RE.test(w))) {
    befunde.push('Links oder Kacheln in Galerie, Dokument oder Story-Modus: ohne Teilnahme entfallen sie')
  }
  return befunde
}
