/**
 * Website-Seite, wie sie eine Person OHNE Lesezugang bekommt (Owner 25.12.2026).
 *
 * Der Server entfernt geschuetzte Abschnitte (`besucherSicht` aus dem
 * Website-Paket), bevor `docMetaJson` das Haus verlaesst. Der Text steht dort
 * mehrfach (Uebersetzungen, Hand-Korrekturen, Medienlisten, `chapters`); sobald
 * etwas geschuetzt ist, gehen darum nur noch die Felder mit, die der Renderer
 * der Seite liest (`website-detail-daten.ts`) — eine Erlaubnisliste, damit ein
 * neues Feld nicht unbemerkt mitlaeuft.
 *
 * Reine Funktion; ob die Person Lesezugang hat, entscheidet die Route.
 */

import { besucherSicht, erwaehntSchutz, parseWebsiteSections, tuerschildMarker, type BesucherSicht } from '@ks/module-website'
import { istWebsiteSeite } from './link-sicht'

type Felder = Record<string, unknown>

/** Kopf, Menue und Kennung der Seite. */
const KOPF_FELDER = [
  'title', 'shortTitle', 'slug', 'language', 'detailViewType', 'publication',
  'menu_order', 'menu_area', 'site_role', 'heading_case', 'coverImageUrl',
  'hero_title', 'hero_title2', 'hero_kicker', 'hero_subtitle', 'hero_layout', 'hero_tone',
  'hero_image', 'hero_image_alt', 'hero_image_position',
  'video_url', 'cta_label', 'cta_url', 'cta2_label', 'cta2_url',
] as const
const BANNER_FELDER = ['banner_tag', 'banner_title', 'banner_limit', 'banner_sort', 'banner_hidden'] as const

const istWahr = (wert: unknown): boolean => wert === true || wert === 'true'
const alsText = (wert: unknown): string => (typeof wert === 'string' ? wert : '')
const alsFelder = (wert: unknown): Felder => (wert && typeof wert === 'object' && !Array.isArray(wert) ? wert as Felder : {})

/** Haengt der Renderer unter diese Seite das Raster der Dokumente? */
export function rasterUnterSeite(docMetaJson: Felder): boolean {
  return !istWahr(docMetaJson.banner_hidden) && docMetaJson.site_role !== 'footer-content'
}

function sicht(markdown: string, wirRaum: boolean, raster: boolean, wo: string): BesucherSicht {
  try {
    return besucherSicht(markdown, { wirRaum, rasterUnterSeite: raster })
  } catch (error) {
    // Unklar, was geschuetzt ist: lieber nichts vom Text zeigen als zu viel — laut gemeldet.
    console.error(`[besucher-seite] ${wo}: Marker nicht lesbar, Text zurueckgehalten:`, error instanceof Error ? error.message : String(error))
    return { markdown: tuerschildMarker(), geschuetzt: [{ nummer: null, layout: 'text-only' }], bannerGeschuetzt: true, kontaktOffen: false }
  }
}

/** Gleiche Abschnitte in gleicher Folge? Eine Uebersetzung ohne das Attribut darf nichts oeffnen. */
function gleicheFolge(original: string, uebersetzt: string): boolean {
  const folge = (md: string) => parseWebsiteSections(md).map((s) => `${s.layout}|${s.nurTeilnehmende === true}`).join(',')
  try {
    return folge(original) === folge(uebersetzt)
  } catch (error) {
    console.warn('[besucher-seite] Uebersetzung nicht lesbar:', error instanceof Error ? error.message : String(error))
    return false
  }
}

function auswahl(quelle: Felder, namen: readonly string[]): Felder {
  return Object.fromEntries(namen.filter((n) => quelle[n] !== undefined).map((n) => [n, quelle[n]]))
}

/** Uebersetzungen je Bereich und Sprache: gleiche Erlaubnisliste, Text eigens gefiltert. */
function uebersetzungen(doc: Felder, original: string, erlaubt: readonly string[], wirRaum: boolean, wo: string): Felder {
  const ergebnis: Felder = {}
  for (const bereich of ['gallery', 'detail'] as const) {
    const jeSprache = alsFelder(alsFelder(doc.translations)[bereich])
    ergebnis[bereich] = Object.fromEntries(Object.entries(jeSprache).map(([sprache, roh]) => {
      const fassung = alsFelder(roh)
      const felder = auswahl(fassung, erlaubt)
      const text = alsText(fassung.markdown)
      if (text && gleicheFolge(original, text)) {
        felder.markdown = sicht(text, wirRaum, rasterUnterSeite(doc), `${wo} (${sprache})`).markdown
      } else if (text) {
        console.warn(`[besucher-seite] ${wo} (${sprache}): Abschnitte weichen vom Original ab, es gilt das Original`)
      }
      return [sprache, felder]
    }))
  }
  return ergebnis
}

/**
 * Fassung fuer Fremde, oder `null`, wenn nichts geschuetzt ist (dann bleibt die
 * Antwort wie bisher). `wirRaum`: die Library ist nicht oeffentlich.
 */
export function seiteFuerFremde(docMetaJson: Felder, wirRaum: boolean, wo: string): Felder | null {
  const original = alsText(docMetaJson.markdown)
  if (!istWebsiteSeite(docMetaJson) && !erwaehntSchutz(original)) return null
  if (!wirRaum && !erwaehntSchutz(original)) return null

  const ergebnis = sicht(original, wirRaum, rasterUnterSeite(docMetaJson), wo)
  if (ergebnis.geschuetzt.length === 0) return null
  const erlaubt = [
    ...KOPF_FELDER,
    ...(ergebnis.bannerGeschuetzt ? [] : BANNER_FELDER),
    ...(ergebnis.kontaktOffen ? ['contact_email'] : []),
  ]
  return {
    ...auswahl(docMetaJson, erlaubt),
    markdown: ergebnis.markdown,
    // Ohne diese Angabe rutschte das Raster, dessen Abschnitt geschuetzt ist, unter die Seite.
    ...(ergebnis.bannerGeschuetzt ? { banner_hidden: true } : {}),
    ...(docMetaJson.translations ? { translations: uebersetzungen(docMetaJson, original, erlaubt, wirRaum, wo) } : {}),
  }
}

/**
 * Alles, was Fremde von der Seite sehen, als Vergleichswert: Aendert er sich,
 * hat sich der oeffentliche Teil geaendert. Ohne `publication` (Zeitstempel).
 * Uebersetzungen folgen dem Original von selbst und zaehlen nur, wenn `sprache`
 * genannt ist (Hand-Korrektur dieser Fassung).
 */
export function oeffentlicherTeil(docMetaJson: Felder, wirRaum: boolean, sprache?: string): string {
  const { translations, ...original } = docMetaJson
  const fassung = seiteFuerFremde(sprache ? docMetaJson : original, wirRaum, 'Vergleich') ?? docMetaJson
  const namen = [...KOPF_FELDER.filter((n) => n !== 'publication'), ...BANNER_FELDER, 'contact_email', 'markdown']
  const teile = [fassung]
  if (sprache && translations) {
    for (const bereich of ['gallery', 'detail']) teile.push(alsFelder(alsFelder(alsFelder(fassung.translations)[bereich])[sprache]))
  }
  return JSON.stringify(teile.map((teil) => namen.map((n) => teil[n] ?? null)))
}
