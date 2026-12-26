/**
 * Was Fremde von einer Website-Seite sehen — fuer `seite_pruefen` und den Knopf
 * „Seite pruefen“ (Welle BR8, Tuerschild 25.12.2026).
 *
 * Reine Funktion mit DERSELBEN Regel wie die Auslieferung (`besucherSicht`).
 * Die Liste gilt auch VOR dem Einschalten: Wer die Seite baut, soll wissen, was
 * Fremde sehen werden.
 */

import { besucherSicht, parseWebsiteSections, type WebsiteSection } from '@ks/module-website'
import { rasterUnterSeite } from './besucher-seite'

/** Kachel-/Link-Vokabular, das ohne Teilnahme keine Adresse hat. */
const BESTAND_WEG_RE = /\?(?:view=gallery|mode=story|doc=)/

export interface FremdeSehen {
  /** Abschnitte, die auch Fremde sehen (Klartext). */
  offen: string[]
  /** Stellen mit Tuerschild und Wege, die entfallen (Klartext). */
  ausgeblendet: string[]
}

const ART: Partial<Record<WebsiteSection['layout'], string>> = { story: 'Fragen', topics: 'Themen', banner: 'Dokumentenliste' }

/** „Abschnitt 2 „Willkommen““ — die erste Ueberschrift hilft beim Wiederfinden. */
function name(s: WebsiteSection, i: number): string {
  const titel = /^#{1,6}\s+(.+)$/m.exec(s.markdown)?.[1]?.trim()
  const art = ART[s.layout]
  return `Abschnitt ${i + 1}${titel ? ` „${titel}“` : ''}${art ? ` (${art})` : ''}`
}

/** `null`: Die Marker sind nicht lesbar — die Pruefung der Seite nennt den Fehler. */
export function fremdeSehen(docMetaJson: Record<string, unknown>, wirRaum: boolean): FremdeSehen | null {
  const markdown = typeof docMetaJson.markdown === 'string' ? docMetaJson.markdown : ''
  let sektionen: WebsiteSection[]
  let sicht: ReturnType<typeof besucherSicht>
  try {
    sektionen = parseWebsiteSections(markdown)
    sicht = besucherSicht(markdown, { wirRaum, rasterUnterSeite: rasterUnterSeite(docMetaJson) })
  } catch (error) {
    console.warn('[link-sicht-befunde] Marker nicht lesbar:', error instanceof Error ? error.message : String(error))
    return null
  }
  const zu = new Set(sicht.geschuetzt.map((g) => g.nummer))
  const offen = sektionen.flatMap((s, i) => (zu.has(i + 1) ? [] : [name(s, i)]))
  const ausgeblendet = sektionen.flatMap((s, i) => (zu.has(i + 1) ? [`${name(s, i)}: für Fremde steht dort das Türschild „Zugang anfragen“`] : []))
  if (zu.has(null)) ausgeblendet.push('Dokumentenliste unter der Seite: für Fremde steht dort das Türschild „Zugang anfragen“')
  const wege = [sicht.markdown, docMetaJson.cta_url, docMetaJson.cta2_url].filter((w): w is string => typeof w === 'string')
  if (wirRaum && wege.some((w) => BESTAND_WEG_RE.test(w))) {
    ausgeblendet.push('Links oder Kacheln in Galerie, Dokument oder Story-Modus: für Fremde entfallen sie')
  }
  return { offen, ausgeblendet }
}
