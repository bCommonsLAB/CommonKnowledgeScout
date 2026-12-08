/**
 * @fileoverview Shadow-Twin Service - Zentrale Orchestrierung für Shadow-Twin Operationen
 *
 * @description
 * Orchestriert Shadow-Twin Operationen über verschiedene Stores (MongoDB, Filesystem/Provider).
 * Entscheidet basierend auf Library-Config, welcher Store verwendet wird und koordiniert Fallbacks.
 * Enthält Domain-Regeln wie "Transformation impliziert Extract".
 *
 * @module shadow-twin/store
 *
 * @exports
 * - ShadowTwinService: Haupt-Service-Klasse
 * - ShadowTwinServiceOptions: Optionen für Service-Erstellung
 */

import { bildAblageDerLibrary, bildAnWebInstanzLaden } from '@/lib/media/bild-ablage-der-library'
import { verlangeMedienablageDieserInstanz } from '@/lib/media/medienablage-der-library'
import type { Library } from '@/types/library'
import type { StorageProvider } from '@/lib/storage/types'
import type { ArtifactKey, ArtifactKind } from '@/lib/shadow-twin/artifact-types'
import type {
  ShadowTwinStore,
  ArtifactMarkdownResult,
  UpsertArtifactResult,
  BinaryFragment,
} from './shadow-twin-store'
import { MongoShadowTwinStore } from './mongo-shadow-twin-store'
import { ProviderShadowTwinStore } from './provider-shadow-twin-store'
import { getShadowTwinConfig } from '@/lib/shadow-twin/shadow-twin-config'
import { getServerProvider } from '@/lib/storage/server-provider'
import { upsertShadowTwinBinaryFragment } from '@/lib/repositories/shadow-twin-repo'
import { isMongoShadowTwinId, parseMongoShadowTwinId } from '@/lib/shadow-twin/mongo-shadow-twin-id'
import { AzureStorageService, calculateImageHash } from '@/lib/services/azure-storage-service'
import { resolveMediaConfig } from '@/lib/media/create-media-store'
import { FileLogger } from '@/lib/debug/logger'
import { matchBinaryFragmentByLookupName } from '@/lib/shadow-twin/binary-fragment-lookup'
import { isAbsoluteLoopbackMediaUrl } from '@/lib/storage/non-portable-media-url'
import { parseSecretaryMarkdownStrict } from '@/lib/secretary/response-parser'
import { FreigabeFehler } from '@/lib/freigabe/freigabe'
import { darfBildInMedienablage, FREIGEGEBENE_BILDER_FELD, type MedienFreigabe } from '@/lib/freigabe/freigegebene-bilder'
import { medienFreigabeDerQuelle } from '@/lib/freigabe/freigabe-start'
import path from 'path'

export interface ShadowTwinServiceOptions {
  library: Library | null | undefined
  userEmail: string
  sourceId: string
  sourceName: string
  parentId: string
  /**
   * Optional: Bereits erstellter Provider (zur Wiederverwendung).
   * Wenn nicht angegeben, wird ein neuer Provider erstellt.
   */
  provider?: StorageProvider
}

export interface ExistsOptions {
  kind: ArtifactKind
  targetLanguage: string
  templateName?: string
  /**
   * Wenn true, wird auch geprüft, ob ein "Superset"-Artefakt existiert.
   * Beispiel: Bei kind='transcript' wird auch nach Transformationen gesucht.
   */
  includeSupersets?: boolean
}

export interface GetMarkdownOptions {
  kind: ArtifactKind
  targetLanguage: string
  templateName?: string
}

export interface UpsertMarkdownOptions {
  kind: ArtifactKind
  targetLanguage: string
  templateName?: string
  markdown: string
  binaryFragments?: BinaryFragment[]
  /** Optional: Shadow-Twin-Ordner-ID für Filesystem-Write. Wenn gesetzt, wird ins Verzeichnis geschrieben statt neben die Quelle. */
  shadowTwinFolderId?: string
  /**
   * Unterdrückt den Filesystem-Spiegel-Write trotz persistToFilesystem.
   * Für Aufrufer, die KEIN gültiges Spiegel-Ziel haben (kein `_`-Ordner,
   * Alt-Form-Sidecar) — sonst entstünde eine Datei neben der Quelle,
   * die der Contract verbietet (Twin-Datei-Contract §2).
   */
  skipFilesystemMirror?: boolean
  /**
   * Bereits aufgelöste Spiegel-Datei (Testsession §2.2): Der Provider-Store
   * überspringt dann seine eigene resolveArtifact-Suche. `null` = aufgelöst,
   * keine vorhanden (Neuanlage); `undefined` = nicht aufgelöst.
   */
  knownMirrorFile?: { fileId: string; fileName: string } | null
}

export interface ResolveSavedItemIdOptions {
  expectedKind: ArtifactKind
  targetLanguage: string
  templateName?: string
}

/**
 * Optionen für Binary-Fragment-Upload
 */
