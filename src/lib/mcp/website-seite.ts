/**
 * @fileoverview Bericht ueber die Website einer Library (B5) — reine Funktion.
 *
 * @description
 * Die Vorschau ohne Browser: Was hier sauber ist, rendert die Landingpage.
 * Nutzt dieselben Regeln wie der Renderer (`site-navigation.ts`,
 * `parse-website-sections.ts`), keine zweite Implementierung.
 *
 * @module mcp
 */

import type { DocCardMeta } from '@ks/contracts'
import {
  parseWebsiteSections,
  type WebsiteSection,
  findFooterContentDoc,
  resolveSiteParamDoc,
  selectFooterLinkDocs,
  selectMainMenuDocs,
  storyBloecke,
  bannerSortAus,
} from '@ks/module-website'
import { getEffectiveDocumentNavigationSlug } from '@ks/util'
import { bildUrls } from './website-pruefung'
import { heroTonBefunde, type KopfFelder } from './website-kopf-befunde'

/** Was der Bericht ueber die Library hinaus braucht (F3, ADR 0012). */
export interface SeitenBerichtKontext {
  /** `publicPublishing.starCountsPublic` — ohne ihn liefert `banner_sort: stars` anonym 403. */
  starCountsPublic: boolean
  /** `banner_sort` je Seite aus dem Meta-Dokument (`docMetaJson.banner_sort`). */
  bannerSortJeFileId: Map<string, unknown>
  /** Kopf-Felder je Seite aus dem Meta-Dokument (`hero_tone`, `hero_layout`, `hero_image`) — fuer die Pruefung von `hero_tone`. */
  kopfJeFileId?: Map<string, KopfFelder>
  /** Namen der benannten Regelsaetze der Library (`config.chat.antwortregelnVarianten`) — fuer `rules=<name>` einer Story-Sektion. */
  regelsaetze?: readonly string[]
  /** Davon die Regelsaetze MIT Bezeichnung fuer Besucher (Auswahl „Art der Antwort", 01.12.2026). */
  regelsaetzeMitBezeichnung?: readonly string[]
}

/** Befund zu `rules=<name>` einer Story-Sektion: der Regelsatz muss in der Library existieren, sonst antwortet der Stream mit Fehler. */
export function regelsatzBefunde(sections: WebsiteSection[], regelsaetze: readonly string[]): string[] {
  const befunde: string[] = []
  for (const s of sections) {
    if (s.layout !== 'story' || !s.rules) continue
    if (!regelsaetze.includes(s.rules)) {
      befunde.push(
        `Story-Sektion nennt rules=${s.rules}, aber die Library hat keinen Regelsatz dieses Namens` +
          (regelsaetze.length > 0 ? ` (vorhanden: ${regelsaetze.join(', ')})` : ' (keine benannten Regelsaetze; konfiguration_setzen varianten)') +
          ' — der Chat der Seite antwortet mit Fehler',
      )
    }
  }
  return befunde
}

/**
 * Warnung zur Auswahl „Art der Antwort" (Owner 02.12.2026): Hat die Library Regelsaetze mit Bezeichnung,
 * startet jede Fragen-Sektion mit der Zusammenfassung — `rules=<name>` der Sektion wirkt dann nicht.
 */
export function antwortArtWarnungen(sections: WebsiteSection[], regelsaetze: readonly string[], mitBezeichnung: readonly string[]): string[] {
  if (mitBezeichnung.length === 0) return []
  return sections
    .filter((s) => s.layout === 'story' && s.rules && regelsaetze.includes(s.rules))
    .map((s) => `Story-Sektion nennt rules=${s.rules}, das wirkt aber nicht: Die Library stellt Arten der Antwort zur Wahl (${mitBezeichnung.join(', ')}), die Sektion startet deshalb mit der Zusammenfassung — rules= aus dem Marker nehmen oder die Bezeichnungen entfernen (konfiguration_setzen bezeichnungen)`)
}

/** Befunde zu `banner_sort` einer Seite: unbekannter Wert, oder `stars` ohne Schalter. */
export function bannerSortBefunde(wert: unknown, starCountsPublic: boolean): string[] {
  try {
    const sort = bannerSortAus(wert)
    if (sort === 'stars' && !starCountsPublic) {
      return ['banner_sort stars, aber starCountsPublic ist aus — das Banner bleibt leer (die Docs-Route antwortet anonym 403); Schalter mit veroeffentlichung_setzen einschalten']
    }
    return []
  } catch (error) {
    return [`${error instanceof Error ? error.message : String(error)} — das Banner reiht nach rating`]
  }
}

export interface SeitenEintrag {
  fileId: string
  titel: string
  navigationSlug: string | null
  menu_order?: number
  menu_area?: string
  site_role?: string
  /** `hero_tone` der Seite, wenn gesetzt und gueltig (`light` = Kopf ohne Schleier). */
  heroTon?: string
  /** `fragen` (N1) nur bei layout=story: Zahl der Beispielfragen des Blocks `questions`; `karten` (N2) nur bei Sektionen mit Block `cards`: Zahl der Kacheln; `filter` und `populaer` (09.11.2026) nur bei layout=story: Facettenfilter des Markers und n des Blocks `popular`; `kartenDarstellung` (`cards=column|inline`) und `regelsatz` (`rules=<name>`) nur bei layout=story, wenn der Marker sie nennt. */
  sektionen: Array<{ layout: string; bg: string; bild: boolean; bildBreite?: string; bildAusrichtung?: string; fragen?: number; karten?: number; filter?: Record<string, string[]>; populaer?: number; zitateSichtbar?: boolean; kartenDarstellung?: string; regelsatz?: string }>
  fehler: string[]
  warnungen: string[]
}

