/**
 * @fileoverview Azure-Blob-Umsetzung der Medienablage (Welle O2).
 *
 * @description
 * Hervorgegangen aus `AzureInboxBlobStore` (ADR-0004 II); jetzt die eine
 * Stelle, an der KnowledgeScout `@azure/storage-blob` anspricht (ausser
 * `AzureStorageService`-Pfadlogik, die hierueber laeuft). Verhalten wie zuvor:
 * gleicher Container, gleiche Blob-Pfade, gleiche oeffentliche URLs.
 *
 * @module media
 */

import 'server-only'
import { BlobServiceClient, ContainerClient } from '@azure/storage-blob'
import * as fs from 'fs'
import type { MediaEntry, MediaListing, MediaStore, MediaUploadOptions } from './media-store'

/** Verbindungsdaten eines Containers. */
export interface AzureMediaTarget {
  connectionString: string
  containerName: string
  /**
   * Basis der oeffentlichen URLs (`https://<konto>.blob.core.windows.net/<container>`).
   * Fehlt sie (undefined), wird sie aus dem Kontonamen des Clients gebildet.
   */
  baseUrl?: string
}

export class AzureMediaStore implements MediaStore {
  private readonly client: BlobServiceClient | null
  private readonly target: AzureMediaTarget | null

  /** @param target null = nicht konfiguriert (`isConfigured()` liefert false). */
  constructor(target: AzureMediaTarget | null) {
    this.target = target
    this.client = target ? BlobServiceClient.fromConnectionString(target.connectionString) : null
  }

  get containerName(): string {
    return this.target?.containerName ?? ''
  }

  isConfigured(): boolean {
    return this.client !== null && !!this.target?.containerName
  }

  private container(): ContainerClient {
    if (!this.client || !this.target?.containerName) {
      throw new Error('AzureMediaStore: Azure Storage ist nicht konfiguriert')
    }
    return this.client.getContainerClient(this.target.containerName)
  }

  async containerExists(): Promise<boolean> {
    if (!this.isConfigured()) return false
    return this.container().exists()
  }

  async uploadBuffer(blobPath: string, data: Buffer, contentType: string, options?: MediaUploadOptions): Promise<void> {
    await this.container().getBlockBlobClient(blobPath).uploadData(data, {
      blobHTTPHeaders: { blobContentType: contentType, blobCacheControl: options?.cacheControl },
    })
  }

  async uploadFromFile(blobPath: string, filePath: string, contentType: string, options?: MediaUploadOptions): Promise<void> {
    await this.container().getBlockBlobClient(blobPath).uploadStream(fs.createReadStream(filePath), undefined, undefined, {
      blobHTTPHeaders: { blobContentType: contentType, blobCacheControl: options?.cacheControl },
    })
  }

  async downloadBuffer(blobPath: string): Promise<{ buffer: Buffer; contentType: string }> {
    const blob = this.container().getBlockBlobClient(blobPath)
    const props = await blob.getProperties() // wirft bei nicht vorhandenem Blob
    const buffer = await blob.downloadToBuffer()
    return { buffer, contentType: props.contentType ?? 'application/octet-stream' }
  }

  async statBlob(blobPath: string): Promise<MediaEntry | null> {
    try {
      const props = await this.container().getBlockBlobClient(blobPath).getProperties()
      return {
        name: blobPath,
        size: props.contentLength ?? 0,
        contentType: props.contentType,
        lastModified: props.lastModified,
      }
    } catch (error) {
      // Nur "nicht gefunden" weich behandeln; andere Fehler weiterreichen.
      if ((error as { statusCode?: number }).statusCode === 404) return null
      throw error
    }
  }

  async exists(blobPath: string): Promise<boolean> {
    return this.container().getBlockBlobClient(blobPath).exists()
  }

  async listByPrefix(prefix: string): Promise<MediaListing> {
    const files: MediaEntry[] = []
    const folders: string[] = []
    for await (const item of this.container().listBlobsByHierarchy('/', { prefix })) {
      if (item.kind === 'prefix') {
        folders.push(item.name)
      } else {
        files.push({
          name: item.name,
          size: item.properties.contentLength ?? 0,
          contentType: item.properties.contentType,
          lastModified: item.properties.lastModified,
        })
      }
    }
    return { files, folders }
  }

  async *listFlat(prefix: string): AsyncIterable<MediaEntry> {
    for await (const blob of this.container().listBlobsFlat({ prefix })) {
      yield {
        name: blob.name,
        size: blob.properties.contentLength ?? 0,
        contentType: blob.properties.contentType,
        lastModified: blob.properties.lastModified,
      }
    }
  }

  async deleteBlob(blobPath: string): Promise<void> {
    await this.container().getBlockBlobClient(blobPath).delete()
  }

  async deletePrefix(prefix: string): Promise<number> {
    const container = this.container()
    let count = 0
    for await (const blob of container.listBlobsFlat({ prefix })) {
      await container.getBlockBlobClient(blob.name).delete()
      count++
    }
    return count
  }

  getBlobUrl(blobPath: string): string {
    if (!this.client || !this.target) {
      throw new Error('AzureMediaStore: baseUrl nicht verfuegbar (nicht konfiguriert)')
    }
    // Ohne Angabe: aus dem Kontonamen des Clients (wie zuvor die Website-Bilder).
    // Leer angegeben (Kontoname fehlt im Connection String): Fehler statt "/pfad".
    const base = this.target.baseUrl ?? `https://${this.client.accountName}.blob.core.windows.net/${this.target.containerName}`
    if (!base) throw new Error('AzureMediaStore: baseUrl leer (AccountName fehlt im Connection String)')
    return `${base}/${blobPath}`
  }
}