export interface UploadBinaryFragmentOptions {
  /** Buffer mit den Binärdaten */
  buffer: Buffer
  /** Dateiname (z.B. "cover_generated_2026-01-27.png") */
  fileName: string
  /** MIME-Type (z.B. "image/png") */
  mimeType: string
  /** Art des Fragments (`pdf`: Dokument-Anhang einer Sammeldatei) */
  kind: 'image' | 'audio' | 'video' | 'pdf'
  /** Variante des Fragments (siehe BinaryFragmentVariant in shadow-twin-store.ts) */
  variant?: 'original' | 'thumbnail' | 'preview' | 'page-render'
  /** Hash des Original-Fragments (für Thumbnails/Previews) */
  sourceHash?: string
  /** Optional: Seitennummer (1-basiert) - relevant bei variant='page-render' */
  pageNumber?: number
}

/**
 * Ergebnis eines Binary-Fragment-Uploads
 */
export interface UploadBinaryFragmentResult extends BinaryFragment {
  /** Aufgelöste URL (Azure oder Storage-API) */
  resolvedUrl: string
}

/**
 * Shadow-Twin Service - Zentrale Orchestrierung.
 */
export class ShadowTwinService {
  private readonly config: ReturnType<typeof getShadowTwinConfig>
  private readonly primaryStore: ShadowTwinStore
  private readonly fallbackStore: ShadowTwinStore | null
  /** E16/F2, F3: Freigabe der Quelle samt freigegebener Bilder, je Service einmal gelesen (Waechter der Medienablage). */
  private medienFreigabe: Promise<MedienFreigabe> | null = null

  constructor(private readonly options: ShadowTwinServiceOptions) {
    this.config = getShadowTwinConfig(options.library)

    // Primary Store erstellen
    if (this.config.primaryStore === 'mongo') {
      if (!options.library) {
        throw new Error('Library ist erforderlich für MongoDB Store')
      }
      this.primaryStore = new MongoShadowTwinStore(
        options.library.id,
        options.userEmail,
        options.sourceName,
        options.parentId
      )
    } else {
      // Filesystem/Provider Store
      if (!options.provider) {
        throw new Error('Provider ist erforderlich für Filesystem Store')
      }
      this.primaryStore = new ProviderShadowTwinStore(
        options.provider,
        options.sourceName,
        options.parentId
      )
    }

    // Filesystem-Store: Für persistToFilesystem (Write) und/oder allowFilesystemFallback (Read).
    // persistToFilesystem: Shadow-Twins zusätzlich ins Filesystem schreiben bei jedem Speichern.
    // allowFilesystemFallback: Aus Filesystem lesen, wenn Mongo-Eintrag fehlt (nur in Ausnahmefällen).
    // Beide nutzen dieselbe ProviderShadowTwinStore-Instanz, werden aber getrennt gesteuert.
    const needsFilesystemStore =
      this.config.primaryStore === 'mongo' &&
      options.provider &&
      (this.config.persistToFilesystem || this.config.allowFilesystemFallback)
    if (needsFilesystemStore && options.provider) {
      this.fallbackStore = new ProviderShadowTwinStore(
        options.provider,
        options.sourceName,
        options.parentId
      )
    } else {
      this.fallbackStore = null
    }
  }

  /**
   * Prüft, ob ein Artefakt existiert.
   *
   * @param opts Existenz-Optionen
   * @returns true wenn das Artefakt existiert, sonst false
   */
  async exists(opts: ExistsOptions): Promise<boolean> {
    const key: ArtifactKey = {
      sourceId: this.options.sourceId,
      kind: opts.kind,
      targetLanguage: opts.targetLanguage,
      templateName: opts.templateName,
    }

    // 1. Prüfe Primary Store
    const existsInPrimary = await this.primaryStore.existsArtifact(key)
    if (existsInPrimary) return true

    // 2. Domain-Regel: Transformation impliziert Extract
    // Wenn wir nach Transcript suchen und includeSupersets=true,
    // prüfe auch Transformationen (die fachlich Transcript enthalten).
    if (opts.kind === 'transcript' && opts.includeSupersets && opts.templateName) {
      const transformationKey: ArtifactKey = {
        sourceId: this.options.sourceId,
        kind: 'transformation',
        targetLanguage: opts.targetLanguage,
        templateName: opts.templateName,
      }
      const transformationExists = await this.primaryStore.existsArtifact(transformationKey)
      if (transformationExists) return true
    }

    // 3. Fallback Store (nur wenn allowFilesystemFallback=true – Lesen aus FS bei fehlendem Mongo-Eintrag)
    if (this.config.allowFilesystemFallback && this.fallbackStore) {
      const existsInFallback = await this.fallbackStore.existsArtifact(key)
      if (existsInFallback) return true

      // Auch Superset-Check im Fallback
      if (opts.kind === 'transcript' && opts.includeSupersets && opts.templateName) {
        const transformationKey: ArtifactKey = {
          sourceId: this.options.sourceId,
          kind: 'transformation',
          targetLanguage: opts.targetLanguage,
          templateName: opts.templateName,
        }
        const transformationExists = await this.fallbackStore.existsArtifact(transformationKey)
        if (transformationExists) return true
      }
    }

    return false
  }

