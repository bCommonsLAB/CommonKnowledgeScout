/**
 * @fileoverview Veroeffentlichungs-Einstellungen: eine Validierung, ein Merge (B4).
 *
 * @description
 * Bis 27.09.2026 lagen Regeln und Merge nur in `PUT /api/libraries/[id]/public`.
 * Die Bruecke (`veroeffentlichung_setzen`) braucht dieselben Regeln — zwei
 * Implementierungen wuerden auseinanderlaufen. Deshalb hier: reine
 * Funktionen, die Route und Werkzeug beide rufen. Semantik des Merges:
 * `undefined` = unveraendert, `''` bei URL-/Icon-Feldern = loeschen,
 * `''` in den Text-Gruppen `gallery`, `story` und `mitreden` = Standardtext
 * bzw. leeres Feld (G5: ohne headline/href kein Band).
 * `apiKey` bleibt bewusst aussen vor: die Route behandelt ihn selbst, die
 * Bruecke setzt ihn nie.
 *
 * @module services
 */

import type { Library } from '@/types/library'
import type { SiteTheme } from '@ks/contracts'
import { validiereSiteTheme } from '@ks/module-website'
import { mergeFassungen, validiereFassungen, type FassungenEingabe } from './public-publishing-fassungen'

export type PublicPublishing = NonNullable<NonNullable<Library['config']>['publicPublishing']>
export type GalleryTexte = NonNullable<PublicPublishing['gallery']>
export type StoryTexte = NonNullable<PublicPublishing['story']>
export type MitredenTexte = NonNullable<PublicPublishing['mitreden']>

const GALLERY_KEYS: ReadonlyArray<keyof GalleryTexte> = ['headline', 'subtitle', 'description', 'filterDescription', 'menuLabel', 'moreLinkLabel', 'itemLabel', 'itemLabelPlural']
const STORY_KEYS: ReadonlyArray<keyof StoryTexte> = ['headline', 'subtitle', 'intro', 'topicsTitle', 'topicsIntro']
const MITREDEN_KEYS: ReadonlyArray<keyof MitredenTexte> = ['headline', 'text', 'buttonLabel', 'href']
/** Ziel des Mitreden-Bands: relativer Pfad oder https-Adresse — alles andere wird abgewiesen. */
export const MITREDEN_HREF_RE = /^(\/|https:\/\/)/

export interface PublicPublishingEingabe {
  slugName?: string
  publicName?: string
  description?: string
  icon?: string
  isPublic?: boolean
  showOnHomepage?: boolean
  requiresAuth?: boolean
  passwordProtected?: boolean // Besucher-Passwort an/aus; das Passwort selbst setzt nur die Formular-Route
  backgroundImageUrl?: string
  logoUrl?: string
  gallery?: Partial<GalleryTexte>
  /** Story-Texte feldweise wie `gallery`; `''` = Standardtext. */
  story?: Partial<StoryTexte>
  /** G5: Mitreden-Band feldweise wie `gallery`; `''` = Feld leer (ohne headline/href kein Band). */
  mitreden?: Partial<MitredenTexte>
  siteEnabled?: boolean
  /** Welle S2: Design-Profil; `undefined` = unveraendert, `null` = loeschen (Vorlage). */
  siteTheme?: SiteTheme | null
  /** Fokus aus Sternen (ADR 0012): Sterne-Zahl anonym sichtbar; `undefined` = unveraendert. */
  starCountsPublic?: boolean
  /** Teppich der Dokumente hinter der Fragen-Sektion (T2); `undefined` = unveraendert. */
  carpetEnabled?: boolean
  siteLinkVisible?: boolean // BR8: Website eines Wir-Raums ueber den Link; `undefined` = unveraendert
  /** ADR 0014: Fassungen je Oberflaechensprache; `''` loescht eine Fassung, `undefined` = unveraendert. */
  fassungen?: FassungenEingabe
}

export const SLUG_RE = /^[a-z0-9-]+$/

/**
 * Prueft einen WIRKSAMEN Zustand (nach dem Merge). Liefert die erste
 * Verletzung als Text, sonst `null`. Wortlaut wie im Formular.
 */
