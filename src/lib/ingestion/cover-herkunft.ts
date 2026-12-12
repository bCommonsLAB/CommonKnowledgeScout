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
 * @module ingestion
 */

/** Herkuenfte, die der Ingest bei jedem Lauf selbst rechnet. */
export const GERECHNETE_COVER_QUELLEN: ReadonlySet<string> = new Set([
  'own_pdf', 'slides', 'flyer', 'own_fragment', 'media_files',
])

/** true, wenn das Meta-Dokument ein vom Ingest gerechnetes Cover traegt. */
export function istGerechnetesCover(docMeta: Record<string, unknown> | null | undefined): boolean {
  const quelle = docMeta?.['cover_source']
  return typeof quelle === 'string' && GERECHNETE_COVER_QUELLEN.has(quelle)
}