  /**
   * Lädt ein Markdown-Artefakt.
   *
   * @param opts Markdown-Optionen
   * @returns Artefakt-Daten oder null wenn nicht gefunden
   */
  async getMarkdown(opts: GetMarkdownOptions): Promise<ArtifactMarkdownResult | null> {
    const key: ArtifactKey = {
      sourceId: this.options.sourceId,
      kind: opts.kind,
      targetLanguage: opts.targetLanguage,
      templateName: opts.templateName,
    }

    // 1. Primary Store
    const result = await this.primaryStore.getArtifactMarkdown(key)
    if (result) return result

    // 2. Fallback Store (nur wenn allowFilesystemFallback=true – Lesen aus FS bei fehlendem Mongo-Eintrag)
    if (this.config.allowFilesystemFallback && this.fallbackStore) {
      const fallbackResult = await this.fallbackStore.getArtifactMarkdown(key)
      if (fallbackResult) {
        // Lazy Reconstruction: Artefakt im Storage gefunden, aber nicht in MongoDB.
        // Await: Muss abgeschlossen sein bevor die Response gesendet wird,
        // da Next.js fire-and-forget Promises nach Response-Ende abbricht.
        if (this.config.primaryStore === 'mongo' && this.options.library) {
          try {
            await this.lazyReconstructToMongo(key, fallbackResult.markdown)
          } catch (err) {
            FileLogger.warn('ShadowTwinService', 'Lazy Reconstruction fehlgeschlagen (nicht kritisch)', {
              sourceId: this.options.sourceId, kind: key.kind,
              error: err instanceof Error ? err.message : String(err),
            })
          }
        }
        return fallbackResult
      }
    }

    return null
  }

  /**
   * Schreibt ein einzelnes Artefakt im Hintergrund in MongoDB nach.
   * Wird getriggert wenn der Filesystem-Fallback ein Artefakt findet,
   * das in MongoDB fehlt.
   */
  private async lazyReconstructToMongo(key: ArtifactKey, markdown: string): Promise<void> {
    const { upsertShadowTwinArtifact } = await import('@/lib/repositories/shadow-twin-repo')
    const library = this.options.library
    if (!library) return

    await upsertShadowTwinArtifact({
      libraryId: library.id,
      userEmail: this.options.userEmail,
      sourceId: this.options.sourceId,
      sourceName: this.options.sourceName,
      parentId: this.options.parentId,
      artifactKey: key,
      markdown,
    })

    FileLogger.info('ShadowTwinService', 'Lazy Reconstruction: Artefakt in MongoDB nachgefuehrt', {
      sourceId: this.options.sourceId, kind: key.kind,
      lang: key.targetLanguage, template: key.templateName,
    })
  }

  /**
   * Speichert oder aktualisiert ein Markdown-Artefakt.
   *
   * @param opts Upsert-Optionen
   * @returns Ergebnis mit ID und Name des gespeicherten Artefakts
   */
  async upsertMarkdown(opts: UpsertMarkdownOptions): Promise<UpsertArtifactResult> {
    // Domain-Regel: Leere Artefakte sind fast immer ein Fehler (z.B. Audio-Transkript leer).
    // Wir werfen hier absichtlich früh, damit Jobs/Tests nicht "completed" werden,
    // obwohl nichts Nutzbares gespeichert wurde.
    if (typeof opts.markdown !== 'string' || opts.markdown.trim().length === 0) {
      const template = opts.templateName ? `, template=${opts.templateName}` : ''
      throw new Error(
        `ShadowTwin: Leeres Markdown darf nicht gespeichert werden (kind=${opts.kind}, lang=${opts.targetLanguage}${template}, source=${this.options.sourceName})`
      )
    }

    const key: ArtifactKey = {
      sourceId: this.options.sourceId,
      kind: opts.kind,
      targetLanguage: opts.targetLanguage,
      templateName: opts.templateName,
    }

    const context = {
      libraryId: this.options.library?.id || '',
      userEmail: this.options.userEmail,
      sourceName: this.options.sourceName,
      parentId: this.options.parentId,
    }

    // 1. Primary Store speichern
    const result = await this.primaryStore.upsertArtifact(key, opts.markdown, opts.binaryFragments, context)

    // 2. Wenn persistToFilesystem=true, auch im Filesystem speichern (im Shadow-Twin-Ordner)
    if (this.config.persistToFilesystem && this.config.primaryStore === 'mongo' && this.fallbackStore && !opts.skipFilesystemMirror) {
      try {
        // WICHTIG: shadowTwinFolderId als Ziel-Parent, sonst landet die Datei neben der Quelle statt im Ordner
        const fsContext = opts.shadowTwinFolderId
          ? { ...context, parentId: opts.shadowTwinFolderId }
          : context
        await this.fallbackStore.upsertArtifact(key, opts.markdown, opts.binaryFragments, {
          ...fsContext,
          // Testsession §2.2: bereits aufgelöstes Spiegel-Ziel durchreichen —
          // der Provider-Store spart sich dann die erneute Storage-Suche.
          knownMirrorFile: opts.knownMirrorFile,
        })
      } catch {
        // Fehler beim Filesystem-Write nicht kritisch, wenn Primary erfolgreich war
        // Logging könnte hier sinnvoll sein
      }
    }

    return result
  }

