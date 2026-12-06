import type { StorageConfig } from '@/types/library'
import { FileLogger } from '@/lib/debug/logger'
import crypto from 'crypto'
import { createMediaStore } from '@/lib/media/create-media-store'
import { blobContentType } from '@/lib/media/content-type'
import type { MediaStore } from '@/lib/media/media-store'
import { AzureMediaStore } from '@/lib/media/azure-media-store'
import { getMediaMode } from '@/lib/media/mode'

// Seit Welle O2 in der Medienablage; hier weiter exportiert fuer bestehende Importe.
export { blobContentType }

/**
 * Sanitized Library-ID für Azure Storage-Unterordner
 * Konvertiert Library-ID zu Azure-kompatiblem Ordnernamen
 */
export function sanitizeLibraryId(libraryId: string): string {
  // Nur erlaubte Zeichen: a-z, 0-9, Bindestriche (-)
  // Unterstriche werden zu Bindestrichen konvertiert
  // Sonderzeichen werden entfernt
  // Lowercase
  return libraryId
    .toLowerCase()
    .replace(/_/g, '-') // Unterstriche zu Bindestrichen
    .replace(/[^a-z0-9-]/g, '') // Entferne ungültige Zeichen
    .replace(/-+/g, '-') // Mehrfache Bindestriche zu einem
    .replace(/^-+|-+$/g, '') // Entferne führende/trailing Bindestriche
    .slice(0, 63) // Azure Container Name Limit (auch für Unterordner)
}

/**
 * Berechnet SHA-256 Hash eines Buffers
 * Gibt ersten 16 Zeichen des Hex-Hash zurück (für Dateinamen)
 */
export function calculateImageHash(buffer: Buffer): string {
  const hash = crypto.createHash('sha256').update(buffer).digest('hex')
  return hash.slice(0, 16) // Erste 16 Zeichen für Dateinamen
}

/**
 * Pfade und Adressen der Ingest-Medien (Bilder, PDFs, Texte) einer Library.
 *
 * Der Name ist historisch: Seit Welle O2 schreibt der Dienst ueber die
 * Medienablage (`src/lib/media`). Im Modus `KS_MEDIA_MODE=azure` ist das Azure
 * Blob wie zuvor (gleiche Pfade, gleiche URLs); im Modus `lokal` ein Ordner auf
 * dem Geraet mit relativen Adressen `/api/media/...`.
 *
 * Der Parameter `containerName` der Methoden bleibt fuer die Aufrufer; er muss
 * der eingerichteten Ablage entsprechen (`resolveMediaConfig(...).containerName`).
 */
export class AzureStorageService {
  private readonly store: MediaStore

  /**
   * @param libraryConfig Optional: Library.config — bei gesetztem ingestionStorage.useCustomConfig
   * werden Connection String und Container aus MongoDB verwendet, sonst Prozess-ENV.
   */
  constructor(libraryConfig?: StorageConfig | null) {
    this.store = AzureStorageService.openStore(libraryConfig)
    if (!this.store.isConfigured()) {
      FileLogger.warn('AzureStorageService', 'Medienablage nicht konfiguriert')
    }
  }

  /**
   * Wie vor Welle O2: Ein Connection String, den der Azure-Client nicht annimmt,
   * macht den Dienst "nicht konfiguriert" (mit Fehler im Log), statt zu werfen.
   * Ein fehlender oder unbekannter Modus und Fehler der lokalen Ablage werfen.
   */
  private static openStore(libraryConfig?: StorageConfig | null): MediaStore {
    try {
      return createMediaStore(libraryConfig)
    } catch (error) {
      if (getMediaMode() !== 'azure') throw error
      FileLogger.error('AzureStorageService', 'Fehler beim Initialisieren', error)
      return new AzureMediaStore(null)
    }
  }

  /**
   * Prüft ob die Medienablage konfiguriert ist
   */
  isConfigured(): boolean {
    return this.store.isConfigured()
  }

  /**
   * Prüft ob der Container (bzw. die lokale Ablage) existiert
   * @param containerName Name des Containers
   * @returns true wenn Container existiert, false wenn nicht
   */
  async containerExists(containerName: string): Promise<boolean> {
    if (!this.isConfigured()) return false

    try {
      this.assertContainer(containerName)
      return await this.store.containerExists()
    } catch (error) {
      FileLogger.error('AzureStorageService', 'Fehler beim Prüfen ob Container existiert', error)
      return false
    }
  }

