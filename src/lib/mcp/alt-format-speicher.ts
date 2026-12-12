/**
 * @fileoverview Alt-Format im Speicher erkennen: alte Transformation unter dem
 * Transkript-Namen, ohne Eintrag in der Datenbank (Befund 12.12.2026).
 *
 * @description
 * {@link istAltFormatFamilie} sieht nur das Twin-Dokument in MongoDB. Quellen aus
 * der alten Pipeline (PDF direkt zur Zusammenfassung, Dez. 2025) haben dort gar
 * keinen Eintrag; im Speicher liegt nur `{base}.{lang}.md` MIT Frontmatter — eine
 * Transformation. Das Extract-Gate liest diesen Namen als Transkript
 * (`shadow_twin_exists`) und ueberspringt die Texterkennung; acht Buecher
 * scheiterten so in einem Stapel.
 *
 * Die Regel ist dieselbe wie in der Twin-Pruefung (`collect-name-migration.ts`):
 * Legacy-Name `{base}.{lang}.md` mit Frontmatter, das kein gestempeltes
 * Transkript ist, ist eine Transformation. Gelesen wird direkt aus dem Speicher
 * (`ProviderShadowTwinStore`), NICHT ueber den ShadowTwinService — dessen
 * Lazy-Reconstruction wuerde die Transformation als Transkript nach MongoDB
 * schreiben.
 *
 * @module mcp
 */

import { parseArtifactName } from '@/lib/shadow-twin/artifact-naming'
import { hasTransformationFrontmatter } from '@/lib/shadow-twin/sync-engine/collect-name-migration'
import { ProviderShadowTwinStore } from '@/lib/shadow-twin/store/provider-shadow-twin-store'
import type { StorageProvider } from '@/lib/storage/types'

/** Ist diese Datei eine alte Transformation unter dem Legacy-Transkript-Namen? */
export function istAlteTransformationsDatei(args: { dateiName: string; markdown: string; quellName: string }): boolean {
  const basis = args.quellName.replace(/\.[^.]+$/, '')
  const parsed = parseArtifactName(args.dateiName, basis)
  const legacyName = parsed.kind === 'transcript' && !!parsed.targetLanguage
  return legacyName && hasTransformationFrontmatter(args.markdown)
}

/**
 * true, wenn das Transkript, das das Extract-Gate im Speicher finden wuerde, in
 * Wahrheit eine alte Transformation ist. Liest hoechstens eine Datei.
 */
export async function altFormatImSpeicher(args: {
  provider: StorageProvider
  source: { itemId: string; name: string; parentId: string }
  targetLanguage: string
}): Promise<boolean> {
  const store = new ProviderShadowTwinStore(args.provider, args.source.name, args.source.parentId)
  const gefunden = await store.getArtifactMarkdown({
    sourceId: args.source.itemId, kind: 'transcript', targetLanguage: args.targetLanguage,
  })
  if (!gefunden) return false
  return istAlteTransformationsDatei({ dateiName: gefunden.name, markdown: gefunden.markdown, quellName: args.source.name })
}
