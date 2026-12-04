/**
 * @fileoverview Vertrag der Medienablage (Welle O2, ADR 0013).
 *
 * @description
 * Allgemeine Fassung der frueheren Inbox-Schnittstelle (`InboxBlobStore`):
 * reine Blatt-Operationen auf Pfaden der Form `{library}/{bereich}/.../{datei}`.
 * Wer welche Pfade baut, entscheiden die Aufrufer (Ingest-Bilder, PDFs,
 * Website-Bilder, Inbox). Zwei Umsetzungen:
 *
 * - `AzureMediaStore` (Server): Azure Blob, Adressen sind Blob-URLs.
 * - `LocalMediaStore` (Desktop offline): Ordner auf dem Geraet, Adressen sind
 *   relative Pfade `/api/media/...` — unabhaengig von Host und Port.
 *
 * Welche gilt, entscheidet `KS_MEDIA_MODE` (siehe `./mode`, `./create-media-store`).
 *
 * @module media
 */

/** Metadaten einer abgelegten Datei. */
export interface MediaEntry {
  /** Absoluter Pfad in der Ablage (z.B. "my-lib/inbox/alice/page_001.png"). */
  name: string
  size: number
  contentType?: string
  lastModified?: Date
}

/** Ergebnis eines hierarchischen Prefix-Listings. */
export interface MediaListing {
  /** Dateien direkt unter dem Prefix. */
  files: MediaEntry[]
  /** Unterordner (absolute Prefixe, enden auf '/'). */
  folders: string[]
}

/** Optionen beim Ablegen. */
export interface MediaUploadOptions {
  /** HTTP Cache-Control, das beim Ausliefern gilt (Azure: Blob-Header). */
  cacheControl?: string
}

/**
 * Blatt-Operationen der Medienablage. Bewusst KEINE move/rename-Operationen
 * (die Ablage ist content- bzw. eigentuemer-adressiert).
 */
export interface MediaStore {
  /** Name der Ablage: Azure-Container bzw. `lokal`. */
  readonly containerName: string
  isConfigured(): boolean
  containerExists(): Promise<boolean>
  uploadBuffer(path: string, data: Buffer, contentType: string, options?: MediaUploadOptions): Promise<void>
  /** Legt eine Datei vom Dateisystem ab, ohne sie ganz in den Speicher zu laden. */
  uploadFromFile(path: string, filePath: string, contentType: string, options?: MediaUploadOptions): Promise<void>
  /** Wirft, wenn die Datei nicht existiert (kein stiller Fallback). */
  downloadBuffer(path: string): Promise<{ buffer: Buffer; contentType: string }>
  /** Metadaten oder null, wenn die Datei nicht existiert. */
  statBlob(path: string): Promise<MediaEntry | null>
  exists(path: string): Promise<boolean>
  /** Hierarchisches Listing (Trenner '/'): direkte Dateien + Unterordner. */
  listByPrefix(prefix: string): Promise<MediaListing>
  /** Alle Dateien unter dem Prefix, in allen Unterordnern. */
  listFlat(prefix: string): AsyncIterable<MediaEntry>
  deleteBlob(path: string): Promise<void>
  /** Loescht alle Dateien unter dem Prefix; gibt die Anzahl zurueck. */
  deletePrefix(prefix: string): Promise<number>
  /** Adresse, unter der ein Leser die Datei bekommt. */
  getBlobUrl(path: string): string
}
