/**
 * Katalog der Inhaltstypen einer Library — Anzeigename, Erklaerung,
 * Einsortierung. Ohne UI-Abhaengigkeit, damit Einstellungen, Onboarding und
 * die Vorlagen-Pruefung (`template-consistency.ts`) dieselben Namen nutzen.
 *
 * Bewusst ein `Record<DetailViewType, …>`: Wer in `@ks/contracts` einen Typ
 * ergaenzt, bekommt hier einen Typfehler, bis er entscheidet, ob und wo der
 * Typ in den Einstellungen auftaucht. Vorher waren es zwei feste Arrays, aus
 * denen ein neuer Typ still herausfiel (Galerie-Audit, Befund 3c).
 *
 * `placement`:
 * - `core` — prominent, der Petra-Pfad (allgemeine Typen fuer jede Library)
 * - `special` — branchen- oder anwendungsspezifisch, hinter dem Aufklapper
 * - `hidden` — wird nicht zur Auswahl gestellt
 *
 * `testimonial` und `blog` sind `hidden`: beide haben heute keine eigene
 * Detailansicht (sie rendern die Buch-Ansicht, siehe `detail-overlay.tsx`).
 * Sie anzubieten waere ein Versprechen, das die Anzeige nicht einloest.
 */

import { DETAIL_VIEW_TYPES, isDetailViewType, type DetailViewType } from './registry'

export type ContentTypePlacement = 'core' | 'special' | 'hidden'

export interface ContentTypeOption {
  value: DetailViewType
  title: string
  description: string
}

export const CONTENT_TYPE_CATALOG: Record<
  DetailViewType,
  { title: string; description: string; placement: ContentTypePlacement }
> = {
  book: {
    title: 'Bücher & Dokumente',
    description: 'PDFs, Texte und Publikationen — der Standard für Dokumenten-Sammlungen.',
    placement: 'core',
  },
  session: {
    title: 'Event & Sessions',
    description: 'Vorträge und Gespräche einer Veranstaltung, mit Sprechern und Medien.',
    placement: 'core',
  },
  // Spezieller Typ (Owner 02.12.2026): fuer einen Massnahmenkatalog gebaut,
  // kein allgemeiner Grundtyp.
  climateAction: {
    title: 'Klima-Maßnahmen',
    description:
      'Spezieller Typ für Klimamaßnahmen-Kataloge: Maßnahmen mit Bewertungen, Zuständigkeiten und SDG-Bezug.',
    placement: 'special',
  },
  divaDocument: {
    title: 'DIVA-Dokumente',
    description: 'Dokumente aus dem DIVA-Liefersystem.',
    placement: 'special',
  },
  divaTexture: {
    title: 'DIVA-Texturen',
    description: 'Textur-Bibliothek mit Material-Attributen.',
    placement: 'special',
  },
  refurbedDevice: {
    title: 'Refurbished-Geräte',
    description: 'Geräte-Katalog mit technischen Daten.',
    placement: 'special',
  },
  website: {
    title: 'Webseiten / Landingpages',
    description: 'Seiten mit Hero, Inhalts-Sektionen und Aufruf zur Handlung.',
    placement: 'special',
  },
  testimonial: {
    title: 'Testimonial',
    description: 'Erfahrungsberichte. Heute ohne eigene Detailansicht.',
    placement: 'hidden',
  },
  blog: {
    title: 'Blog',
    description: 'Blog-Beiträge. Heute ohne eigene Detailansicht.',
    placement: 'hidden',
  },
}

function optionsWithPlacement(placement: 'core' | 'special'): ContentTypeOption[] {
  return DETAIL_VIEW_TYPES.filter((value) => CONTENT_TYPE_CATALOG[value].placement === placement).map(
    (value) => ({
      value,
      title: CONTENT_TYPE_CATALOG[value].title,
      description: CONTENT_TYPE_CATALOG[value].description,
    })
  )
}

/** Kern-Inhaltstypen mit Anwender-Erklaerung (Petra-Pfad) */
export const CORE_CONTENT_TYPES: ContentTypeOption[] = optionsWithPlacement('core')

/** Spezielle Typen — fuer die meisten Anwender irrelevant (Aufklapper) */
export const SPECIAL_CONTENT_TYPES: ContentTypeOption[] = optionsWithPlacement('special')

/** Gehoert der Wert in den Aufklapper „spezielle Typen"? */
export function isSpecialContentType(value: string): boolean {
  return isDetailViewType(value) && CONTENT_TYPE_CATALOG[value].placement === 'special'
}

/**
 * Ist der Aufklapper „spezielle Typen" offen? Ohne Nutzer-Klick (`toggled`
 * null) genau dann, wenn der gewaehlte Typ dort liegt — sonst saehe die
 * Auswahl einer Library mit speziellem Typ leer aus.
 */
export function isSpecialSectionOpen(toggled: boolean | null, currentType: string): boolean {
  return toggled ?? isSpecialContentType(currentType)
}

/**
 * Anzeigename eines Inhaltstyps. Unbekannte Werte werden NICHT geraten,
 * sondern als Rohwert mit Kennzeichnung gezeigt (no-silent-fallbacks).
 */
export function contentTypeTitle(value: string): string {
  if (isDetailViewType(value)) return CONTENT_TYPE_CATALOG[value].title
  return `${value} (unbekannter Inhaltstyp)`
}
