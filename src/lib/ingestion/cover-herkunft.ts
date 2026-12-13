/**
 * @fileoverview Herkunft des Covers im Meta-Dokument (`docMetaJson.cover_source`).
 *
 * @description
 * Der Ingest schreibt neben `coverImageUrl` flach, woher das Cover kommt. Covers,
 * die der Ingest selbst aus Seitenbildern oder Fragmenten rechnet, traegt die
 * Template-Phase NICHT in die neue Transformation weiter: der naechste Ingest
 * rechnet sie neu, und ein besseres Bild (etwa das Seitenrendering statt der
 * Vorschau) kann das alte ersetzen. Vorher blieb ein einmal gerechnetes Cover
 * als „Frontmatter-Cover" stehen, ohne Herkunft (Befund 12.12.2026).
 * Erzeugte und von Hand gesetzte Covers (`frontmatter`) bleiben wie bisher.
 *
 * `frontmatter_datei` (13.12.2026): Im Frontmatter steht ein DATEINAME
 * (`preview_001.jpg`, `img-0.jpeg`), den der Ingest bei jedem Lauf gegen die
 * Bilder des Twins aufloest. Vorher ohne Herkunft — die Adresse wurde beim
 * naechsten Lauf als fertige URL weitergetragen und blieb kleben.
 *
 * @module ingestion
 */

import { coverAufloesung } from './cover-aus-quellen'

/** Herkuenfte, die der Ingest bei jedem Lauf selbst rechnet. */
export const GERECHNETE_COVER_QUELLEN: ReadonlySet<string> = new Set([
  'own_pdf', 'slides', 'flyer', 'own_fragment', 'media_files', 'frontmatter_datei',
])

/** Trace-Attribute fuer ein Cover aus einem Dateinamen im Frontmatter. */
export function frontmatterDateiHerkunft(sourceId: string, datei: string): Record<string, unknown> {
  const aufloesung = coverAufloesung(datei)
  const seite = /^(page|preview)[_-]?0*(\d+)\./i.exec(datei)
  return {
    source: 'frontmatter_datei',
    sourceId,
    datei,
    aufloesung,
    ...(seite ? { page: Number(seite[2]) } : {}),
  }
}

/** true, wenn das Meta-Dokument ein vom Ingest gerechnetes Cover traegt. */
export function istGerechnetesCover(docMeta: Record<string, unknown> | null | undefined): boolean {
  const quelle = docMeta?.['cover_source']
  return typeof quelle === 'string' && GERECHNETE_COVER_QUELLEN.has(quelle)
}
