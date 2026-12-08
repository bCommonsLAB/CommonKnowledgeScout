/**
 * Wechsel der Freigabe (E16, Welle F4): die Twins der Datei.
 *
 * Die Freigabe gilt je Datei; sie steht im Frontmatter des Transkripts und
 * jeder Transformation (Twin-Datei-Contract §3.2c). Der Wechsel schreibt den
 * neuen Wert in ALLE diese Twins (Datenbank und Twin-Datei im `_`-Ordner) und
 * nimmt dabei Adressen heraus, die in der Medienablage geloescht werden
 * (`tote`): Felder wie `coverImageUrl`, Eintraege in Listen und die Adresse an
 * den Fragmenten (`binaryFragments[].url`; die Datei-Kennung bleibt).
 *
 * Erst werden alle Spiegel-Ziele geprueft (Drift-Guard wie bei der Kuration),
 * dann geschrieben: Weicht eine Twin-Datei von der Datenbank ab, bricht der
 * Wechsel ab, bevor ein Twin geaendert ist — sonst stuenden zwei Werte an
 * einer Datei, und jede weitere Verarbeitung scheiterte am Widerspruch.
 */

import 'server-only'
import { parseFrontmatter } from '@/lib/markdown/frontmatter'
import { FREIGABE_FELD, type Freigabe } from '@/lib/freigabe/freigabe'
import { fragmenteOhneToteAdressen, patchOhneToteAdressen, type FragmentMitAdresse } from '@/lib/freigabe/freigabe-wechsel'
import {
  readTranscriptRecord,
  upsertShadowTwinBinaryFragment,
  type MongoBinaryFragment,
  type ShadowTwinArtifactRecord,
  type ShadowTwinDocument,
} from '@/lib/repositories/shadow-twin-repo'
import { checkMirrorAndResolveTarget } from '@/lib/shadow-twin/curation-patch'
import type { CurationArtifactRef } from '@/lib/shadow-twin/curation-plan'
import { getShadowTwinConfig } from '@/lib/shadow-twin/shadow-twin-config'
import { ShadowTwinService } from '@/lib/shadow-twin/store/shadow-twin-service'
import type { StorageProvider } from '@/lib/storage/types'
import type { Library } from '@/types/library'

interface TwinZiel {
  wo: string
  artefakt: CurationArtifactRef
  record: ShadowTwinArtifactRecord
}

/** Transkript und alle Transformationen einer Datei (dieselbe Menge, aus der die Freigabe gelesen wird). */
export function twinZiele(doc: ShadowTwinDocument): TwinZiel[] {
  const ziele: TwinZiel[] = []
  const transkript = readTranscriptRecord(doc)
  if (transkript) ziele.push({ wo: 'Transkript', artefakt: { kind: 'transcript', targetLanguage: '' }, record: transkript })
  for (const [templateName, sprachen] of Object.entries(doc.artifacts?.transformation ?? {})) {
    for (const [targetLanguage, record] of Object.entries(sprachen ?? {})) {
      if (record && typeof record.markdown === 'string') {
        ziele.push({ wo: `Transformation ${templateName}.${targetLanguage}`, artefakt: { kind: 'transformation', targetLanguage, templateName }, record })
      }
    }
  }
  return ziele
}

export interface TwinsGeschrieben {
  /** Geschriebene Twins mit dem Ort ihres Spiegels. */
  twins: Array<{ wo: string; spiegel: string; entfernteFelder: string[] }>
  /** Fragmente, die ihre Adresse verloren haben. */
  fragmente: number
}

/** Schreibt `neu` in alle Twins der Datei und entfernt tote Adressen. Wirft bei Drift, bevor geschrieben wird. */
export async function schreibeFreigabeInTwins(args: {
  library: Library
  userEmail: string
  provider: StorageProvider
  doc: ShadowTwinDocument
  neu: Freigabe
  tote: ReadonlySet<string>
}): Promise<TwinsGeschrieben> {
  const { library, userEmail, provider, doc } = args
  const spiegelAus = !getShadowTwinConfig(library).persistToFilesystem
  const ziele = twinZiele(doc)
  const geprueft = []
  for (const ziel of ziele) {
    const target = await checkMirrorAndResolveTarget({ provider, doc, artifact: ziel.artefakt, mongoMarkdown: ziel.record.markdown })
    geprueft.push({ ziel, target, spiegel: spiegelAus ? 'skipped_disabled' : target.mirror })
  }

  const service = new ShadowTwinService({
    library, userEmail, sourceId: doc.sourceId, sourceName: doc.sourceName, parentId: doc.parentId, provider,
  })
  const ergebnis: TwinsGeschrieben = { twins: [], fragmente: 0 }
  for (const { ziel, target, spiegel } of geprueft) {
    const frontmatter = ziel.record.frontmatter ?? parseFrontmatter(ziel.record.markdown).meta
    const ohneTote = patchOhneToteAdressen(frontmatter, args.tote)
    await service.patchArtifactFrontmatter({
      kind: ziel.artefakt.kind,
      targetLanguage: ziel.artefakt.targetLanguage,
      templateName: ziel.artefakt.templateName,
      patches: { ...ohneTote, [FREIGABE_FELD]: args.neu },
      shadowTwinFolderId: spiegel === 'twin_folder' && target.mirror === 'twin_folder' ? target.shadowTwinFolderId : undefined,
      skipFilesystemMirror: spiegel !== 'twin_folder',
      knownMirrorFile: spiegel === 'twin_folder' && target.mirror === 'twin_folder' ? target.mirrorFile : undefined,
    })
    ergebnis.twins.push({ wo: ziel.wo, spiegel, entfernteFelder: Object.keys(ohneTote) })
  }

  const fragmente = (doc.binaryFragments ?? []).filter(
    (f): f is FragmentMitAdresse => typeof (f as { name?: unknown }).name === 'string',
  )
  for (const fragment of fragmenteOhneToteAdressen(fragmente, args.tote)) {
    await upsertShadowTwinBinaryFragment(library.id, doc.sourceId, fragment as unknown as MongoBinaryFragment)
    ergebnis.fragmente++
  }
  return ergebnis
}