  /**
   * Lädt alle Binary-Fragmente für die Quelle.
   *
   * @returns Array von Binary-Fragmenten oder null wenn nicht gefunden
   */
  async getBinaryFragments(): Promise<BinaryFragment[] | null> {
    // 1. Primary Store
    const fragments = await this.primaryStore.getBinaryFragments(this.options.sourceId)
    if (fragments) return fragments

    // 2. Fallback Store (nur wenn allowFilesystemFallback=true)
    if (this.config.allowFilesystemFallback && this.fallbackStore) {
      const fallbackFragments = await this.fallbackStore.getBinaryFragments(this.options.sourceId)
      if (fallbackFragments) return fallbackFragments
    }

    return null
  }

  /**
   * Löst die URL eines Binary-Fragments nach Namen auf.
   * 
   * Diese Methode kapselt die Storage-Abstraktion:
   * - Wenn Azure-URL vorhanden → direkt verwenden
   * - Wenn nur fileId vorhanden → Storage-API-URL generieren
   * 
   * @param fragmentName Name des Fragments (z.B. "cover_generated_2026-01-20_12-20-43.png")
   * @returns URL zum Fragment oder null wenn nicht gefunden
   */
  async resolveBinaryFragmentUrl(fragmentName: string): Promise<string | null> {
    const fragments = await this.getBinaryFragments()
    if (!fragments) return null

    // name, originalName oder übliche Hash-Dateinamen aus dem Transkript (hash.jpeg ↔ img-0.jpeg)
    const fragment = matchBinaryFragmentByLookupName(fragments, fragmentName)
    if (!fragment) return null

    // 1. Bevorzugt: Azure Blob Storage URL (oder andere öffentliche URL).
    // Persistierte Dev-Proxy-URLs (localhost) würden in Production brechen → ignorieren.
    if (fragment.url && !isAbsoluteLoopbackMediaUrl(fragment.url)) {
      return fragment.url
    }

    // 2. Fallback: Dateisystem-Referenz → provider-agnostische Streaming-URL
    if (fragment.fileId && this.options.library?.id) {
      const libraryId = this.options.library.id
      return `/api/storage/streaming-url?libraryId=${encodeURIComponent(libraryId)}&fileId=${encodeURIComponent(fragment.fileId)}`
    }

    return null
  }

  /**
   * Löst alle Binary-Fragmente mit ihren URLs auf.
   * 
   * Gibt alle Fragmente mit aufgelösten URLs zurück (Azure oder Storage-API).
   * 
   * @returns Array von Fragmenten mit aufgelösten URLs
   */
  async resolveAllBinaryFragmentUrls(): Promise<Array<BinaryFragment & { resolvedUrl?: string }>> {
    const fragments = await this.getBinaryFragments()
    if (!fragments) return []

    const libraryId = this.options.library?.id

    return fragments.map(fragment => {
      let resolvedUrl: string | undefined

      // 1. Bevorzugt: Azure Blob Storage URL; keine Loopback-Absolut-URLs aus Dev.
      if (fragment.url && !isAbsoluteLoopbackMediaUrl(fragment.url)) {
        resolvedUrl = fragment.url
      }
      // 2. Fallback: Dateisystem-Referenz → provider-agnostische Streaming-URL
      else if (fragment.fileId && libraryId) {
        resolvedUrl = `/api/storage/streaming-url?libraryId=${encodeURIComponent(libraryId)}&fileId=${encodeURIComponent(fragment.fileId)}`
      }

      return {
        ...fragment,
        resolvedUrl,
      }
    })
  }

