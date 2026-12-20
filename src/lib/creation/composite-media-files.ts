/**
 * @fileoverview Medien einer Sammeldatei (`_media_files`) als Binaerfragmente
 * an ihren Twin haengen.
 *
 * Die Karten-Markdowns der Commoning-Mustersprache verweisen auf Vorschau- und
 * Kartenbilder in anderen Ordnern (`pdfs-pngs/previews/k1.png`). Der
 * Medien-Vertrag (`docs/contracts/media-lifecycle.md`) erlaubt im Frontmatter
 * nur Dateinamen, die als Nachbar oder als Binaerfragment des Twins
 * auffindbar sind. Deshalb werden die Bilder aus `_media_files` beim
 * Transformieren aufgeloest (Pfad wie bei `_source_files`), in den
 * Blob-Speicher geladen und am Twin der Sammeldatei registriert. Danach
 * sieht das Modell sie in „Verfuegbare Medien“, die Ingestion findet das Cover,
 * der Medien-Reiter zeigt sie — ohne Kopie in der Nextcloud.
 *
 * Bilder, PDFs (Anhaenge fuer `attachments_url`), Audio und Video (daraus
 * rechnet der Ingest `audio_url`); alles andere wird gemeldet, nicht still
 * uebersprungen.
 */

import { FileLogger } from '@/lib/debug/logger'
import { getMediaKindFromName } from '@/lib/media-types'
import { getShadowTwinBinaryFragments } from '@/lib/repositories/shadow-twin-repo'
import { LibraryService } from '@/lib/services/library-service'
import { ShadowTwinService } from '@/lib/shadow-twin/store/shadow-twin-service'
import type { StorageProvider } from '@/lib/storage/types'
import { parseCompositeSourceEntry } from './composite-source-entry'
import { findCompositeSourceItems } from './composite-source-path'
import { originaleDerQuelle } from '@/lib/originale/originale-der-quelle'
import type { OriginalEinstellungen } from '@/lib/originale/originale'

/** Liest `_media_files` aus dem Frontmatter — Array oder JSON-String, sonst leer. */
export function parseCompositeMediaFilesFromMeta(meta: Record<string, unknown>): string[] {
  const raw = meta['_media_files']
  if (Array.isArray(raw)) return raw.filter((v): v is string => typeof v === 'string' && v.length > 0)
  if (typeof raw === 'string' && raw.trim().startsWith('[')) {
    try {
      const parsed: unknown = JSON.parse(raw)
      if (Array.isArray(parsed)) return parsed.filter((v): v is string => typeof v === 'string' && v.length > 0)
    } catch {
      FileLogger.warn('composite-media', '_media_files ist kein gueltiges JSON-Array', { raw })
    }
  }
  return []
}

export interface RegisterCompositeMediaOptions {
  libraryId: string
  userEmail: string
  provider: StorageProvider
  /** Storage-Id, Name und Ordner der Sammeldatei — Ziel-Twin der Fragmente. */
  compositeSourceId: string
  compositeFileName: string
  parentId: string
  /** Eintraege aus `_media_files` (Pfade relativ zur Sammeldatei oder zur Wurzel). */
  mediaFiles: string[]
}

export interface RegisterCompositeMediaResult {
  /** Dateinamen, die jetzt als Fragment am Twin haengen (neu oder schon vorhanden). */
  registered: string[]
  /**
   * Welle Q2: PDF, Audio, Video sind Originale — ohne `original_display: copy` und
   * `original_storage: keep` gehen sie nicht in den Web-Speicher (Bilder folgen
   * der Freigabe, das Cover bleibt, O-Q2). Hier stehen die zurueckgehaltenen.
   */
  zurueckgehalten?: string[]
  /** Eintraege, die nicht gefunden wurden oder weder Bild noch PDF sind. */
  unresolved: string[]
}

/**
 * Loest die Medien-Eintraege auf und registriert Bilder als Fragmente am Twin
 * der Sammeldatei. Ein Fragment gleichen Namens und gleicher Groesse wird nicht
 * erneut hochgeladen.
 */
export async function registerCompositeMediaFragments(
  options: RegisterCompositeMediaOptions,
): Promise<RegisterCompositeMediaResult> {
  const { libraryId, userEmail, provider, compositeSourceId, compositeFileName, parentId, mediaFiles } = options
  const registered: string[] = []
  const unresolved: string[] = []
  const zurueckgehalten: string[] = []
  if (mediaFiles.length === 0) return { registered, unresolved }
  let einstellungen: OriginalEinstellungen | null = null
  let library: Awaited<ReturnType<LibraryService['getLibrary']>> | undefined
  const ladeLibrary = async () => (library ??= await LibraryService.getInstance().getLibrary(userEmail, libraryId))

  const entries = mediaFiles.map(parseCompositeSourceEntry)
  const found = await findCompositeSourceItems(provider, parentId, entries)
  const existing = (await getShadowTwinBinaryFragments(libraryId, compositeSourceId)) ?? []

  let service: ShadowTwinService | null = null
  for (const entry of entries) {
    const item = found.get(entry.raw)
    const kind = item ? getMediaKindFromName(item.name) : 'unknown'
    // Bild, PDF, Audio, Video: alles, was als Fragment eine Blob-Adresse bekommen kann
    // (Audio/Video seit „Webseite als Quelle": daraus rechnet der Ingest audio_url).
    if (!item || (kind !== 'image' && kind !== 'pdf' && kind !== 'audio' && kind !== 'video')) {
      unresolved.push(entry.raw)
      continue
    }
    if (kind !== 'image') {
      // Welle Q2: Original — die EINE Entscheidung (ablage-entscheidung.ts); die Freigabe
      // prueft danach weiter die zentrale Schranke in uploadBinaryFragment.
      einstellungen ??= await originaleDerQuelle({ libraryId, libraryConfig: (await ladeLibrary())?.config, sourceId: compositeSourceId })
      if (!(einstellungen.display.wert === 'copy' && einstellungen.storage.wert === 'keep')) {
        zurueckgehalten.push(item.name)
        continue
      }
    }
    const binary = await provider.getBinary(item.id)
    const buffer = Buffer.from(await binary.blob.arrayBuffer())
    const vorhanden = existing.find((f) => f.name === item.name && f.variant !== 'thumbnail')
    if (vorhanden && vorhanden.size === buffer.length && vorhanden.url) {
      registered.push(item.name)
      continue
    }
    if (!service) {
      service = await ShadowTwinService.create({
        library: await ladeLibrary(),
        userEmail,
        sourceId: compositeSourceId,
        sourceName: compositeFileName,
        parentId,
      })
    }
    await service.uploadBinaryFragment({
      buffer,
      fileName: item.name,
      mimeType:
        binary.mimeType ||
        (kind === 'pdf' ? 'application/pdf' : kind === 'audio' ? 'audio/mpeg' : kind === 'video' ? 'video/mp4' : 'image/png'),
      kind,
      variant: 'original',
    })
    registered.push(item.name)
  }

  FileLogger.info('composite-media', 'Medien der Sammeldatei registriert', {
    libraryId,
    compositeSourceId,
    registered,
    unresolved,
    zurueckgehalten,
  })
  return zurueckgehalten.length > 0 ? { registered, unresolved, zurueckgehalten } : { registered, unresolved }
}
