/**
 * @fileoverview Lokale Umsetzung der Medienablage (Welle O2, Desktop offline).
 *
 * @description
 * Legt Dateien unter einem Ordner auf dem Geraet ab (`KS_MEDIA_DIR`); der
 * Ablage-Pfad `{library}/{bereich}/.../{datei}` wird 1:1 zum Unterpfad.
 * Ausgeliefert wird ueber `GET /api/media/{pfad}` (siehe
 * `src/app/api/media/[...path]/route.ts`), mit der Rechtepruefung der Library.
 *
 * Adressen sind RELATIV (`/api/media/...`) und damit unabhaengig von Host und
 * Port: Wechselt der Port der Desktop-App, bleiben gespeicherte Adressen gueltig.
 *
 * Der Content-Type ergibt sich beim Lesen aus der Endung (`contentTypeForName`);
 * ein beim Ablegen genannter Typ wird nicht gespeichert.
 *
 * @module media
 */

import 'server-only'
import * as fs from 'fs'
import * as fsp from 'fs/promises'
import * as path from 'path'
import { contentTypeForName } from './content-type'
import type { MediaEntry, MediaListing, MediaStore, MediaUploadOptions } from './media-store'

/** Name der Ablage im lokalen Modus (Gegenstueck zum Azure-Container). */
export const LOCAL_CONTAINER_NAME = 'lokal'

/** Route, ueber die die lokale Ablage ausgeliefert wird. */
export const LOCAL_MEDIA_ROUTE = '/api/media'

/**
 * Prueft einen Ablage-Pfad und liefert seine Segmente. Erlaubt sind relative
 * Pfade mit '/' als Trenner; '..', '.', leere Segmente, Backslash und NUL
 * sind Fehler. `asPrefix` erlaubt einen abschliessenden '/' und den leeren Pfad.
 */
export function mediaPathSegments(mediaPath: string, asPrefix = false): string[] {
  if (mediaPath.includes('\0') || mediaPath.includes('\\')) {
    throw new Error(`Medienablage: ungueltiger Pfad "${mediaPath}"`)
  }
  const body = asPrefix && mediaPath.endsWith('/') ? mediaPath.slice(0, -1) : mediaPath
  if (body === '' && asPrefix) return []
  const segments = body.split('/')
  for (const seg of segments) {
    if (seg === '' || seg === '.' || seg === '..') {
      throw new Error(`Medienablage: ungueltiger Pfad "${mediaPath}"`)
    }
  }
  return segments
}

/** Relative Adresse einer Datei der lokalen Ablage. */
export function localMediaUrl(mediaPath: string): string {
  return `${LOCAL_MEDIA_ROUTE}/${mediaPathSegments(mediaPath).map(encodeURIComponent).join('/')}`
}

function isNotFound(error: unknown): boolean {
  return (error as { code?: string }).code === 'ENOENT'
}

export class LocalMediaStore implements MediaStore {
  readonly containerName = LOCAL_CONTAINER_NAME
  private readonly rootDir: string

  /** @param rootDir absoluter Ordner der Ablage (wird bei Bedarf angelegt). */
  constructor(rootDir: string) {
    if (!path.isAbsolute(rootDir)) throw new Error(`LocalMediaStore: "${rootDir}" ist kein absoluter Pfad`)
    this.rootDir = path.resolve(rootDir)
  }

  /** Absoluter Dateipfad zu einem Ablage-Pfad; verlaesst den Ordner nie. */
  resolve(mediaPath: string, asPrefix = false): string {
    const full = path.resolve(this.rootDir, ...mediaPathSegments(mediaPath, asPrefix))
    if (full !== this.rootDir && !full.startsWith(this.rootDir + path.sep)) {
      throw new Error(`Medienablage: Pfad "${mediaPath}" liegt ausserhalb der Ablage`)
    }
    return full
  }

  isConfigured(): boolean {
    return true
  }

  /** Der Ordner wird beim ersten Ablegen angelegt; bis dahin "existiert" er im Sinne der Ablage. */
  async containerExists(): Promise<boolean> {
    await fsp.mkdir(this.rootDir, { recursive: true })
    return true
  }

  /** Content-Type und Cache-Control werden nicht gespeichert (siehe Kopf). */
  async uploadBuffer(mediaPath: string, data: Buffer, _contentType?: string, _options?: MediaUploadOptions): Promise<void> {
    const target = this.resolve(mediaPath)
    await fsp.mkdir(path.dirname(target), { recursive: true })
    await fsp.writeFile(target, data)
  }

  async uploadFromFile(mediaPath: string, filePath: string, _contentType?: string, _options?: MediaUploadOptions): Promise<void> {
    const target = this.resolve(mediaPath)
    await fsp.mkdir(path.dirname(target), { recursive: true })
    // copyFile statt stream/promises: Die Datei haengt ueber den dynamischen
    // Import der StorageFactory am Client-Graphen, und webpack loest dort
    // 'stream/promises' nicht auf (ci-main-Laeufe seit #560).
    await fsp.copyFile(filePath, target)
  }

  async downloadBuffer(mediaPath: string): Promise<{ buffer: Buffer; contentType: string }> {
    const buffer = await fsp.readFile(this.resolve(mediaPath)) // wirft ENOENT
    return { buffer, contentType: contentTypeForName(mediaPath) }
  }

  async statBlob(mediaPath: string): Promise<MediaEntry | null> {
    try {
      const st = await fsp.stat(this.resolve(mediaPath))
      if (!st.isFile()) return null
      return { name: mediaPath, size: st.size, contentType: contentTypeForName(mediaPath), lastModified: st.mtime }
    } catch (error) {
      if (isNotFound(error)) return null
      throw error
    }
  }

  async exists(mediaPath: string): Promise<boolean> {
    return (await this.statBlob(mediaPath)) !== null
  }

  async listByPrefix(prefix: string): Promise<MediaListing> {
    const dir = this.resolve(prefix, true)
    const base = prefix === '' || prefix.endsWith('/') ? prefix : `${prefix}/`
    const files: MediaEntry[] = []
    const folders: string[] = []
    let entries: fs.Dirent[]
    try {
      entries = await fsp.readdir(dir, { withFileTypes: true })
    } catch (error) {
      if (isNotFound(error)) return { files, folders } // leerer Prefix wie bei Azure
      throw error
    }
    for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      if (entry.isDirectory()) folders.push(`${base}${entry.name}/`)
      else if (entry.isFile()) {
        const entryStat = await this.statBlob(`${base}${entry.name}`)
        if (entryStat) files.push(entryStat)
      }
    }
    return { files, folders }
  }

  async *listFlat(prefix: string): AsyncIterable<MediaEntry> {
    const { files, folders } = await this.listByPrefix(prefix)
    for (const file of files) yield file
    for (const folder of folders) yield* this.listFlat(folder)
  }

  async deleteBlob(mediaPath: string): Promise<void> {
    await fsp.unlink(this.resolve(mediaPath)) // wirft ENOENT wie Azure 404
  }

  async deletePrefix(prefix: string): Promise<number> {
    let count = 0
    for await (const entry of this.listFlat(prefix)) {
      await this.deleteBlob(entry.name)
      count++
    }
    if (prefix !== '') await fsp.rm(this.resolve(prefix, true), { recursive: true, force: true })
    return count
  }

  getBlobUrl(mediaPath: string): string {
    return localMediaUrl(mediaPath)
  }
}