  /** Der Aufrufer nennt den Container; er muss der eingerichteten Ablage entsprechen. */
  private assertContainer(containerName: string): void {
    if (containerName !== this.store.containerName) {
      throw new Error(
        `Container "${containerName}" passt nicht zur eingerichteten Medienablage "${this.store.containerName}"`
      )
    }
  }

  private uploadDir(): string {
    // Wie resolveAzureStorageConfig: UPLOAD_DIR, sonst 'sessions' (alte Struktur)
    return process.env.UPLOAD_DIR || 'sessions'
  }

  /**
   * Generiert Blob-Pfad für ein Bild (alte Struktur für Rückwärtskompatibilität)
   */
  private getBlobPath(libraryId: string, hash: string, extension: string): string {
    if (!this.isConfigured()) throw new Error('Azure Storage nicht konfiguriert')
    const sanitizedLibraryId = sanitizeLibraryId(libraryId)
    const filename = `${hash}.${extension}`
    return `${sanitizedLibraryId}/${this.uploadDir()}/${filename}`
  }

  /**
   * Generiert Blob-Pfad für ein Bild mit Scope (books/sessions) und ownerId (fileId)
   * Neue Struktur: {libraryId}/{scope}/{ownerId}/{hash}.{extension}
   * 
   * WICHTIG: uploadDir wird NICHT verwendet, da der Scope bereits die Unterscheidung macht.
   * Der Scope ersetzt uploadDir für die neue Struktur.
   */
  private getBlobPathWithScope(
    libraryId: string,
    scope: 'books' | 'sessions',
    ownerId: string,
    hash: string,
    extension: string
  ): string {
    if (!this.isConfigured()) throw new Error('Azure Storage nicht konfiguriert')
    const sanitizedLibraryId = sanitizeLibraryId(libraryId)
    const sanitizedOwnerId = sanitizeLibraryId(ownerId) // Verwende sanitizeLibraryId auch für ownerId
    const filename = `${hash}.${extension}`
    // Struktur: {libraryId}/{scope}/{ownerId}/{hash}.{extension}
    // Scope ersetzt uploadDir für die neue Struktur
    return `${sanitizedLibraryId}/${scope}/${sanitizedOwnerId}/${filename}`
  }

  /**
   * Generiert öffentliche Azure Blob URL
   */
  getImageUrl(containerName: string, libraryId: string, hash: string, extension: string): string {
    if (!this.isConfigured()) throw new Error('Azure Storage nicht konfiguriert')
    this.assertContainer(containerName)
    return this.store.getBlobUrl(this.getBlobPath(libraryId, hash, extension))
  }

  /**
   * Prüft ob ein Bild mit gegebenem Hash bereits existiert
   */
  async imageExists(
    containerName: string,
    libraryId: string,
    hash: string,
    extension: string
  ): Promise<boolean> {
    if (!this.isConfigured()) return false

    try {
      this.assertContainer(containerName)
      return await this.store.exists(this.getBlobPath(libraryId, hash, extension))
    } catch (error) {
      FileLogger.error('AzureStorageService', 'Fehler beim Prüfen ob Bild existiert', error)
      return false
    }
  }

  /**
   * Gibt URL für existierendes Bild zurück (falls vorhanden)
   */
  async getImageUrlByHash(
    containerName: string,
    libraryId: string,
    hash: string,
    extension: string
  ): Promise<string | null> {
    if (!this.isConfigured()) return null

    const exists = await this.imageExists(containerName, libraryId, hash, extension)
    if (exists) {
      return this.getImageUrl(containerName, libraryId, hash, extension)
    }
    return null
  }

  /**
   * Lädt ein Bild auf Azure Storage hoch
   * @param containerName Container Name
   * @param libraryId Library ID (wird sanitized für Unterordner)
   * @param hash Hash des Bildes (für Dateinamen)
   * @param extension Dateiendung (z.B. 'jpg', 'png')
   * @param buffer Bild-Daten als Buffer
   * @returns Öffentliche Azure Blob URL
   */
  async uploadImage(
    containerName: string,
    libraryId: string,
    hash: string,
    extension: string,
    buffer: Buffer
  ): Promise<string> {
    if (!this.isConfigured()) {
      throw new Error('Azure Storage nicht konfiguriert')
    }

    try {
      this.assertContainer(containerName)

      const blobPath = this.getBlobPath(libraryId, hash, extension)

      // MIME-Type basierend auf Extension bestimmen
      const contentType = this.getContentType(extension)

      // 1 Jahr Cache für statische Bilder
      await this.store.uploadBuffer(blobPath, buffer, contentType, { cacheControl: 'public, max-age=31536000' })

      const url = this.getImageUrl(containerName, libraryId, hash, extension)
      FileLogger.info('AzureStorageService', 'Bild hochgeladen', {
        libraryId,
        hash,
        extension,
        blobPath,
        url,
      })

      return url
    } catch (error) {
      FileLogger.error('AzureStorageService', 'Fehler beim Upload des Bildes', error)
      throw new Error(
        `Upload fehlgeschlagen: ${error instanceof Error ? error.message : 'Unbekannter Fehler'}`
      )
    }
  }

