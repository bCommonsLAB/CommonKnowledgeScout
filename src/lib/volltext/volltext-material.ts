/**
 * @fileoverview Das Transkript einer Datei mit `original_url` als Material der
 * Transformation (Welle Q1).
 *
 * @description
 * Bei Markdown-Quellen liest die Transformation die Datei selbst
 * (`phase-shadow-twin-loader`, Prioritaet 0) — das Transkript am Twin blieb
 * bisher unbeachtet, weil eine Markdown-Quelle keines hatte. Hat die Datei
 * `original_url` und am Twin ein Transkript (Volltext des Originals), wird es
 * als letzter Abschnitt hinter den Body gehaengt; das Frontmatter der Datei
 * bleibt das der Datei. Ohne Transkript bleibt das Material die Datei allein,
 * mit einem Log-Eintrag (kein stilles Weglassen: der Grund ist sichtbar).
 *
 * Deterministisch: gleiche Datei und gleiches Transkript ergeben dasselbe Material.
 *
 * @module volltext
 */

import { stripAllFrontmatter } from '@/lib/markdown/frontmatter'
import { getShadowTwinsBySourceIds, readTranscriptRecord } from '@/lib/repositories/shadow-twin-repo'
import { FileLogger } from '@/lib/debug/logger'
import { leseTraegerAdresse } from './traeger-adressen'

/** Ueberschrift des angehaengten Volltexts im Material der Transformation. */
export const VOLLTEXT_UEBERSCHRIFT = '## Volltext des Originals'

/** Haengt den Volltext an das Markdown der Datei (rein). */
export function haengeVolltextAn(markdown: string, transkript: string, url: string): string {
  const text = stripAllFrontmatter(transkript).trim()
  if (text === '') return markdown
  return `${markdown.replace(/\s+$/, '')}\n\n${VOLLTEXT_UEBERSCHRIFT}\n\nOriginal: ${url}\n\n${text}\n`
}

/**
 * Liefert das Material fuer eine Markdown-Quelle: unveraendert, wenn sie kein
 * Traeger ist oder kein Transkript hat; sonst mit angehaengtem Volltext.
 */
export async function materialMitVolltext(args: {
  libraryId: string
  sourceId: string
  markdown: string
  meta: Record<string, unknown>
}): Promise<{ markdown: string; volltext: boolean }> {
  const adresse = leseTraegerAdresse(args.meta).adresse
  if (!adresse) return { markdown: args.markdown, volltext: false }
  const twins = await getShadowTwinsBySourceIds({ libraryId: args.libraryId, sourceIds: [args.sourceId] })
  const record = readTranscriptRecord(twins.get(args.sourceId))
  if (!record) {
    FileLogger.info('volltext', 'Datei mit original_url ohne Transkript — Material ist die Datei allein', { sourceId: args.sourceId })
    return { markdown: args.markdown, volltext: false }
  }
  return { markdown: haengeVolltextAn(args.markdown, record.markdown, adresse.url), volltext: true }
}
