/**
 * @fileoverview Website-Seiten uebersetzen, ohne dass das Sprachmodell die Sektions-Marker sieht.
 *
 * @description
 * Befund 02.12.2026: Ging das ganze Markdown einer Website-Seite samt
 * `<!-- section … -->`-Markern als EIN Text an das Sprachmodell, legte es
 * gelegentlich zwei Sektionen zusammen („Sektions-Anzahl veraendert: 4 -> 3",
 * Marker-Guard). Jetzt wird der Body an den Markern zerlegt; jeder Abschnitt
 * ist ein eigenes Pflichtfeld (`translateTextMap`), die Marker bleiben
 * das Original — bis auf die Text-Attribute `kicker="…"` und `placeholder="…"`,
 * deren Werte als eigene Felder mitgehen und an ihren Platz zurueckkommen.
 * Der Marker-Guard prueft danach weiter (Bild-/Video-Adressen stehen im
 * Abschnittstext).
 *
 * @module website
 */

import type { TargetLanguage } from '@/lib/chat/constants'
import { translateGenericData } from '@/lib/chat/common/document-translation'
import { translateTextMap } from '@/lib/chat/common/translate-text-map'

const MARKER_RE = /(<!--\s*\/?section\b[\s\S]*?-->)/g
const MARKER_TEST = /^<!--\s*\/?section\b[\s\S]*?-->$/
/** Text-Attribute eines Markers, die Besucher lesen (parse-section-attrs.ts). */
const TEXT_ATTR_RE = /\b(kicker|placeholder)(\s*=\s*")([^"]*)(")/g

export interface ZerlegteSeite {
  /** Abwechselnd Text und Marker, in Dokument-Reihenfolge. */
  teile: string[]
  /** Index in `teile` → Name des Abschnitts (`abschnitt_<n>`), nur Text mit Inhalt. */
  abschnitte: Map<number, string>
  /** Text-Attribute der Marker: Name (`marker_<n>`) → Originalwert, je Marker-Index in Reihenfolge. */
  attribute: Map<number, string[]>
}

/** Zerlegt einen Website-Body an den Sektions-Markern. */
export function zerlegeWebsiteMarkdown(markdown: string): ZerlegteSeite {
  const teile = markdown.split(MARKER_RE)
  const abschnitte = new Map<number, string>()
  const attribute = new Map<number, string[]>()
  let attrZahl = 0
  teile.forEach((teil, i) => {
    if (MARKER_TEST.test(teil)) {
      const namen = [...teil.matchAll(TEXT_ATTR_RE)].filter((m) => m[3].trim().length > 0).map(() => `marker_${++attrZahl}`)
      if (namen.length > 0) attribute.set(i, namen)
    } else if (teil.trim().length > 0) {
      abschnitte.set(i, `abschnitt_${abschnitte.size + 1}`)
    }
  })
  return { teile, abschnitte, attribute }
}

/** Die zu uebersetzenden Texte einer zerlegten Seite (Abschnitte und Marker-Attribute). */
export function texteDerSeite(seite: ZerlegteSeite): Record<string, string> {
  const texte: Record<string, string> = {}
  for (const [i, name] of seite.abschnitte) texte[name] = seite.teile[i].trim()
  for (const [i, namen] of seite.attribute) {
    const werte = [...seite.teile[i].matchAll(TEXT_ATTR_RE)].map((m) => m[3]).filter((w) => w.trim().length > 0)
    namen.forEach((name, k) => { texte[name] = werte[k] })
  }
  return texte
}

function textFuer(uebersetzt: Record<string, string>, name: string): string {
  const text = uebersetzt[name]
  if (typeof text !== 'string') throw new Error(`Uebersetzung fuer ${name} fehlt`)
  return text
}

/** Setzt die Seite mit den uebersetzten Abschnitten wieder zusammen; Leerraum um jeden Abschnitt bleibt. */
export function setzeWebsiteMarkdownZusammen(seite: ZerlegteSeite, uebersetzt: Record<string, string>): string {
  return seite.teile.map((teil, i) => {
    const namen = seite.attribute.get(i)
    if (namen) {
      let k = 0
      // Anfuehrungszeichen im uebersetzten Wert wuerden den Marker brechen — typografische statt gerader.
      return teil.replace(TEXT_ATTR_RE, (ganz, attr: string, auf: string, wert: string, zu: string) =>
        wert.trim().length === 0 ? ganz : `${attr}${auf}${textFuer(uebersetzt, namen[k++]).trim().replace(/"/g, '”')}${zu}`)
    }
    const name = seite.abschnitte.get(i)
    if (!name) return teil
    const text = textFuer(uebersetzt, name)
    const vorne = teil.match(/^\s*/)?.[0] ?? ''
    const hinten = teil.match(/\s*$/)?.[0] ?? ''
    return `${vorne}${text.trim()}${hinten}`
  }).join('')
}

/**
 * Wie `translateGenericData` fuer `website`, aber der Body geht abschnittsweise
 * an das Modell. Uebrige Felder (Titel, Zusammenfassung, …) wie bisher.
 */
export async function translateWebsiteData<T extends Record<string, unknown>>(
  data: T,
  targetLanguage: TargetLanguage,
  sourceLanguage: string | undefined,
  apiKey?: string,
  correlationHeaders?: Record<string, string>,
): Promise<T> {
  const markdown = data.markdown
  if (typeof markdown !== 'string' || markdown.trim().length === 0) {
    return translateGenericData(data, 'website', targetLanguage, sourceLanguage, apiKey, correlationHeaders)
  }
  // Ohne Body: translateGenericData ueberspringt leere Texte.
  const rest = await translateGenericData({ ...data, markdown: '' }, 'website', targetLanguage, sourceLanguage, apiKey, correlationHeaders)
  const seite = zerlegeWebsiteMarkdown(markdown)
  const uebersetzt = await translateTextMap({
    texte: texteDerSeite(seite),
    targetLanguage,
    sourceLanguage,
    hinweis: 'Markdown; Bild- und Video-Adressen, Links, HTML und Überschriften-Ebenen bleiben unverändert.',
    apiKey,
    correlationHeaders,
  })
  return { ...rest, markdown: setzeWebsiteMarkdownZusammen(seite, uebersetzt) }
}