  /**
   * Lädt ein Binary-Fragment hoch (z.B. Cover-Bild).
   * 
   * Verwendet automatisch den korrekten Storage basierend auf der Konfiguration:
   * - MongoDB-Modus: Upload nach Azure, Fragment in MongoDB speichern
   * - Filesystem-Modus: Upload via Provider, Storage-API-URL generieren
   * 
   * @param opts Upload-Optionen mit Buffer, Dateiname, MIME-Type und Kind
   * @returns Fragment mit aufgelöster URL
   */
  async uploadBinaryFragment(opts: UploadBinaryFragmentOptions): Promise<UploadBinaryFragmentResult> {
    // Welle J Nachzug 3: pageNumber stand im Typ, wurde aber nie gespeichert — die
    // Nachregistrierung (reconstructPageImages) lieferte Seitenbilder ohne Seitennummer,
    // Cover und page_num-Aufloesung fanden deshalb nichts (Befund 11.10.2026).
    const { buffer, fileName, mimeType, kind, variant, sourceHash, pageNumber } = opts

    // Ermittle Extension aus Dateiname
    const extension = path.extname(fileName).toLowerCase().slice(1) || 'jpg'

    // Berechne Hash für Deduplizierung
    const hash = calculateImageHash(buffer)
    const size = buffer.length
    const createdAt = new Date().toISOString()

    // MongoDB-Modus: Upload nach Azure
    if (this.config.primaryStore === 'mongo') {
      const libCfg = this.options.library?.config
      const azureConfig = resolveMediaConfig(libCfg)
      if (!azureConfig) {
        throw new Error('Azure Storage nicht konfiguriert für MongoDB-Modus')
      }

      const azureStorage = new AzureStorageService(libCfg)
      if (!azureStorage.isConfigured()) {
        throw new Error('Azure Storage Service nicht konfiguriert')
      }

      const libraryId = this.options.library?.id
      if (!libraryId) {
        throw new Error('Library-ID erforderlich für Azure-Upload')
      }

      // E16/F2, F3: Waechter, die letzte Sperre — zu einer internen Datei geht nichts in
      // die Medienablage, ausser einem einzeln freigegebenen Bild (`freigegebene_bilder`).
      // Extraktion, Transformation und Ingest halten interne Dateien selbst heraus; wer
      // hier ankommt, wuerde eine interne Datei veroeffentlichen. Laut statt still.
      this.medienFreigabe ??= medienFreigabeDerQuelle({ libraryId, libraryConfig: libCfg, sourceId: this.options.sourceId })
      const medien = await this.medienFreigabe
      if (!(kind === 'image' ? darfBildInMedienablage(medien, fileName) : medien.freigabe === 'oeffentlich')) {
        throw new FreigabeFehler(
          `„${fileName}“ gehört zu einer internen Datei („${this.options.sourceName}“) und geht nicht in die Medienablage (E16). ` +
            `Ein Bild geht nur, wenn sein Name in ${FREIGEGEBENE_BILDER_FELD} steht.`,
        )
      }

      // H4b-2: Fuer eine verbundene Library geht ein Bild in die Medienablage der Web-Instanz
      // (`medien.bildHochladen`, den Pfad setzt sie); alles andere bleibt laut gesperrt, weil die
      // Ablage dieses Geraets sonst niemand erreicht. Fuer Libraries dieser Instanz wie bisher.
      const ablage = await bildAblageDerLibrary(libraryId)
      let azureUrl: string
      if (ablage.art === 'web-instanz') {
        if (kind !== 'image') await verlangeMedienablageDieserInstanz(libraryId, `„${fileName}“ in die Medienablage laden`)
        azureUrl = await bildAnWebInstanzLaden(ablage.ort, {
          quelle: this.options.sourceId, bereich: 'books', endung: extension, mimeType, inhalt: buffer, name: fileName,
        })
      } else {
        // Prüfe ob Container existiert
        const containerExists = await azureStorage.containerExists(azureConfig.containerName)
        if (!containerExists) {
          throw new Error(`Azure Container '${azureConfig.containerName}' existiert nicht`)
        }

        // Scope basierend auf Kind (Bilder gehen zu 'books')
        const scope: 'books' | 'sessions' = 'books'

        // Prüfe ob Bild bereits existiert (Deduplizierung)
        const existingUrl = await azureStorage.getImageUrlByHashWithScope(
          azureConfig.containerName,
          libraryId,
          scope,
          this.options.sourceId,
          hash,
          extension
        )

        if (existingUrl) {
          // Bild existiert bereits, verwende vorhandene URL
          azureUrl = existingUrl
          FileLogger.info('shadow-twin-service', 'Binary-Fragment existiert bereits in Azure', {
            fileName,
            hash,
            azureUrl,
          })
        } else {
          // Upload nach Azure
          azureUrl = await azureStorage.uploadImageToScope(
            azureConfig.containerName,
            libraryId,
            scope,
            this.options.sourceId,
            hash,
            extension,
            buffer,
            // Content-Type aus dem uebergebenen MIME-Typ — PDFs bekamen sonst
            // das Bild-Etikett der Endungs-Tabelle (Befund 23.09.2026).
            mimeType
          )
          FileLogger.info('shadow-twin-service', 'Binary-Fragment nach Azure hochgeladen', {
            fileName,
            hash,
            azureUrl,
            size,
          })
        }
      }

      // Fragment mit Azure-URL erstellen (inkl. variant für Thumbnail-Unterscheidung)
      const fragment: UploadBinaryFragmentResult = {
        name: fileName,
        url: azureUrl,
        hash,
        mimeType,
        size,
        kind,
        variant,
        sourceHash,
        ...(typeof pageNumber === 'number' ? { pageNumber } : {}),
        resolvedUrl: azureUrl,
      }

      // In MongoDB speichern (inkl. variant und sourceHash für Thumbnail-Zuordnung)
      await upsertShadowTwinBinaryFragment(libraryId, this.options.sourceId, {
        name: fileName,
        url: azureUrl,
        hash,
        mimeType,
        size,
        kind,
        createdAt,
        variant,
        sourceHash,
        ...(typeof pageNumber === 'number' ? { pageNumber } : {}),
      })

      return fragment
    }

    // Filesystem-Modus: Upload via Provider
    if (!this.options.provider) {
      throw new Error('Provider erforderlich für Filesystem-Upload')
    }

    // Ermittle Shadow-Twin-Verzeichnis (Unterstrich-Prefix, Obsidian-kompatibel)
    const { findShadowTwinFolder, generateShadowTwinFolderName } = await import('@/lib/storage/shadow-twin')
    const parentItem = await this.options.provider.getItemById(this.options.parentId)
    if (!parentItem) {
      throw new Error('Parent-Ordner nicht gefunden')
    }

    // Suche existierendes Verzeichnis (prüft Unterstrich- und Legacy-Punkt-Format)
    let shadowTwinFolder = await findShadowTwinFolder(
      this.options.parentId,
      this.options.sourceName,
      this.options.provider
    )

    if (!shadowTwinFolder) {
      // Erstelle Shadow-Twin-Verzeichnis mit Unterstrich-Prefix
      const folderName = generateShadowTwinFolderName(this.options.sourceName)
      shadowTwinFolder = await this.options.provider.createFolder(this.options.parentId, folderName)
    }

    // Erstelle File-Objekt für Upload
    const blob = new Blob([buffer], { type: mimeType })
    const file = new File([blob], fileName, { type: mimeType })

    // Upload via Provider
    const uploadedItem = await this.options.provider.uploadFile(shadowTwinFolder.id, file)

    // Provider hat Upload durchgeführt → aufgelöste Streaming-URL verwenden
    const libraryId = this.options.library?.id || ''
    const resolvedUrl = await this.options.provider.getStreamingUrl(uploadedItem.id)
      || `/api/storage/streaming-url?libraryId=${encodeURIComponent(libraryId)}&fileId=${encodeURIComponent(uploadedItem.id)}`

    FileLogger.info('shadow-twin-service', 'Binary-Fragment ins Dateisystem hochgeladen', {
      fileName,
      fileId: uploadedItem.id,
      resolvedUrl,
    })

    return {
      name: fileName,
      fileId: uploadedItem.id,
      hash,
      mimeType,
      size,
      kind,
      resolvedUrl,
    }
  }

