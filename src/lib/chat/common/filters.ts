import { parseFacetDefs, buildFilterFromQuery } from '@/lib/chat/dynamic-facets'
import { auswahlAlsFilter, f, rohauswahlAlsFilter, type IndexAuswahl, type IndexFilter } from '@/lib/repositories/index-filter'
import type { Library } from '@/types/library'

export interface BuiltFilters {
  normalized: Record<string, unknown>
  /** Facetten-Filter fuer die Index-Repos (Filter-Beschreibung, Welle P6). */
  index: IndexFilter
}

/**
 * Facetten-Auswahl als Filter-Beschreibung (Welle P6; bis dahin
 * `facetsSelectedToMongoFilter`). `shortTitle` steht im Index unter
 * `docMetaJson.shortTitle`; Listen werden „einer der Werte", Einzelwerte
 * „gleich". MongoDB bekommt daraus dasselbe Objekt wie vorher
 * (`{ key: { $in: [...] } }`, `{ 'docMetaJson.shortTitle': { $in: [...] } }`).
 *
 * @param facetsSelected - Facetten-Filter im Format { key: value | value[] }
 */
export function facetsSelectedToIndexFilter(
  facetsSelected: Record<string, unknown> | undefined | null
): IndexFilter {
  return rohauswahlAlsFilter(facetsSelected)
}

export function buildFilters(url: URL, library: Library, userEmail: string, libraryId: string, mode: 'chunk' | 'summary' | 'chunkSummary'): BuiltFilters {
  const defs = parseFacetDefs(library)
  const builtin = buildFilterFromQuery(url, defs)

  const normalized: Record<string, unknown> = {
    user: { $eq: userEmail || '' },
    libraryId: { $eq: libraryId },
    kind: { $eq: (mode === 'summary' || mode === 'chunkSummary') ? 'chapterSummary' : 'chunk' }
  }

  // Alle Facetten der Library, dazu `fileId` (Rueckwaertskompatibilitaet) und
  // `shortTitle` (wird im Index nach docMetaJson.shortTitle gefiltert).
  const auswahl: IndexAuswahl = {}
  for (const def of defs) {
    const werte = builtin[def.metaKey]
    if (werte !== undefined) auswahl[def.metaKey] = werte
  }
  if (builtin.fileId !== undefined) auswahl.fileId = builtin.fileId
  if (builtin.shortTitle !== undefined) auswahl.shortTitle = builtin.shortTitle

  return { normalized, index: auswahlAlsFilter(auswahl) }
}

/**
 * Baut den Filter der Vektorsuche: Basis (libraryId, kind) und Facetten.
 * `shortTitle` (oben) ist schon zu fileIds gemappt und faellt weg; Bedingungen
 * „gleich null" fallen weg (wie bisher `value !== null`). Eine Bedingung der
 * Facetten auf `libraryId`/`kind` ersetzt die Basis (wie der Spread bisher),
 * fileIds ersetzen eine `fileId`-Bedingung. MongoDB bekommt dasselbe Objekt
 * wie vor P6: `{ libraryId, kind, ...facetten, fileId: { $in } }`.
 *
 * @param libraryId Library-ID
 * @param userEmail User-Email (der user-Filter entfiel schon frueher)
 * @param kind Dokument-Typ ('chunk' oder 'chapterSummary')
 * @param filters Facetten-Filter (optional)
 * @param fileIds File-IDs für Filterung (optional, wird aus shortTitle konvertiert)
 */
export function buildVectorSearchFilter(
  libraryId: string,
  userEmail: string,
  kind: 'chunk' | 'chapterSummary',
  filters?: IndexFilter,
  fileIds?: string[]
): IndexFilter {
  void userEmail
  const mitFileIds = fileIds !== undefined && fileIds.length > 0
  const facetten = (filters ?? []).filter((b) => {
    if (!('feld' in b)) return true
    if (b.feld === 'shortTitle') return false
    if (b.art === 'gleich' && b.wert === null) return false
    return !(mitFileIds && b.feld === 'fileId')
  })
  const belegt = new Set(facetten.flatMap((b) => ('feld' in b ? [b.feld] : [])))
  const basis: IndexFilter = []
  if (!belegt.has('libraryId')) basis.push(f.gleich('libraryId', libraryId))
  if (!belegt.has('kind')) basis.push(f.gleich('kind', kind))
  const ergebnis = [...basis, ...facetten]
  if (mitFileIds) ergebnis.push(f.einer('fileId', fileIds))
  return ergebnis
}
