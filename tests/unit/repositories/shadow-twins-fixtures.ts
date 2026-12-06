/**
 * Daten und Helfer der Contract-Tests Twin-Index (Welle P5).
 */
import { vi } from 'vitest'
import type { ArtifactKey } from '@/lib/shadow-twin/artifact-types'

export const TABELLEN = ['shadow_twins', 'transcript_segments']
export const LIB = 'lib-p5'
export const BESITZER = 'owner@example.org'

/** Markdown mit Frontmatter (flach, wie die Vorlagen es schreiben). */
export function md(text: string, felder: Record<string, string | number | boolean> = {}): string {
  const kopf = Object.entries({ title: text, ...felder }).map(([k, v]) => `${k}: ${typeof v === 'string' ? JSON.stringify(v) : String(v)}`)
  return `---\n${kopf.join('\n')}\n---\n\n${text}\n`
}

export const transkript = (sourceId: string): ArtifactKey => ({ sourceId, kind: 'transcript', targetLanguage: 'de' })
export const transformation = (sourceId: string, templateName: string, targetLanguage = 'de'): ArtifactKey =>
  ({ sourceId, kind: 'transformation', targetLanguage, templateName })

/** Ohne `_id` (nur MongoDB hat eins) — so vergleichen beide Umsetzungen gleich. */
export function ohneId<T>(doc: T): T {
  if (doc === null || typeof doc !== 'object') return doc
  const { _id: _weg, ...rest } = doc as T & { _id?: unknown }
  return rest as T
}

/** Stellt die Uhr (nur `Date`) auf Minute `n` des Testtags. */
export function uhr(n: number): string {
  const zeit = new Date(Date.UTC(2026, 11, 6, 12, n))
  vi.setSystemTime(zeit)
  return zeit.toISOString()
}

/** Kopf eines Twins, wie ihn die Schreibwege setzen. */
export function kopf(sourceId: string, sourceName = `${sourceId}.pdf`, parentId = 'ordner-1') {
  return { libraryId: LIB, userEmail: BESITZER, sourceId, sourceName, parentId }
}