  /**
   * Generiert öffentliche Azure Blob URL mit Scope
   */
  getImageUrlWithScope(
    containerName: string,
    libraryId: string,
    scope: 'books' | 'sessions',
    ownerId: string,
    hash: string,
    extension: string
  ): string {
    if (!this.isConfigured()) throw new Error('Azure Storage nicht konfiguriert')
    this.assertContainer(containerName)
    return this.store.getBlobUrl(this.getBlobPathWithScope(libraryId, scope, ownerId, hash, extension))
  }

  /**
   * Prüft ob ein Bild mit Scope bereits existiert
   */
  async imageExistsWithScope(
    containerName: string,
    libraryId: string,
    scope: 'books' | 'sessions',
    ownerId: string,
    hash: string,
    extension: string
  ): Promise<boolean> {
    if (!this.isConfigured()) return false

    try {
      this.assertContainer(containerName)
      return await this.store.exists(this.getBlobPathWithScope(libraryId, scope, ownerId, hash, extension))
    } catch (error) {
      FileLogger.error('AzureStorageService', 'Fehler beim Prüfen ob Bild existiert', error)
      return false
    }
  }

  /**
   * Gibt URL für existierendes Bild mit Scope zurück (falls vorhanden)
   */
  async getImageUrlByHashWithScope(
    containerName: string,
    libraryId: string,
    scope: 'books' | 'sessions',
    ownerId: string,
    hash: string,
    extension: string
  ): Promise<string | null> {
    if (!this.isConfigured()) return null

    const exists = await this.imageExistsWithScope(containerName, libraryId, scope, ownerId, hash, extension)
    if (exists) {
      return this.getImageUrlWithScope(containerName, libraryId, scope, ownerId, hash, extension)
    }
    return null
  }

  /**
   * Lädt ein Bild auf Azure Storage hoch mit Scope-Struktur
   * @param containerName Container Name
   * @param libraryId Library ID
   * @param scope 'books' oder 'sessions'
   * @param ownerId fileId oder sessionId
   * @param hash Hash des Bildes
   * @param extension Dateiendung
   * @param buffer Bild-Daten als Buffer
   * @returns Öffentliche Azure Blob URL
   */
  async uploadImageToScope(
    containerName: string,
    libraryId: string,
    scope: 'books' | 'sessions',
    ownerId: string,
    hash: string,
    extension: string,
    buffer: Buffer,
    /** Bekannter MIME-Typ der Datei — gewinnt gegen die Endungs-Tabelle. */
    mimeType?: string
  ): Promise<string> {
    if (!this.isConfigured()) {
      throw new Error('Azure Storage nicht konfiguriert')
    }

    try {
      this.assertContainer(containerName)

      const blobPath = this.getBlobPathWithScope(libraryId, scope, ownerId, hash, extension)

      const contentType = this.getContentType(extension, mimeType)

      // 1 Jahr Cache für statische Bilder
      await this.store.uploadBuffer(blobPath, buffer, contentType, { cacheControl: 'public, max-age=31536000' })

      const url = this.getImageUrlWithScope(containerName, libraryId, scope, ownerId, hash, extension)
      FileLogger.info('AzureStorageService', 'Bild hochgeladen (mit Scope)', {
        libraryId,
        scope,
        ownerId,
        hash,
        extension,
        blobPath,
        url,
      })

      return url
    } catch (error) {
      FileLogger.error('AzureStorageService', 'Fehler beim Upload des Bildes', error)
      throw new Error(
        `Upload fehlgeschlagen: ${error instanceof Error ? error.message : 'Unbekannter Fehler'}`
      )
    }
  }

