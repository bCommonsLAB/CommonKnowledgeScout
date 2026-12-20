/**
 * @fileoverview Transkript von einer PDF an eine Dokument-Datei mit
 * `original_url` uebertragen (Welle Q1, O-Q4 entschieden 20.12.2026: umhaengen).
 *
 * @description
 * Die schon transkribierten PDFs eines Katalogs sollen nicht ein zweites Mal
 * durch die Texterkennung. Die Paare (PDF → Markdown-Datei) liefert der
 * Katalog-Agent aus seinem Manifest; KnowledgeScout erfindet keine Zuordnung.
 *
 * Geprueft wird, bevor etwas geschrieben wird:
 * - die Quelle hat ein Transkript (`quelle_ohne_transkript`),
 * - das Ziel ist eine Markdown-Datei mit genau einer Adresse in `original_url`
 *   (`ziel_keine_markdown`, `ziel_ohne_original_url`, `ziel_adresse_<grund>`),
 * - das Ziel hat noch kein Transkript (`ziel_hat_transkript`) — es wird nie
 *   still ueberschrieben. Traegt es schon GENAU diesen Text, ist das
 *   `schon_umgehaengt` (ein zweiter Lauf ist harmlos).
 *
 * Geschrieben wird mit dem bestehenden Schluessel `(Ziel, 'transcript')`:
 * zuerst `fulltext_status: done` an die Datei (sonst waere die Quelle juenger
 * als ihr Transkript → falsches `twin_stale`), dann MongoDB (fuehrend), dann
 * der Spiegel `_<Datei>.md/<Datei>.md`. Die Herkunft steht im Frontmatter des
 * Transkripts (`moved_from_source_id`, `moved_from_source_name`, `moved_at`).
 * Der PDF-Twin bleibt unberuehrt; geloescht wird die PDF erst danach, von aussen.
 *
 * @module volltext
 */

import { parseFrontmatter } from '@/lib/markdown/frontmatter'
import { patchFrontmatter } from '@/lib/markdown/frontmatter-patch'
import { readTranscriptRecord, type ShadowTwinDocument } from '@/lib/repositories/shadow-twin-repo'
import { writeArtifact } from '@/lib/shadow-twin/artifact-writer'
import { getShadowTwinConfig } from '@/lib/shadow-twin/shadow-twin-config'
import { ShadowTwinService } from '@/lib/shadow-twin/store/shadow-twin-service'
import type { StorageProvider } from '@/lib/storage/types'
import type { Library } from '@/types/library'
import { leseTraegerAdresseAusMarkdown } from './traeger-adressen'
import { schreibeVolltextStatus } from './volltext-status'

export interface UmhaengenDatei {
  itemId: string
  parentId: string
  name: string
}

export type UmhaengenErgebnis =
  | { ergebnis: 'umgehaengt' | 'schon_umgehaengt' }
  | { ergebnis: 'befund'; grund: string; hinweis: string }

/** Herkunfts-Felder im Frontmatter des umgehaengten Transkripts (flach, snake_case). */
export const HERKUNFT_FELDER = ['moved_from_source_id', 'moved_from_source_name', 'moved_at'] as const

function befund(grund: string, hinweis: string): UmhaengenErgebnis {
  return { ergebnis: 'befund', grund, hinweis }
}

function body(markdown: string): string {
  return parseFrontmatter(markdown).body.trim()
}

/** Prueft und haengt EIN Paar um. `twins` enthaelt die Twin-Dokumente von Quelle und Ziel. */
export async function haengeTranskriptUm(args: {
  library: Library
  userEmail: string
  provider: StorageProvider
  quelle: UmhaengenDatei
  ziel: UmhaengenDatei
  twins: Map<string, ShadowTwinDocument>
  jetzt?: () => string
}): Promise<UmhaengenErgebnis> {
  const { library, userEmail, provider, quelle, ziel, twins } = args
  const jetzt = args.jetzt ?? (() => new Date().toISOString())

  const quellRecord = readTranscriptRecord(twins.get(quelle.itemId))
  if (!quellRecord) return befund('quelle_ohne_transkript', `"${quelle.name}" hat kein Transkript — nichts zu uebertragen`)
  if (!ziel.name.toLowerCase().endsWith('.md')) return befund('ziel_keine_markdown', `"${ziel.name}" ist keine Markdown-Datei`)

  const zielText = await (await provider.getBinary(ziel.itemId)).blob.text()
  const adresse = leseTraegerAdresseAusMarkdown(zielText, parseFrontmatter(zielText).meta)
  if (!adresse.istTraeger) return befund('ziel_ohne_original_url', `"${ziel.name}" hat kein Feld original_url`)
  if (adresse.befund) return befund(`ziel_adresse_${adresse.befund.grund}`, adresse.befund.hinweis)

  const zielRecord = readTranscriptRecord(twins.get(ziel.itemId))
  if (zielRecord) {
    if (body(zielRecord.markdown) === body(quellRecord.markdown)) return { ergebnis: 'schon_umgehaengt' }
    return befund('ziel_hat_transkript', `"${ziel.name}" hat schon ein anderes Transkript — nichts ueberschrieben`)
  }

  const markdown = patchFrontmatter(quellRecord.markdown, {
    moved_from_source_id: quelle.itemId,
    moved_from_source_name: quelle.name,
    moved_at: jetzt(),
  })

  await schreibeVolltextStatus({ provider, fileId: ziel.itemId, status: 'done' })
  try {
    const service = new ShadowTwinService({
      library, userEmail, sourceId: ziel.itemId, sourceName: ziel.name, parentId: ziel.parentId, provider,
    })
    // Der Spiegel folgt unten ausdruecklich (laut statt im Service verschluckt).
    await service.upsertMarkdown({ kind: 'transcript', targetLanguage: '', markdown, skipFilesystemMirror: true })
    if (getShadowTwinConfig(library).persistToFilesystem) {
      await writeArtifact(provider, {
        key: { sourceId: ziel.itemId, kind: 'transcript', targetLanguage: '' },
        sourceName: ziel.name, parentId: ziel.parentId, content: markdown, createFolder: true,
      })
    }
  } catch (fehler) {
    const meldung = fehler instanceof Error ? fehler.message : String(fehler)
    await schreibeVolltextStatus({ provider, fileId: ziel.itemId, status: 'failed', grund: `umhaengen_gescheitert: ${meldung}` })
    throw fehler
  }
  return { ergebnis: 'umgehaengt' }
}
