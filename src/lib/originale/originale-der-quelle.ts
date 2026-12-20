/**
 * Server: geltende Einstellungen `original_storage` / `original_display` EINER
 * Quelle (Welle Q2). Regel wie bei der Freigabe (`medienFreigabeDerQuelle`):
 * Frontmatter aller Twins der Datei (bei Markdown-Traegern die 1:1-Kopie der
 * Datei), dazu das Frontmatter, das gerade verarbeitet wird; dann die Library,
 * dann die Vorgabe. Widersprechen sich die Twins, ist das ein Fehler.
 */

import 'server-only'
import { getShadowTwinsBySourceIds } from '@/lib/repositories/shadow-twin-repo'
import { frontmatterDerTwins } from '@/lib/freigabe/freigabe-twin'
import { originalEinstellungen, type OriginalEinstellungen, type OriginalLibraryConfig } from './originale'

export async function originaleDerQuelle(args: {
  libraryId: string
  libraryConfig: OriginalLibraryConfig | undefined
  sourceId: string
  /** Frontmatter, das gerade geschrieben bzw. ingestiert wird. */
  zusaetzlich?: Record<string, unknown>
}): Promise<OriginalEinstellungen> {
  const twins = await getShadowTwinsBySourceIds({ libraryId: args.libraryId, sourceIds: [args.sourceId] })
  const doc = twins.get(args.sourceId)
  const frontmatter = [
    ...frontmatterDerTwins(doc).map((t) => t.frontmatter),
    ...(args.zusaetzlich ? [args.zusaetzlich] : []),
  ]
  return originalEinstellungen({ libraryConfig: args.libraryConfig, frontmatter, wo: `„${doc?.sourceName ?? args.sourceId}“` })
}