  /**
   * Löst eine savedItemId für den Contract auf.
   * Prüft, ob ein Artefakt des erwarteten Typs existiert und gibt eine gültige ID zurück.
   *
   * @param opts Contract-Optionen
   * @returns savedItemId oder null wenn nicht gefunden
   */
  async resolveSavedItemIdForContract(opts: ResolveSavedItemIdOptions): Promise<string | null> {
    const key: ArtifactKey = {
      sourceId: this.options.sourceId,
      kind: opts.expectedKind,
      targetLanguage: opts.targetLanguage,
      templateName: opts.templateName,
    }

    // 1. Prüfe Primary Store
    const primaryResult = await this.primaryStore.getArtifactMarkdown(key)
    if (primaryResult) {
      // Validierung: Prüfe, ob die ID zum erwarteten Typ passt
      if (this.validateSavedItemId(primaryResult.id, opts.expectedKind, opts.templateName)) {
        return primaryResult.id
      }
    }

    // 2. Fallback Store (nur wenn allowFilesystemFallback=true)
    if (this.config.allowFilesystemFallback && this.fallbackStore) {
      const fallbackResult = await this.fallbackStore.getArtifactMarkdown(key)
      if (fallbackResult) {
        if (this.validateSavedItemId(fallbackResult.id, opts.expectedKind, opts.templateName)) {
          return fallbackResult.id
        }
      }
    }

    return null
  }

  /**
   * Validiert, ob eine savedItemId zum erwarteten Artefakt-Typ passt.
   */
  private validateSavedItemId(
    id: string,
    expectedKind: ArtifactKind,
    expectedTemplateName?: string
  ): boolean {
    // MongoDB-IDs direkt validieren
    if (isMongoShadowTwinId(id)) {
      const parsed = parseMongoShadowTwinId(id)
      if (!parsed) return false

      const isExpectedKind = parsed.kind === expectedKind
      const isExpectedTemplate =
        expectedKind === 'transformation'
          ? !expectedTemplateName ||
            !parsed.templateName ||
            parsed.templateName.toLowerCase() === expectedTemplateName.toLowerCase()
          : true

      return isExpectedKind && isExpectedTemplate
    }

    // Provider-IDs: Validierung erfolgt über Dateinamen (wird in getMarkdown gemacht)
    // Hier akzeptieren wir sie erstmal, detaillierte Validierung sollte über Provider erfolgen
    return true
  }

