/**
 * @fileoverview 1:1-Kopie einer Markdown-Quelle als Transformation am Twin.
 *
 * @description
 * `dokument_publizieren` legt eine Markdown-Quelle ohne Sprachmodell als
 * Transformation mit festem Vorlagennamen ab (`markdown-page`, bei Website-
 * Seiten `website-page`). Der Ingest liest die Felder dieser Transformation,
 * nicht die der Datei. Aendert sich die Datei danach (Welle Q1: `original_url`,
 * `fulltext_status` kommen nachtraeglich dazu), war die Kopie veraltet, und
 * `index_aktualisieren` ingestierte den alten Stand (Befund B1, 20.12.2026).
 *
 * Regel: Eine 1:1-Kopie ist nie eine eigene Fassung, sondern immer die Datei.
 * Vor dem Ingest wird sie deshalb mit der Datei verglichen und bei Abweichung
 * erneuert. Eine Transformation mit echter Vorlage bleibt unberuehrt.
 *
 * @module external-jobs
 */

import { parseSecretaryMarkdownStrict } from '@/lib/secretary/response-parser'
import { ensureShadowTwinFolder } from '@/lib/storage/shadow-twin'
import type { StorageProvider } from '@/lib/storage/types'
import type { ShadowTwinService } from '@/lib/shadow-twin/store/shadow-twin-service'
import { FileLogger } from '@/lib/debug/logger'

export const VORLAGE_WEBSITE = 'website-page'
export const VORLAGE_MARKDOWN = 'markdown-page'

const KOPIE_VORLAGEN = new Set([VORLAGE_WEBSITE, VORLAGE_MARKDOWN])

/** Ist die Transformation dieser Vorlage eine 1:1-Kopie der Quelldatei? */
export function istEinsZuEinsKopie(templateName: string | undefined): boolean {
  return typeof templateName === 'string' && KOPIE_VORLAGEN.has(templateName.trim().toLowerCase())
}

interface KopieOrt {
  service: ShadowTwinService
  provider: StorageProvider
  parentId: string
  sourceName: string
  targetLanguage: string
  templateName: string
}

/** Schreibt die Kopie in den Twin (Datenbank und Twin-Ordner, ADR 0015). */
export async function schreibeEinsZuEinsKopie(args: KopieOrt & { markdown: string }): Promise<void> {
  if (!istEinsZuEinsKopie(args.templateName)) {
    throw new Error(`"${args.templateName}" ist keine Vorlage einer 1:1-Kopie (${[...KOPIE_VORLAGEN].join(', ')})`)
  }
  // Ohne Ordner-Id schreibt der Service die Twin-Datei neben die Quelle (Alt-Form);
  // Embedding-Datei und Veroeffentlichungsstand finden dann keinen Ort (Befund 05.12.2026).
  const twinOrdner = await ensureShadowTwinFolder(args.provider, args.parentId, args.sourceName)
  await args.service.upsertMarkdown({
    kind: 'transformation',
    targetLanguage: args.targetLanguage,
    templateName: args.templateName,
    markdown: args.markdown,
    shadowTwinFolderId: twinOrdner.id,
  })
}

export interface KopieAbgleich {
  markdown: string
  /** true: Die Datei war anders als die Kopie, die Kopie wurde erneuert. */
  erneuert: boolean
}

/**
 * Vergleicht die Kopie mit der Quelldatei und erneuert sie bei Abweichung.
 * Ein Frontmatter, das der strenge Parser ablehnt, ist ein Fehler: Die alte
 * Kopie stillschweigend weiter zu ingestieren, verschwiege die Aenderung.
 */
export async function gleicheEinsZuEinsKopieAb(args: KopieOrt & {
  sourceId: string
  kopie: string
}): Promise<KopieAbgleich> {
  const { blob } = await args.provider.getBinary(args.sourceId)
  const datei = await blob.text()
  if (datei === args.kopie) return { markdown: args.kopie, erneuert: false }
  if (datei.trim().length === 0) {
    throw new Error(`1:1-Kopie von "${args.sourceName}" nicht erneuerbar: Die Datei ist leer`)
  }
  const parsed = parseSecretaryMarkdownStrict(datei)
  if (parsed.errors.length > 0) {
    throw new Error(
      `1:1-Kopie von "${args.sourceName}" nicht erneuerbar: Frontmatter der Datei ungueltig (${parsed.errors.join('; ')})`,
    )
  }
  await schreibeEinsZuEinsKopie({ ...args, markdown: datei })
  FileLogger.info('eins-zu-eins-kopie', 'Veraltete 1:1-Kopie aus der Datei erneuert', {
    sourceId: args.sourceId, sourceName: args.sourceName, templateName: args.templateName,
    zeichenVorher: args.kopie.length, zeichenNachher: datei.length,
  })
  return { markdown: datei, erneuert: true }
}