export interface SeitenBericht {
  startseite: string | null
  menue: string[]
  footerLinks: string[]
  footerDoc: string | null
  seiten: SeitenEintrag[]
  hinweise: string[]
}

const SITE_LINK_RE = /\(\?site=([^)&\s]+)\)/g
const ANONYM_LESBAR = /^https?:\/\//i

/** N2: Zahl der Kacheln einer Sektion (alle `cards`-Bloecke zusammen); nur genannt, wenn es welche gibt. */
function kartenAnzahl(s: WebsiteSection): { karten?: number } {
  const n = s.blocks.reduce((summe, b) => (b.type === 'cards' ? summe + b.items.length : summe), 0)
  return n > 0 ? { karten: n } : {}
}

function titel(doc: DocCardMeta): string {
  return doc.title ?? doc.fileName ?? doc.fileId ?? '(ohne Titel)'
}

/**
 * Baut den Bericht aus den website-Docs und ihrem Markdown (`docMetaJson.markdown`).
 * Fehlt das Markdown eines Docs, ist das ein Befund am Doc, kein Abbruch.
 */
export function baueSeitenBericht(
  docs: DocCardMeta[],
  markdownJeFileId: Map<string, string | undefined>,
  kontext?: SeitenBerichtKontext,
): SeitenBericht {
  const hauptmenue = selectMainMenuDocs(docs)
  const hinweise: string[] = []
  if (docs.length === 0) hinweise.push('Keine website-Docs publiziert — die Landingpage bleibt leer')
  if (docs.length > 0 && hauptmenue.length === 0) {
    hinweise.push('Kein Doc im Hauptmenue (menu_area main) — es gibt keine Startseite')
  }

  const seiten: SeitenEintrag[] = docs.map((doc) => {
    const fileId = doc.fileId ?? ''
    const fehler: string[] = []
    const warnungen: string[] = []
    const markdown = markdownJeFileId.get(fileId)
    let sektionen: SeitenEintrag['sektionen'] = []
    if (typeof markdown !== 'string' || !markdown.trim()) {
      fehler.push('Kein Markdown im Meta-Dokument — Seite rendert leer')
    } else {
      try {
        const geparst = parseWebsiteSections(markdown)
        // rules=<name> muss ein Regelsatz der Library sein; ohne Kontext (Tests ohne Library) keine Pruefung.
        if (kontext?.regelsaetze) fehler.push(...regelsatzBefunde(geparst, kontext.regelsaetze))
        if (kontext?.regelsaetze && kontext.regelsaetzeMitBezeichnung) warnungen.push(...antwortArtWarnungen(geparst, kontext.regelsaetze, kontext.regelsaetzeMitBezeichnung))
        // Bild-Attribute nur, wenn der Marker sie nennt — sonst bleibt die Zeile wie bisher.
        sektionen = geparst.map((s) => ({
          layout: s.layout, bg: s.bg, bild: Boolean(s.imageUrl),
          ...(s.imageWidth ? { bildBreite: s.imageWidth } : {}),
          ...(s.imageAlign ? { bildAusrichtung: s.imageAlign } : {}),
          ...(s.layout === 'story' ? { fragen: storyBloecke(s).fragen.length, ...(s.filter ? { filter: s.filter } : {}), ...(s.citationsVisible !== undefined ? { zitateSichtbar: s.citationsVisible } : {}), ...(s.cards ? { kartenDarstellung: s.cards } : {}), ...(s.rules ? { regelsatz: s.rules } : {}), ...(storyBloecke(s).populaer !== null ? { populaer: storyBloecke(s).populaer ?? undefined } : {}) } : {}),
          ...kartenAnzahl(s),
        }))
      } catch (error) {
        fehler.push(`Sektions-Marker: ${error instanceof Error ? error.message : String(error)}`)
      }
      for (const url of bildUrls(markdown)) {
        if (!ANONYM_LESBAR.test(url)) warnungen.push(`Bild "${url}" ist nicht anonym ladbar`)
      }
      for (const treffer of markdown.matchAll(SITE_LINK_RE)) {
        const ziel = decodeURIComponent(treffer[1])
        if (!resolveSiteParamDoc(docs, ziel)) fehler.push(`Link ?site=${ziel} trifft kein website-Doc`)
      }
    }
    if (doc.menu_order === undefined) warnungen.push('menu_order fehlt — Doc steht am Ende des Menues')
    // F3: banner_sort stars braucht den Library-Schalter; ohne Kontext (Tests ohne Library) keine Pruefung.
    if (kontext) fehler.push(...bannerSortBefunde(kontext.bannerSortJeFileId.get(fileId), kontext.starCountsPublic))
    // hero_tone: ungueltig ist ein Fehler, wirkungslos eine Warnung; ohne Kontext keine Pruefung.
    const ton = heroTonBefunde(kontext?.kopfJeFileId?.get(fileId))
    fehler.push(...ton.fehler)
    warnungen.push(...ton.warnungen)
    return {
      fileId,
      titel: titel(doc),
      navigationSlug: getEffectiveDocumentNavigationSlug(doc),
      menu_order: doc.menu_order,
      menu_area: doc.menu_area,
      site_role: doc.site_role,
      ...(ton.heroTon ? { heroTon: ton.heroTon } : {}),
      sektionen,
      fehler,
      warnungen,
    }
  })

  const footerDoc = findFooterContentDoc(docs)
  return {
    startseite: hauptmenue[0] ? titel(hauptmenue[0]) : null,
    menue: hauptmenue.map(titel),
    footerLinks: selectFooterLinkDocs(docs).map(titel),
    footerDoc: footerDoc ? titel(footerDoc) : null,
    seiten,
    hinweise,
  }
}