  /**
   * Patcht das Frontmatter eines existierenden Artefakts.
   * 
   * Lädt das Markdown, patcht das Frontmatter mit den übergebenen Werten,
   * und speichert es wieder. Funktioniert für MongoDB und Filesystem.
   * 
   * WICHTIG: Wenn templateName nicht angegeben wird, wird es automatisch
   * aus dem existierenden Artefakt ermittelt (für Transformationen).
   * 
   * @param opts Optionen mit kind, targetLanguage, templateName und patches
   * @returns Aktualisiertes Markdown und Ergebnis-Informationen
   */
  async patchArtifactFrontmatter(opts: {
    kind: ArtifactKind
    targetLanguage: string
    templateName?: string
    patches: Record<string, unknown>
    /** Spiegel-Ziel (`_`-Ordner) für den Filesystem-Write — siehe UpsertMarkdownOptions. */
    shadowTwinFolderId?: string
    /** Spiegel-Write unterdrücken (kein gültiges Ziel) — siehe UpsertMarkdownOptions. */
    skipFilesystemMirror?: boolean
    /** Bereits aufgelöste Spiegel-Datei — siehe UpsertMarkdownOptions. */
    knownMirrorFile?: { fileId: string; fileName: string } | null
  }): Promise<{ markdown: string; id: string }> {
    const { kind, targetLanguage, patches } = opts
    let { templateName } = opts

    // 1. Lade existierendes Artefakt
    // getMarkdown() kann Transformationen auch ohne templateName finden
    const existing = await this.getMarkdown({ kind, targetLanguage, templateName })
    if (!existing) {
      throw new Error(`Artefakt nicht gefunden: kind=${kind}, lang=${targetLanguage}, template=${templateName}`)
    }

    // 2. Für Transformationen ist templateName PFLICHT (deterministische Architektur)
    // Der Caller MUSS templateName liefern - wir raten nicht!
    // Einzige Ausnahme: Wenn das Artefakt gefunden wurde UND die ID das templateName enthält,
    // können wir es als Validierung/Korrektur verwenden.
    if (kind === 'transformation') {
      // MediaTab/Upload senden templateName manchmal nicht (Props ohne template_used).
      // Das gespeicherte Artefakt enthält template_used — das ist kanonisch und deterministisch.
      if (!templateName && existing.markdown) {
        try {
          const { meta } = parseSecretaryMarkdownStrict(existing.markdown)
          const fromFm = meta.template_used
          if (typeof fromFm === 'string' && fromFm.trim()) {
            templateName = fromFm.trim()
            FileLogger.debug('shadow-twin-service', 'templateName aus Artefakt-Frontmatter (template_used)', {
              sourceId: this.options.sourceId,
              templateName,
            })
          }
        } catch {
          /* Strict-Parse optional fehlgeschlagen — Mongo-ID-Fallback folgt unten */
        }
      }

      if (!templateName) {
        // Versuche templateName aus der gefundenen ID zu extrahieren (als letzter Ausweg)
        if (isMongoShadowTwinId(existing.id)) {
          const parsed = parseMongoShadowTwinId(existing.id)
          if (parsed?.templateName) {
            templateName = parsed.templateName
            FileLogger.warn('shadow-twin-service', 'templateName aus ID extrahiert - Caller sollte templateName liefern', {
              sourceId: this.options.sourceId,
              templateName,
              id: existing.id,
            })
          }
        }
      }
      
      // Wenn immer noch kein templateName, ist das ein Fehler im Caller
      if (!templateName) {
        throw new Error(
          `templateName ist PFLICHT für Transformationen. ` +
          `Caller muss templateName explizit übergeben. ` +
          `sourceId=${this.options.sourceId}`
        )
      }
    }

    // 3. Patche das Frontmatter
    // Import dynamisch, um zirkuläre Abhängigkeiten zu vermeiden
    const { patchFrontmatter } = await import('@/lib/markdown/frontmatter-patch')
    const updatedMarkdown = patchFrontmatter(existing.markdown, patches)

    // 4. Speichere aktualisiertes Markdown mit ermitteltem templateName
    const result = await this.upsertMarkdown({
      kind,
      targetLanguage,
      templateName,
      markdown: updatedMarkdown,
      shadowTwinFolderId: opts.shadowTwinFolderId,
      skipFilesystemMirror: opts.skipFilesystemMirror,
      knownMirrorFile: opts.knownMirrorFile,
    })

    FileLogger.info('shadow-twin-service', 'Artefakt-Frontmatter gepatcht', {
      sourceId: this.options.sourceId,
      kind,
      targetLanguage,
      templateName,
      patchedKeys: Object.keys(patches),
    })

    return {
      markdown: updatedMarkdown,
      id: result.id,
    }
  }