export function validierePublicPublishing(p: {
  slugName?: string
  publicName?: string
  description?: string
  isPublic?: boolean
  requiresAuth?: boolean
  showOnHomepage?: boolean
  passwordProtected?: boolean
  passwordHash?: string
  gallery?: unknown
  story?: unknown
  mitreden?: unknown
  siteTheme?: SiteTheme | null
  localized?: unknown
}): string | null {
  if (p.isPublic === true) {
    if (!p.slugName || p.slugName.length < 3) return 'Slug-Name ist erforderlich und muss mindestens 3 Zeichen lang sein'
    if (!SLUG_RE.test(p.slugName)) return 'Slug-Name darf nur Kleinbuchstaben, Zahlen und Bindestriche enthalten'
    if (!p.publicName || p.publicName.length < 3) return 'Öffentlicher Name ist erforderlich und muss mindestens 3 Zeichen lang sein'
    if (!p.description || p.description.length < 10) return 'Beschreibung ist erforderlich und muss mindestens 10 Zeichen lang sein'
  }
  if (p.requiresAuth === true && p.isPublic !== true) return 'requiresAuth kann nur aktiviert werden, wenn die Library öffentlich ist'
  if (p.passwordProtected === true) {
    // Owner 23.12.2026: Eine Library auf der Startseite zu zeigen und sie zugleich zu verschliessen, widerspricht sich.
    if (p.showOnHomepage !== false && p.isPublic === true) return 'Passwortschutz und „Auf der Startseite anzeigen“ schließen sich aus: Bitte eines von beiden ausschalten'
    if (p.requiresAuth === true) return 'Passwortschutz und „Zugriff nur für freigegebene Benutzer“ schließen sich aus: Bitte eines von beiden ausschalten'
  }
  // Mit Passwortschutz bleibt der Schalter aus, auch wenn die Library gerade nicht oeffentlich ist.
  if (p.showOnHomepage === false && p.isPublic !== true && p.passwordProtected !== true) return 'Show-on-Homepage kann nur gesetzt werden, wenn die Library öffentlich ist'
  const galleryFehler = validiereTexte('gallery', p.gallery, GALLERY_KEYS)
  if (galleryFehler) return galleryFehler
  // Bezeichnung der Eintraege (09.11.2026): Einzahl und Mehrzahl gehoeren zusammen — eins allein
  // waere ein stiller Rueckfall auf das andere.
  const g = (p.gallery ?? {}) as { itemLabel?: unknown; itemLabelPlural?: unknown }
  const einzahl = typeof g.itemLabel === 'string' && g.itemLabel.trim() !== ''
  const mehrzahl = typeof g.itemLabelPlural === 'string' && g.itemLabelPlural.trim() !== ''
  if (einzahl !== mehrzahl) return 'gallery.itemLabel und gallery.itemLabelPlural gehoeren zusammen: beide setzen oder beide leer lassen'
  const storyFehler = validiereTexte('story', p.story, STORY_KEYS)
  if (storyFehler) return storyFehler
  const mitredenFehler = validiereTexte('mitreden', p.mitreden, MITREDEN_KEYS)
  if (mitredenFehler) return mitredenFehler
  const href = (p.mitreden as { href?: unknown } | undefined)?.href
  if (typeof href === 'string' && href.trim() !== '' && !MITREDEN_HREF_RE.test(href.trim())) {
    return 'mitreden.href muss mit "/" oder "https://" beginnen'
  }
  const fassungFehler = validiereFassungen(p as PublicPublishing)
  if (fassungFehler) return fassungFehler
  if (p.siteTheme) {
    try {
      validiereSiteTheme(p.siteTheme)
    } catch (error) {
      return error instanceof Error ? error.message : String(error)
    }
  }
  return null
}

/** Text-Gruppe: nur bekannte Schluessel mit Text-Werten; Unbekanntes wird abgewiesen, nicht verworfen. */
function validiereTexte(gruppe: string, wert: unknown, keys: ReadonlyArray<string>): string | null {
  if (wert === undefined || wert === null) return null
  if (typeof wert !== 'object' || Array.isArray(wert)) return `${gruppe} muss ein Objekt sein`
  for (const [key, text] of Object.entries(wert as Record<string, unknown>)) {
    // ADR 0014: die Fassungen prueft validiereFassungen
    if (key === 'localized') continue
    if (!keys.includes(key)) return `${gruppe}: unbekanntes Feld "${key}" (erlaubt: ${keys.join(', ')})`
    if (text !== undefined && typeof text !== 'string') return `${gruppe}.${key} muss ein Text sein`
  }
  return null
}

/** Text-Gruppe feldweise mergen; `undefined` laesst den alten Wert stehen, `''` bleibt `''` (= Standardtext). */
function mergeTexte<T extends object>(alt: T | undefined, neu: Partial<T> | undefined, keys: ReadonlyArray<keyof T>): T | undefined {
  if (!neu) return alt
  const ergebnis = {} as T
  for (const key of keys) {
    const wert = neu[key] !== undefined ? neu[key] : alt?.[key]
    if (wert !== undefined) ergebnis[key] = wert as T[keyof T]
  }
  return ergebnis
}

function urlFeld(neu: string | undefined, alt: string | undefined): string | undefined {
  return neu === undefined ? alt : (neu === '' ? undefined : neu)
}

