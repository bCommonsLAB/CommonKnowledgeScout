/**
 * Wechsel der Freigabe (E16, Welle F4): die Lesersicht.
 *
 * Gibt es zur Datei ein Meta-Dokument (sie ist ingestiert), folgt die
 * Lesersicht dem Wechsel in zwei Schritten:
 *
 * 1. Sofort (nur bei „intern"): Medienadressen verlassen `docMetaJson`
 *    (dieselbe Regel wie der Ingest, `entferneAdressen`), `freigabe: intern`
 *    steht dort, die Chunks werden zum Entwurf (`publicationStatus`). Bevor
 *    die Medienablage loescht, zeigt die Lesersicht also keine Adresse mehr,
 *    und Besucher sehen die Datei nicht mehr (F3).
 * 2. Danach ein Ingest-Auftrag aus der juengsten Transformation am Twin
 *    (`enqueueIngestOnlyJob`): Er baut Lesersicht, Text und Chunks nach der
 *    neuen Freigabe neu — bei „intern" mit den einzeln freigegebenen Bildern,
 *    bei „öffentlich" laedt er Cover, Anhaenge, Bilder und Original hoch.
 *
 * Ohne Transformation gibt es keinen Ingest-Auftrag; das Ergebnis sagt es und
 * nennt den naechsten Schritt (neu verarbeiten). Nie still.
 */

import 'server-only'
import type { Freigabe } from '@/lib/freigabe/freigabe'
import { entferneAdressen } from '@/lib/freigabe/interne-veroeffentlichung'
import { enqueueIngestOnlyJob } from '@/lib/external-jobs/enqueue-ingest-job'
import { setChunkPublicationStatus, publicationStatusAus } from '@/lib/repositories/chunk-publication-status'
import { patchDocMetaJson } from '@/lib/repositories/doc-translation-overrides-repo'
import { indexOrtFuer } from '@/lib/repositories/index-ort'
import type { ShadowTwinDocument } from '@/lib/repositories/shadow-twin-repo'
import { getMetaByFileId } from '@/lib/repositories/vector-repo'
import type { Library } from '@/types/library'

export type LesersichtErgebnis =
  | { stand: 'keine'; hinweis: string }
  | {
      stand: 'aktualisiert'
      /** Felder, aus denen Adressen sofort entfernt wurden (nur bei „intern"). */
      entfernteAdressen: string[]
      /** Ingest-Auftrag, der die Lesersicht nach der neuen Freigabe neu baut. */
      ingestJobId?: string
      /** Gesetzt, wenn kein Ingest-Auftrag moeglich war: was zu tun ist. */
      naechsterSchritt?: string
    }

/** Juengste Transformation am Twin (Vorlage und Sprache), `null` ohne Transformation. */
export function juengsteTransformation(doc: ShadowTwinDocument): { template: string; sprache: string } | null {
  let beste: { template: string; sprache: string; updatedAt: string } | null = null
  for (const [template, sprachen] of Object.entries(doc.artifacts?.transformation ?? {})) {
    for (const [sprache, record] of Object.entries(sprachen ?? {})) {
      if (!record?.markdown?.trim()) continue
      const updatedAt = record.updatedAt ?? ''
      if (!beste || updatedAt > beste.updatedAt) beste = { template, sprache, updatedAt }
    }
  }
  return beste ? { template: beste.template, sprache: beste.sprache } : null
}

/** Sofort-Schritt bei „intern": Adressen heraus, Freigabe und Entwurfs-Spiegel setzen. */
async function lesersichtSofortIntern(library: Library, sourceId: string, docMeta: Record<string, unknown>): Promise<string[]> {
  const ort = indexOrtFuer(library)
  const bereinigt = entferneAdressen(docMeta)
  const unset = bereinigt.felder.filter((f) => f !== 'slides.image_url')
  const set: Record<string, unknown> = { freigabe: 'intern' }
  if (bereinigt.felder.includes('slides.image_url')) set.slides = bereinigt.docMeta.slides
  await patchDocMetaJson(ort, sourceId, { set, unset })
  await setChunkPublicationStatus(ort, sourceId, publicationStatusAus({ ...bereinigt.docMeta, freigabe: 'intern' }))
  return bereinigt.felder
}

/** Laesst die Lesersicht der neuen Freigabe folgen (Sofort-Schritt, dann Ingest-Auftrag). */
export async function lesersichtFolgtWechsel(args: {
  library: Library
  userEmail: string
  doc: ShadowTwinDocument
  neu: Freigabe
}): Promise<LesersichtErgebnis> {
  const { library, doc } = args
  const meta = await getMetaByFileId(indexOrtFuer(library), doc.sourceId)
  if (!meta) {
    return { stand: 'keine', hinweis: 'Nicht ingestiert: keine Lesersicht. Der nächste Ingest richtet sich nach der neuen Freigabe.' }
  }
  const docMeta = (meta.docMetaJson ?? {}) as Record<string, unknown>
  const entfernteAdressen = args.neu === 'intern' ? await lesersichtSofortIntern(library, doc.sourceId, docMeta) : []

  const transformation = juengsteTransformation(doc)
  if (!transformation) {
    return {
      stand: 'aktualisiert', entfernteAdressen,
      naechsterSchritt: 'Keine Transformation am Twin: Die Lesersicht folgt erst, wenn die Datei neu transformiert und publiziert wird.',
    }
  }
  const { jobId } = await enqueueIngestOnlyJob({
    libraryId: library.id,
    userEmail: args.userEmail,
    source: { itemId: doc.sourceId, parentId: doc.parentId, name: doc.sourceName },
    template: transformation.template,
    targetLanguage: transformation.sprache,
  })
  return { stand: 'aktualisiert', entfernteAdressen, ingestJobId: jobId }
}