  /**
   * Löscht alle Bilder für einen Owner (z.B. alle Bilder eines Buchs)
   * @param containerName Container Name
   * @param libraryId Library ID
   * @param scope 'books' oder 'sessions'
   * @param ownerId fileId oder sessionId
   */
  async deleteImagesForOwner(
    containerName: string,
    libraryId: string,
    scope: 'books' | 'sessions',
    ownerId: string
  ): Promise<void> {
    if (!this.isConfigured()) {
      throw new Error('Azure Storage nicht konfiguriert')
    }

    try {
      this.assertContainer(containerName)

      const sanitizedLibraryId = sanitizeLibraryId(libraryId)
      const sanitizedOwnerId = sanitizeLibraryId(ownerId)
      // Struktur: {libraryId}/{scope}/{ownerId}/ (ohne uploadDir)
      const prefix = `${sanitizedLibraryId}/${scope}/${sanitizedOwnerId}/`

      FileLogger.info('AzureStorageService', 'Lösche Bilder für Owner', {
        libraryId,
        scope,
        ownerId,
        prefix,
      })

      const deletedCount = await this.store.deletePrefix(prefix)

      FileLogger.info('AzureStorageService', 'Bilder gelöscht', {
        libraryId,
        scope,
        ownerId,
        deletedCount,
      })
    } catch (error) {
      FileLogger.error('AzureStorageService', 'Fehler beim Löschen der Bilder', error)
      throw new Error(
        `Löschung fehlgeschlagen: ${error instanceof Error ? error.message : 'Unbekannter Fehler'}`
      )
    }
  }

  /**
   * Generiert Blob-Pfad für ein PDF mit Scope (books/sessions) und ownerId (fileId)
   * Struktur: {libraryId}/{scope}/{ownerId}/{originalFilename}
   * 
   * WICHTIG: Verwendet Original-Dateinamen (sanitized), nicht Hash-basiert wie Bilder.
   */
  private getPdfBlobPathWithScope(
    libraryId: string,
    scope: 'books' | 'sessions',
    ownerId: string,
    originalFileName: string
  ): string {
    if (!this.isConfigured()) throw new Error('Azure Storage nicht konfiguriert')
    const sanitizedLibraryId = sanitizeLibraryId(libraryId)
    const sanitizedOwnerId = sanitizeLibraryId(ownerId)
    
    // Sanitize Dateiname: entferne ungültige Zeichen, behalte Erweiterung
    const sanitizedFileName = originalFileName
      .replace(/[^a-zA-Z0-9._-]/g, '_') // Ersetze ungültige Zeichen durch Unterstrich
      .replace(/_{2,}/g, '_') // Mehrfache Unterstriche zu einem
      .replace(/^_+|_+$/g, '') // Entferne führende/trailing Unterstriche
    
    // Struktur: {libraryId}/{scope}/{ownerId}/{originalFilename}
    return `${sanitizedLibraryId}/${scope}/${sanitizedOwnerId}/${sanitizedFileName}`
  }

  /**
   * Generiert öffentliche Azure Blob URL für PDF mit Scope
   */
  getPdfUrlWithScope(
    containerName: string,
    libraryId: string,
    scope: 'books' | 'sessions',
    ownerId: string,
    originalFileName: string
  ): string {
    if (!this.isConfigured()) throw new Error('Azure Storage nicht konfiguriert')
    this.assertContainer(containerName)
    return this.store.getBlobUrl(this.getPdfBlobPathWithScope(libraryId, scope, ownerId, originalFileName))
  }

  /**
   * Prüft ob ein PDF bereits existiert
   */
  async pdfExistsWithScope(
    containerName: string,
    libraryId: string,
    scope: 'books' | 'sessions',
    ownerId: string,
    originalFileName: string
  ): Promise<boolean> {
    if (!this.isConfigured()) return false

    try {
      this.assertContainer(containerName)
      return await this.store.exists(this.getPdfBlobPathWithScope(libraryId, scope, ownerId, originalFileName))
    } catch (error) {
      FileLogger.error('AzureStorageService', 'Fehler beim Prüfen ob PDF existiert', error)
      return false
    }
  }