  /**
   * Kombinierte Methode: Lädt ein Bild hoch und setzt coverImageUrl im Frontmatter.
   * 
   * Diese Methode abstrahiert den gesamten Cover-Bild-Workflow:
   * 1. Bild hochladen (Azure oder Filesystem)
   * 2. Thumbnail generieren und hochladen (256×256 WebP, center-crop für Galerie)
   * 3. Fragment in MongoDB/Filesystem registrieren
   * 4. Frontmatter mit coverImageUrl und coverThumbnailUrl patchen
   * 
   * @param opts Upload-Optionen mit Buffer, Dateiname, MIME-Type, Kind und Artefakt-Infos
   * @returns Fragment-Info und aktualisiertes Markdown
   */
  async uploadCoverImageAndPatchFrontmatter(opts: {
    buffer: Buffer
    fileName: string
    mimeType: string
    kind: ArtifactKind
    targetLanguage: string
    templateName?: string
    /** Ob ein Thumbnail generiert werden soll (Standard: true) */
    generateThumbnail?: boolean
  }): Promise<{
    fragment: UploadBinaryFragmentResult
    thumbnailFragment?: UploadBinaryFragmentResult
    markdown: string
    artifactId: string
  }> {
    const { buffer, fileName, mimeType, kind, targetLanguage, templateName, generateThumbnail = true } = opts

    // 1. Original-Bild hochladen (mit variant: 'original')
    const fragment = await this.uploadBinaryFragment({
      buffer,
      fileName,
      mimeType,
      kind: 'image',
      variant: 'original',
    })

    // 2. Thumbnail generieren und hochladen (wenn aktiviert)
    let thumbnailFragment: UploadBinaryFragmentResult | undefined
    if (generateThumbnail && this.isSupportedImageType(mimeType)) {
      try {
        // Dynamischer Import für Server-seitige Verarbeitung
        // Verwende zentrale Thumbnail-Konfiguration für konsistente Größe
        const { 
          generateThumbnail: generateThumb, 
          generateThumbnailFileName,
          THUMBNAIL_SIZE,
          THUMBNAIL_FORMAT,
          THUMBNAIL_QUALITY,
        } = await import('@/lib/image/thumbnail-generator')
        
        // Thumbnail generieren (256×256 center-crop, WebP — Bandbreite in Raster-Galerien)
        const thumbnailResult = await generateThumb(buffer, {
          size: THUMBNAIL_SIZE,
          format: THUMBNAIL_FORMAT,
          quality: THUMBNAIL_QUALITY,
        })

        const thumbnailFileName = generateThumbnailFileName(fileName, 'webp')

        // Thumbnail hochladen (mit variant: 'thumbnail' und Referenz auf Original)
        thumbnailFragment = await this.uploadBinaryFragment({
          buffer: thumbnailResult.buffer,
          fileName: thumbnailFileName,
          mimeType: 'image/webp',
          kind: 'image',
          variant: 'thumbnail',
          sourceHash: fragment.hash, // Verknüpfung zum Original-Bild
        })

        FileLogger.info('shadow-twin-service', 'Thumbnail generiert und hochgeladen', {
          sourceId: this.options.sourceId,
          originalSize: buffer.length,
          thumbnailSize: thumbnailResult.size,
          reduction: `${Math.round((1 - thumbnailResult.size / buffer.length) * 100)}%`,
          thumbnailUrl: thumbnailFragment.resolvedUrl,
        })
      } catch (error) {
        // Thumbnail-Fehler sind nicht kritisch - Original-Upload war erfolgreich
        FileLogger.warn('shadow-twin-service', 'Thumbnail-Generierung fehlgeschlagen', {
          sourceId: this.options.sourceId,
          fileName,
          error: error instanceof Error ? error.message : String(error),
        })
      }
    }

    // 3. Frontmatter mit coverImageUrl (und optional coverThumbnailUrl) patchen
    // WICHTIG: Verwende resolvedUrl (Azure-URL) statt fragment.name,
    // damit die URLs direkt in der Galerie funktionieren.
    // Fallback auf fragment.name für den Filesystem-Modus.
    const patches: Record<string, unknown> = { 
      coverImageUrl: fragment.resolvedUrl || fragment.name 
    }
    if (thumbnailFragment) {
      patches.coverThumbnailUrl = thumbnailFragment.resolvedUrl || thumbnailFragment.name
    }

    const patchResult = await this.patchArtifactFrontmatter({
      kind,
      targetLanguage,
      templateName,
      patches,
    })

    FileLogger.info('shadow-twin-service', 'Cover-Bild hochgeladen und Frontmatter gepatcht', {
      sourceId: this.options.sourceId,
      imageName: fragment.name,
      thumbnailName: thumbnailFragment?.name,
      resolvedUrl: fragment.resolvedUrl,
      thumbnailUrl: thumbnailFragment?.resolvedUrl,
      artifactId: patchResult.id,
    })

    return {
      fragment,
      thumbnailFragment,
      markdown: patchResult.markdown,
      artifactId: patchResult.id,
    }
  }

  /**
   * Prüft ob ein MIME-Type ein unterstütztes Bildformat für Thumbnail-Generierung ist
   */
  private isSupportedImageType(mimeType: string): boolean {
    const supportedTypes = [
      'image/jpeg',
      'image/jpg',
      'image/png',
      'image/webp',
      'image/gif',
      'image/avif',
      'image/tiff',
    ]
    return supportedTypes.includes(mimeType.toLowerCase())
  }

  /**
   * Factory-Methode: Erstellt einen Service mit automatischer Provider-Erstellung.
   */
  static async create(opts: Omit<ShadowTwinServiceOptions, 'provider'>): Promise<ShadowTwinService> {
    let provider: StorageProvider | undefined

    // Provider nur erstellen, wenn benötigt (Filesystem primary, Fallback oder Persist)
    const config = getShadowTwinConfig(opts.library)
    if (config.primaryStore === 'filesystem' || config.allowFilesystemFallback || config.persistToFilesystem) {
      if (!opts.library) {
        throw new Error('Library ist erforderlich für Provider-Erstellung')
      }
      provider = await getServerProvider(opts.userEmail, opts.library.id)
    }

    return new ShadowTwinService({ ...opts, provider })
  }
}
