/**
 * @fileoverview Bild-Persistenz einer internen Datei (E16, Welle F2).
 *
 * @description
 * Zweig von `persistOcrImages` fuer `freigabe: intern`: kein Upload in die
 * Medienablage, weder ueber den ImageProcessor noch ueber den ZIP-Direkt-Upload.
 * - Mit Speicher-Provider (Normalfall seit ADR 0015: Twin-Ordner im Speicher der
 *   Library): Bilder im Twin-Ordner suchen, Fragmente mit Datei-Kennung, Text
 *   mit relativen Pfaden (`interne-bilder.ts`).
 * - Ohne Provider oder mit ZIP-Archiven, die nur fuer den Direkt-Upload
 *   gesammelt wurden (`persistToFilesystem=false`): kein interner Ort. Die
 *   Bilder werden nicht abgelegt — laut im Job-Log und im Datei-Log.
 *
 * @module shadow-twin
 */

import type { StorageProvider } from '@/lib/storage/types'
import { FileLogger } from '@/lib/debug/logger'
import { bufferLog } from '@/lib/external-jobs-log-buffer'
import { findeInterneBilder } from '@/lib/freigabe/interne-bilder'
import type { MediaStorageStrategy } from './media-storage-strategy'
import type { PersistOcrImagesResult, ZipArchiveInput } from './media-persistence-service'

export async function persistOcrImagesIntern(args: {
  libraryId: string
  sourceItemId: string
  markdown: string
  provider?: StorageProvider
  shadowTwinFolderId?: string
  zipArchives?: ZipArchiveInput[]
  jobId?: string
  strategy: MediaStorageStrategy
}): Promise<PersistOcrImagesResult> {
  const { libraryId, sourceItemId, markdown, provider, shadowTwinFolderId, zipArchives, jobId, strategy } = args
  const zipNichtAbgelegt = zipArchives?.length ?? 0
  const ohneOrt = !provider

  if (zipNichtAbgelegt > 0 || ohneOrt) {
    const grund = ohneOrt
      ? 'kein Speicher-Provider, also kein Twin-Ordner'
      : `${zipNichtAbgelegt} ZIP-Archiv(e) nur fuer den Direkt-Upload gesammelt (kein Twin-Ordner)`
    const message = `Interne Datei: Bilder nicht abgelegt (${grund}); nichts in die Medienablage`
    FileLogger.warn('media-persistence-service', message, { libraryId, sourceItemId, zipNichtAbgelegt })
    if (jobId) bufferLog(jobId, { phase: 'media_persist_intern_ohne_ort', message, zipNichtAbgelegt })
  }

  let interneBilder: PersistOcrImagesResult['interneBilder'] = []
  const imageErrors: PersistOcrImagesResult['imageErrors'] = []
  if (provider) {
    const sourceItem = await provider.getItemById(sourceItemId)
    if (!sourceItem) throw new Error(`Interne Bilder: Quelle ${sourceItemId} nicht im Speicher gefunden`)
    const gefunden = await findeInterneBilder({ markdown, provider, sourceItem, shadowTwinFolderId })
    interneBilder = gefunden.bilder
    imageErrors.push(...gefunden.fehler)
  }

  if (jobId) {
    bufferLog(jobId, {
      phase: 'media_persist_completed',
      message: `Interne Datei: ${interneBilder.length} Bild(er) im Twin-Ordner registriert, nichts hochgeladen, ${imageErrors.length} Fehler`,
      mode: strategy.mode,
      freigabe: 'intern',
      imageCount: interneBilder.length,
      imageErrorsCount: imageErrors.length,
    })
  }

  return {
    markdown,
    imageMetadata: [],
    imageMapping: [],
    imageErrors,
    strategy,
    freigabe: 'intern',
    interneBilder,
    diagnostics: {
      hasZip: zipNichtAbgelegt > 0,
      zipArchiveCount: zipNichtAbgelegt,
      ranDirectUpload: false,
      ranImageProcessor: false,
      zipNichtAbgelegt,
      internOhneOrt: ohneOrt,
    },
  }
}