  /**
   * Lädt ein PDF auf Azure Storage hoch mit Scope-Struktur (Streaming-Variante)
   * Verwendet uploadStream für große Dateien, um Speicher zu sparen
   * @param containerName Container Name
   * @param libraryId Library ID
   * @param scope 'books' oder 'sessions'
   * @param ownerId fileId oder sessionId
   * @param originalFileName Original-Dateiname des PDFs (z.B. "Habermann_Economy.pdf")
   * @param filePath Absoluter Dateipfad zum PDF (für Streaming)
   * @returns Öffentliche Azure Blob URL
   */
  async uploadPdfToScopeFromFile(
    containerName: string,
    libraryId: string,
    scope: 'books' | 'sessions',
    ownerId: string,
    originalFileName: string,
    filePath: string
  ): Promise<string> {
    if (!this.isConfigured()) {
      throw new Error('Azure Storage nicht konfiguriert')
    }

    try {
      this.assertContainer(containerName)

      const blobPath = this.getPdfBlobPathWithScope(libraryId, scope, ownerId, originalFileName)

      // PDF Content-Type
      const contentType = 'application/pdf'

      // Upload via Stream (speicher-effizient für große Dateien), 1 Jahr Cache
      await this.store.uploadFromFile(blobPath, filePath, contentType, { cacheControl: 'public, max-age=31536000' })

      const url = this.getPdfUrlWithScope(containerName, libraryId, scope, ownerId, originalFileName)
      FileLogger.info('AzureStorageService', 'PDF hochgeladen (mit Scope, via Stream)', {
        libraryId,
        scope,
        ownerId,
        originalFileName,
        filePath,
        blobPath,
        url,
      })

      return url
    } catch (error) {
      FileLogger.error('AzureStorageService', 'Fehler beim Upload des PDFs (Stream)', error)
      throw new Error(
        `PDF-Upload fehlgeschlagen: ${error instanceof Error ? error.message : 'Unbekannter Fehler'}`
      )
    }
  }

  /**
   * Lädt ein PDF auf Azure Storage hoch mit Scope-Struktur (Buffer-Variante)
   * Fallback für Provider, die keinen direkten Dateipfad liefern können
   * @param containerName Container Name
   * @param libraryId Library ID
   * @param scope 'books' oder 'sessions'
   * @param ownerId fileId oder sessionId
   * @param originalFileName Original-Dateiname des PDFs (z.B. "Habermann_Economy.pdf")
   * @param buffer PDF-Daten als Buffer
   * @returns Öffentliche Azure Blob URL
   */
  async uploadPdfToScope(
    containerName: string,
    libraryId: string,
    scope: 'books' | 'sessions',
    ownerId: string,
    originalFileName: string,
    buffer: Buffer
  ): Promise<string> {
    if (!this.isConfigured()) {
      throw new Error('Azure Storage nicht konfiguriert')
    }

    try {
      this.assertContainer(containerName)

      const blobPath = this.getPdfBlobPathWithScope(libraryId, scope, ownerId, originalFileName)

      // PDF Content-Type
      const contentType = 'application/pdf'

      await this.store.uploadBuffer(blobPath, buffer, contentType, { cacheControl: 'public, max-age=31536000' })

      const url = this.getPdfUrlWithScope(containerName, libraryId, scope, ownerId, originalFileName)
      FileLogger.info('AzureStorageService', 'PDF hochgeladen (mit Scope)', {
        libraryId,
        scope,
        ownerId,
        originalFileName,
        blobPath,
        url,
        bufferSize: buffer.length,
      })

      return url
    } catch (error) {
      FileLogger.error('AzureStorageService', 'Fehler beim Upload des PDFs', error)
      throw new Error(
        `PDF-Upload fehlgeschlagen: ${error instanceof Error ? error.message : 'Unbekannter Fehler'}`
      )
    }
  }

  /**
   * Laedt ein Textdokument (UTF-8) in den Scope eines Dokuments, unter demselben Pfadschema wie PDFs.
   * Der Inhalt kann sich unter gleichem Namen aendern (korrigiertes Transkript): kurzer Cache statt ein Jahr.
   */
  async uploadTextToScope(
    containerName: string,
    libraryId: string,
    scope: 'books' | 'sessions',
    ownerId: string,
    fileName: string,
    text: string
  ): Promise<string> {
    if (!this.isConfigured()) throw new Error('Azure Storage nicht konfiguriert')
    this.assertContainer(containerName)
    const blobPath = this.getPdfBlobPathWithScope(libraryId, scope, ownerId, fileName)
    try {
      await this.store.uploadBuffer(blobPath, Buffer.from(text, 'utf-8'), 'text/plain; charset=utf-8', {
        cacheControl: 'public, max-age=300',
      })
    } catch (error) {
      FileLogger.error('AzureStorageService', 'Fehler beim Upload des Textdokuments', error)
      throw new Error(`Text-Upload fehlgeschlagen: ${error instanceof Error ? error.message : 'Unbekannter Fehler'}`)
    }
    return this.getPdfUrlWithScope(containerName, libraryId, scope, ownerId, fileName)
  }

  /**
   * Bestimmt Content-Type basierend auf Dateiendung
   */
  private getContentType(extension: string, mimeType?: string): string {
    return blobContentType(extension, mimeType)
  }
}