/** Galerie-Texte feldweise mergen; `undefined` laesst den alten Wert stehen. */
export function mergeGalleryTexte(alt: GalleryTexte | undefined, neu: Partial<GalleryTexte> | undefined): GalleryTexte | undefined {
  return mergeTexte(alt, neu, GALLERY_KEYS)
}

/** Mitreden-Texte feldweise mergen (G5), gleiche Semantik wie die Galerie-Texte. */
export function mergeMitredenTexte(alt: MitredenTexte | undefined, neu: Partial<MitredenTexte> | undefined): MitredenTexte | undefined {
  return mergeTexte(alt, neu, MITREDEN_KEYS)
}

/** Story-Texte feldweise mergen, gleiche Semantik wie die Galerie-Texte. */
export function mergeStoryTexte(alt: StoryTexte | undefined, neu: Partial<StoryTexte> | undefined): StoryTexte | undefined {
  return mergeTexte(alt, neu, STORY_KEYS)
}

/** Neuer Zustand aus altem und Eingabe; `apiKey` bleibt (die Route ersetzt ihn, wenn sie einen neuen bekam). */
export function mergePublicPublishing(
  alt: PublicPublishing | undefined,
  neu: PublicPublishingEingabe,
  libraryLabel: string,
): PublicPublishing {
  // ADR 0014: Der Text-Merge kennt nur die Grundfelder — die Fassungen traegt mergeFassungen weiter.
  return mergeFassungen(alt, {
    slugName: neu.slugName || alt?.slugName || '',
    publicName: neu.publicName || alt?.publicName || libraryLabel,
    description: neu.description || alt?.description || '',
    icon: neu.icon !== undefined ? (neu.icon === 'none' || neu.icon === '' ? undefined : neu.icon) : alt?.icon,
    apiKey: alt?.apiKey,
    isPublic: neu.isPublic !== undefined ? neu.isPublic : alt?.isPublic === true,
    showOnHomepage: neu.showOnHomepage !== undefined ? neu.showOnHomepage : (alt?.showOnHomepage ?? true),
    requiresAuth: neu.requiresAuth !== undefined ? neu.requiresAuth : (alt?.requiresAuth || false),
    // Besucher-Passwort: `undefined` bleibt `undefined`. Der Pruefwert kommt nur aus der Route; ohne Schutz entfaellt er.
    passwordProtected: neu.passwordProtected !== undefined ? neu.passwordProtected : alt?.passwordProtected,
    passwordHash: (neu.passwordProtected ?? alt?.passwordProtected) === true ? alt?.passwordHash : undefined,
    backgroundImageUrl: urlFeld(neu.backgroundImageUrl, alt?.backgroundImageUrl),
    logoUrl: urlFeld(neu.logoUrl, alt?.logoUrl),
    gallery: mergeGalleryTexte(alt?.gallery, neu.gallery),
    story: mergeStoryTexte(alt?.story, neu.story),
    mitreden: mergeMitredenTexte(alt?.mitreden, neu.mitreden),
    siteEnabled: neu.siteEnabled !== undefined ? neu.siteEnabled : alt?.siteEnabled === true,
    // S2: `null` loescht das Profil (zurueck zur Vorlage); gueltige Profile werden normalisiert.
    siteTheme: neu.siteTheme === undefined ? alt?.siteTheme : (neu.siteTheme === null ? undefined : validiereSiteTheme(neu.siteTheme)),
    // ADR 0012: `undefined` bleibt `undefined` (Leser pruefen `=== true`), sonst meldete
    // `geaenderteFelder` bei jeder Bestands-Library eine Aenderung von null auf false.
    starCountsPublic: neu.starCountsPublic !== undefined ? neu.starCountsPublic : alt?.starCountsPublic,
    // Teppich T2 und BR8: wie starCountsPublic — `undefined` bleibt `undefined`, Leser pruefen `=== true`.
    carpetEnabled: neu.carpetEnabled !== undefined ? neu.carpetEnabled : alt?.carpetEnabled,
    siteLinkVisible: neu.siteLinkVisible !== undefined ? neu.siteLinkVisible : alt?.siteLinkVisible,
  }, neu.fassungen)
}

/** Welche Felder sich zwischen zwei Zustaenden unterscheiden (flach, gallery und story als Ganzes). */
export function geaenderteFelder(alt: PublicPublishing | undefined, neu: PublicPublishing): string[] {
  const keys: Array<keyof PublicPublishing> = [
    'slugName', 'publicName', 'description', 'icon', 'isPublic', 'showOnHomepage',
    'requiresAuth', 'passwordProtected', 'backgroundImageUrl', 'logoUrl', 'gallery', 'story', 'mitreden', 'siteEnabled', 'siteTheme',
    'starCountsPublic', 'carpetEnabled', 'siteLinkVisible', 'localized',
  ]
  return keys.filter((key) => JSON.stringify(alt?.[key] ?? null) !== JSON.stringify(neu[key] ?? null))
}
