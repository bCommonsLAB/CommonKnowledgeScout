/**
 * @fileoverview Nextcloud Provider - WebDAV-basierte Storage-Implementierung
 *
 * @description
 * Implementiert das StorageProvider Interface fuer Nextcloud via WebDAV.
 * Verwendet das `webdav` npm-Paket fuer alle Dateioperationen.
 * IDs sind base64-kodierte relative Pfade (wie beim Filesystem-Provider).
 *
 * @module storage
 *
 * @exports
 * - NextcloudProvider: Nextcloud/WebDAV storage provider
 *
 * @usedIn
 * - src/lib/storage/storage-factory.ts: Erstellt durch Factory fuer nextcloud-Libraries
 * - src/app/api/storage/nextcloud/route.ts: Server-seitige Operationen
 *
 * @dependencies
 * - webdav: WebDAV-Client-Bibliothek
 * - @/lib/storage/types: StorageProvider Interface
 */

import 'server-only'
import { createClient, type WebDAVClient, type FileStat, type ResponseDataDetailed } from 'webdav'
import { StorageProvider, StorageItem, StorageValidationResult } from './types'
import type { StorageUpdateOptions, StorageUpdateResult, StorageVersioning } from './types'
import type { StorageCapabilities, StorageCapabilityInfo, StorageZugriffe, ZugriffeErgebnis } from './types'
import { StorageVersionConflictError } from './types'
import { liesNextcloudZugriffe } from './nextcloud/zugriffe'
import { pfadAusKennung, pruefeEintragsname, pruefeNichtWurzel, pruefeRelativenPfad } from './library-grenze'

/**
 * Normalisiert eine WebDAV-URL robust fuer den HTTP-Client.
 * - trimmt Whitespace
 * - entfernt trailing Slashes
 * - kodiert Leerzeichen im Pfad (z.B. "My Folder" -> "My%20Folder")
 */
export function normalizeWebdavUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim()
  if (!trimmed) return trimmed

  // URL-Parser kodiert ungueltige Zeichen im Pfad automatisch (u.a. Leerzeichen).
  const parsed = new URL(trimmed)
  return parsed.toString().replace(/\/+$/, '')
}

/**
 * Kodiert einen relativen Pfad als base64-ID (kompatibel zum Filesystem-Provider).
 */
function pathToId(relativePath: string): string {
  if (!relativePath || relativePath === '/' || relativePath === '.') return 'root'
  const normalized = relativePath.replace(/^\/+|\/+$/g, '')
  if (!normalized) return 'root'
  return Buffer.from(normalized, 'utf-8').toString('base64')
}

const PROVIDER = 'nextcloud'

/**
 * Library-relativer Pfad zu einer Kennung, mit fuehrendem Trenner ('/' = Library-Ordner).
 * Wirft, wenn die Kennung keine Pfad-Kennung ist oder aus dem Ordner fuehrt.
 */
function idToPath(id: string): string {
  return '/' + pfadAusKennung(id, PROVIDER)
}

/** Library-relativer Pfad eines neuen Eintrags in einem Ordner; prueft den Namen. */
function kindPfad(ordnerPfad: string, name: string): string {
  const geprueft = pruefeEintragsname(name, PROVIDER)
  return ordnerPfad === '/' ? `/${geprueft}` : `${ordnerPfad}/${geprueft}`
}

/**
 * Ermittelt den MIME-Type anhand des Dateinamens.
 */
function guessMimeType(filename: string): string {
  const ext = filename.split('.').pop()?.toLowerCase() || ''
  const mimeMap: Record<string, string> = {
    pdf: 'application/pdf',
    md: 'text/markdown',
    txt: 'text/plain',
    html: 'text/html',
    json: 'application/json',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    png: 'image/png',
    gif: 'image/gif',
    webp: 'image/webp',
    svg: 'image/svg+xml',
    mp3: 'audio/mpeg',
    wav: 'audio/wav',
    mp4: 'video/mp4',
    webm: 'video/webm',
    mpeg: 'video/mpeg',
    mpg: 'video/mpeg',
    zip: 'application/zip',
    doc: 'application/msword',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    xls: 'application/vnd.ms-excel',
    xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    csv: 'text/csv',
  }
  return mimeMap[ext] || 'application/octet-stream'
}

/**
 * Vereinheitlicht eTag-Schreibweisen.
 *
 * Nextcloud liefert den eTag je nach Server mal mit, mal ohne Anfuehrungs-
 * zeichen und gelegentlich als schwachen eTag (`W/"..."`). Verglichen wird
 * nur auf Gleichheit — ohne Normalisierung waere derselbe Stand mal gleich,
 * mal ungleich, und die Sperre schluege zufaellig zu.
 */
function normalizeEtag(etag: string): string {
  return etag.replace(/^W\//, '').replace(/^"|"$/g, '')
}

/**
 * Konvertiert ein WebDAV FileStat-Objekt in ein StorageItem.
 */
function fileStatToStorageItem(stat: FileStat, parentPath: string): StorageItem {
  const isDir = stat.type === 'directory'
  const name = stat.basename
  // Relativer Pfad innerhalb der Library (ohne fuehrenden Slash)
  const relPath = parentPath === '/'
    ? name
    : parentPath.replace(/^\/+/, '') + '/' + name
  const parentRelPath = parentPath.replace(/^\/+|\/+$/g, '')

  return {
    id: pathToId(relPath),
    parentId: parentRelPath ? pathToId(parentRelPath) : 'root',
    type: isDir ? 'folder' : 'file',
    metadata: {
      name,
      size: stat.size || 0,
      modifiedAt: new Date(stat.lastmod),
      // A1: `createdAt` bleibt hier BEWUSST leer. Nextcloud fuehrt zwar ein
      // `creationdate`, das PROPFIND dieses Clients fordert es aber nicht an
      // (`getDirectoryContents`/`stat` ohne `details`). Undefiniert heisst
      // „nicht sicher bekannt" — `lastmod` als Ersatz einzusetzen waere genau
      // der stille Rueckfall auf den Aenderungszeitstempel, den die
      // Datumsherkunft vermeiden soll.
      mimeType: isDir ? 'application/folder' : (stat.mime || guessMimeType(name)),
      // Der eTag ist Nextclouds Aussage ueber den Inhaltsstand und geht als
      // If-Match zurueck. Nicht jeder WebDAV-Server liefert einen; fehlt er,
      // bleibt `version` undefiniert und versioniertes Schreiben scheitert
      // laut, statt ungeschuetzt zu ueberschreiben.
      ...(stat.etag ? { version: normalizeEtag(stat.etag) } : {}),
    },
  }
}

/**
 * Maximale Retry-Versuche bei Rate-Limiting (429) oder temporaeren Server-Fehlern (503).
 */
const MAX_RETRIES = 3
const INITIAL_BACKOFF_MS = 1000

/**
 * Fuehrt eine async Funktion mit Retry bei 429/503 aus.
 * Exponentielles Backoff: 1s → 2s → 4s. Respektiert Retry-After-Header falls vorhanden.
 */
async function withRetry<T>(fn: () => Promise<T>, label: string): Promise<T> {
  let lastError: unknown
  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    try {
      return await fn()
    } catch (error) {
      lastError = error
      const status = (error as { status?: number }).status
      const isRetryable = status === 429 || status === 503

      if (!isRetryable || attempt === MAX_RETRIES) {
        throw error
      }

      // Retry-After-Header auswerten (Sekunden), sonst exponentielles Backoff
      const retryAfter = (error as { headers?: Record<string, string> }).headers?.['retry-after']
      const waitMs = retryAfter
        ? parseInt(retryAfter, 10) * 1000
        : INITIAL_BACKOFF_MS * Math.pow(2, attempt)

      console.warn(
        `[NextcloudProvider] ${label}: ${status} – Retry ${attempt + 1}/${MAX_RETRIES} in ${waitMs}ms`
      )
      await new Promise(resolve => setTimeout(resolve, waitMs))
    }
  }
  throw lastError
}

export class NextcloudProvider implements StorageProvider, StorageVersioning, StorageCapabilities, StorageZugriffe {
  name = 'Nextcloud (WebDAV)'
  id: string
  private client: WebDAVClient
  /** Optionaler Basispfad innerhalb des WebDAV-Root (z.B. "/Documents/MyLib"). */
  private basePath: string
  /** Normalisierte URL fuer aussagekraeftige Fehlermeldungen. */
  private webdavUrlForLogs: string
  /** Benutzername fuer gezielte URL-Hinweise bei Konfigurationsfehlern. */
  private usernameForLogs: string
  /** Fuer wen der Library-Ordner freigegeben ist (`nextcloud/zugriffe.ts`). */
  readonly liesZugriffe: () => Promise<ZugriffeErgebnis>

  /**
   * @param webdavUrl  Vollstaendige WebDAV-URL (z.B. https://cloud.example.com/remote.php/dav/files/user)
   * @param username   Nextcloud-Benutzername
   * @param password   App-Passwort
   * @param libraryId  ID der Library (wird als Provider-ID verwendet)
   * @param basePath   Optionaler Unterpfad innerhalb des WebDAV-Root (library.path)
   */
  constructor(
    webdavUrl: string,
    username: string,
    password: string,
    libraryId: string,
    basePath?: string,
  ) {
    this.id = libraryId
    this.basePath = this.normalizeBasePath(basePath)
    const normalizedWebdavUrl = normalizeWebdavUrl(webdavUrl)
    this.webdavUrlForLogs = normalizedWebdavUrl
    this.usernameForLogs = username
    this.client = createClient(normalizedWebdavUrl, {
      username,
      password,
    })
    this.liesZugriffe = () => liesNextcloudZugriffe({ webdavUrl: normalizedWebdavUrl, username, password, basePath: this.basePath })
  }

  private throwRootConfigHintIfNeeded(error: unknown, operation: string): never {
    const status = (error as { status?: number }).status
    if (status !== 404) throw error

    const message =
      `WebDAV-Endpunkt nicht gefunden (404) bei ${operation}. ` +
      `Pruefe die Nextcloud-WebDAV-URL. Erwartetes Format: ` +
      `https://<host>/remote.php/dav/files/<username>. ` +
      `Aktuell: "${this.webdavUrlForLogs}". ` +
      `Hinweis: Falls ein Anzeigename statt Loginname verwendet wurde, teste ".../files/${this.usernameForLogs}".`
    const enrichedError = new Error(message) as Error & { status?: number }
    enrichedError.status = 404
    throw enrichedError
  }

  /**
   * Normalisiert den Basispfad: fuehrender Slash, keine trailing Slashes.
   * Leerer/undefinierter Wert → '' (= WebDAV-Root).
   */
  private normalizeBasePath(path?: string): string {
    if (!path || path === '/' || path === '.') return ''
    let normalized = path.replace(/\/+/g, '/').replace(/\/+$/, '')
    if (!normalized.startsWith('/')) normalized = '/' + normalized
    pruefeRelativenPfad(normalized.slice(1), PROVIDER)
    return normalized
  }

  /**
   * Konvertiert einen library-relativen Pfad in einen vollstaendigen WebDAV-Pfad.
   * Beispiel: basePath="/Docs/Lib", libraryRelPath="/sub" → "/Docs/Lib/sub"
   */
  private toWebDavPath(libraryRelativePath: string): string {
    if (!this.basePath) return libraryRelativePath
    const rel = libraryRelativePath.replace(/^\/+/, '')
    if (!rel) return this.basePath
    return `${this.basePath}/${rel}`
  }

  isAuthenticated(): boolean {
    // Credentials werden im Konstruktor gesetzt; wenn der Client existiert, ist er "authentifiziert"
    return true
  }

  async validateConfiguration(): Promise<StorageValidationResult> {
    try {
      // PROPFIND auf den Basispfad als Verbindungstest (mit Retry bei Rate-Limiting)
      const rootPath = this.toWebDavPath('/')
      await withRetry(() => this.client.getDirectoryContents(rootPath), 'validateConfiguration')
      return { isValid: true }
    } catch (error) {
      if ((error as { status?: number }).status === 404) {
        try {
          this.throwRootConfigHintIfNeeded(error, 'validateConfiguration')
        } catch (hintedError) {
          const msg = hintedError instanceof Error ? hintedError.message : String(hintedError)
          return { isValid: false, error: `WebDAV-Verbindung fehlgeschlagen: ${msg}` }
        }
      }

      const msg = error instanceof Error ? error.message : String(error)
      return { isValid: false, error: `WebDAV-Verbindung fehlgeschlagen: ${msg}` }
    }
  }

  async listItemsById(folderId: string): Promise<StorageItem[]> {
    // Library-relativer Pfad (fuer IDs) und vollstaendiger WebDAV-Pfad (fuer Client-Aufrufe)
    const libraryRelPath = idToPath(folderId)
    const webdavPath = this.toWebDavPath(libraryRelPath)
    let contents: FileStat[] | ResponseDataDetailed<FileStat[]>
    try {
      contents = await withRetry(
        () => this.client.getDirectoryContents(webdavPath, { deep: false }),
        `listItemsById(${folderId})`
      ) as FileStat[] | ResponseDataDetailed<FileStat[]>
    } catch (error) {
      if (folderId === 'root') this.throwRootConfigHintIfNeeded(error, 'listItemsById(root)')
      throw error
    }
    const stats = Array.isArray(contents) ? contents : contents.data

    // Erstes Element ist der Ordner selbst (bei manchen WebDAV-Servern) – herausfiltern.
    // s.filename ist der volle WebDAV-Pfad, daher mit webdavPath vergleichen.
    return stats
      .filter(s => {
        const itemPath = s.filename.replace(/\/+$/, '')
        const parentPathNorm = webdavPath.replace(/\/+$/, '') || ''
        return itemPath !== parentPathNorm
      })
      .map(s => fileStatToStorageItem(s, libraryRelPath))
  }

  async getItemById(itemId: string): Promise<StorageItem> {
    const libraryRelPath = idToPath(itemId)
    const webdavPath = this.toWebDavPath(libraryRelPath)
    const stat = await withRetry(
      () => this.client.stat(webdavPath),
      `getItemById(${itemId})`
    ) as FileStat
    // Parent-Pfad library-relativ berechnen (fuer korrekte ID-Generierung)
    const parts = libraryRelPath.split('/').filter(Boolean)
    parts.pop()
    const parentPath = parts.length > 0 ? '/' + parts.join('/') : '/'

    return fileStatToStorageItem(stat, parentPath)
  }

  async createFolder(parentId: string, name: string): Promise<StorageItem> {
    const parentRelPath = idToPath(parentId)
    const newRelPath = kindPfad(parentRelPath, name)
    const webdavNewPath = this.toWebDavPath(newRelPath)
    try {
      await withRetry(() => this.client.createDirectory(webdavNewPath), `createFolder(${name})`)
    } catch (error) {
      // 405 = Ordner existiert bereits (WebDAV MKCOL auf existierendes Verzeichnis).
      // In diesem Fall einfach den bestehenden Ordner zurueckgeben statt zu werfen.
      const status = (error as { status?: number }).status
      if (status !== 405) throw error
    }
    const stat = await withRetry(() => this.client.stat(webdavNewPath), `createFolder.stat(${name})`) as FileStat
    return fileStatToStorageItem(stat, parentRelPath)
  }

  async deleteItem(itemId: string): Promise<void> {
    pruefeNichtWurzel(itemId, PROVIDER)
    const webdavPath = this.toWebDavPath(idToPath(itemId))
    await withRetry(() => this.client.deleteFile(webdavPath), `deleteItem(${itemId})`)
  }

  async moveItem(itemId: string, newParentId: string): Promise<void> {
    pruefeNichtWurzel(itemId, PROVIDER)
    const sourceRelPath = idToPath(itemId)
    const fileName = sourceRelPath.split('/').pop() || ''
    const targetParentRel = idToPath(newParentId)
    const targetRelPath = kindPfad(targetParentRel, fileName)
    const webdavSource = this.toWebDavPath(sourceRelPath)
    const webdavTarget = this.toWebDavPath(targetRelPath)
    await withRetry(() => this.client.moveFile(webdavSource, webdavTarget), `moveItem(${itemId})`)
  }

  async renameItem(itemId: string, newName: string): Promise<StorageItem> {
    pruefeNichtWurzel(itemId, PROVIDER)
    const sourceRelPath = idToPath(itemId)
    const parts = sourceRelPath.split('/')
    parts.pop()
    const parentRelPath = parts.join('/') || '/'
    const targetRelPath = kindPfad(parentRelPath, newName)
    const webdavSource = this.toWebDavPath(sourceRelPath)
    const webdavTarget = this.toWebDavPath(targetRelPath)
    await withRetry(() => this.client.moveFile(webdavSource, webdavTarget), `renameItem(${newName})`)
    const stat = await withRetry(() => this.client.stat(webdavTarget), `renameItem.stat(${newName})`) as FileStat
    return fileStatToStorageItem(stat, parentRelPath)
  }

  /**
   * Ersetzt eine bestehende Datei unter Versionsbedingung (Welle ST1).
   *
   * Die Bedingung erzwingt der Server per `If-Match`; scheitert sie,
   * antwortet er mit 412 und hat NICHTS geschrieben. `withRetry` wiederholt
   * nur 429/503, ein 412 kommt also unverfaelscht hier an — genau richtig,
   * denn einen Konflikt zu wiederholen hiesse, ihn zu ueberfahren.
   *
   * Die Id bleibt stabil: sie ist der base64-kodierte Pfad, und der aendert
   * sich beim Schreiben an Ort und Stelle nicht.
   */
  async updateFile(itemId: string, content: Blob, options: StorageUpdateOptions): Promise<StorageUpdateResult> {
    const libraryRelPath = idToPath(itemId)
    const webdavPath = this.toWebDavPath(libraryRelPath)
    const buffer = Buffer.from(await content.arrayBuffer())

    try {
      await withRetry(
        () => this.client.putFileContents(webdavPath, buffer, {
          overwrite: true,
          contentLength: buffer.length,
          headers: { 'If-Match': `"${options.ifVersion}"` },
        }),
        `updateFile(${itemId})`
      )
    } catch (error) {
      if ((error as { status?: number }).status === 412) {
        // Aktuellen Stand mitgeben, damit der Aufrufer mergen kann, statt
        // blind erneut zu schreiben.
        const aktuell = await this.leseVersion(webdavPath)
        throw new StorageVersionConflictError(
          `Datei wurde zwischenzeitlich geaendert: ${libraryRelPath}`,
          options.ifVersion,
          aktuell,
          this.id,
        )
      }
      throw error
    }

    const stat = await withRetry(() => this.client.stat(webdavPath), `updateFile.stat(${itemId})`) as FileStat
    if (!stat.etag) {
      throw new Error(
        `Nextcloud lieferte nach dem Schreiben keinen eTag fuer ${libraryRelPath} — ` +
        `der naechste versionierte Schreibvorgang haette keine Bedingung mehr.`
      )
    }
    return { id: itemId, version: normalizeEtag(stat.etag) }
  }

  /** Selbstauskunft (Welle ST4) — siehe `storage-capabilities.ts`. */
  beschreibeFaehigkeiten(): StorageCapabilityInfo {
    return {
      provider: 'nextcloud',
      // Haengt am Dateisystem des Servers (Linux meist ja, macOS meist nein)
      // und ist von aussen nicht feststellbar.
      grossKleinSchreibungRelevant: null,
      pfadLimit: null,
      namensLimit: 255,
      maxDateigroesse: null,
      // Nextcloud liefert die Papierkorb-App standardmaessig mit; ob sie
      // aktiv ist, sagt WebDAV nicht. Der Hinweis nennt die Unsicherheit,
      // statt sie zu verschweigen.
      papierkorbVorhanden: true,
      aufbewahrungTage: null,
      unicodeNormalisierung: null,
      // WebDAV `lastmod` ist ein HTTP-Datum — Sekundengenauigkeit.
      zeitstempelGenauigkeit: 'sekunde',
      trenntInhaltVonMetadaten: false,
      hinweise: [
        'Gross-/Kleinschreibung haengt am Dateisystem des Servers — im Zweifel exakte Schreibweise verwenden.',
        'Papierkorb ist Standard, aber abschaltbar: vor endgueltigen Aktionen im Zweifel nachfragen.',
        'Ids sind base64-kodierte PFADE: ein Umzug aendert die Id (ein In-Place-Schreibvorgang nicht).',
        'Zeitstempel nur sekundengenau — zwei Aenderungen in derselben Sekunde sind nicht unterscheidbar.',
      ],
    }
  }

  /** Aktuelle Version einer Datei — nur fuer die Konfliktmeldung. */
  private async leseVersion(webdavPath: string): Promise<string | null> {
    const stat = await withRetry(() => this.client.stat(webdavPath), `leseVersion(${webdavPath})`) as FileStat
    return stat.etag ? normalizeEtag(stat.etag) : null
  }

  async uploadFile(parentId: string, file: File): Promise<StorageItem> {
    const parentRelPath = idToPath(parentId)
    const targetRelPath = kindPfad(parentRelPath, file.name)
    const webdavTarget = this.toWebDavPath(targetRelPath)
    const buffer = Buffer.from(await file.arrayBuffer())
    await withRetry(
      () => this.client.putFileContents(webdavTarget, buffer, { overwrite: true, contentLength: buffer.length }),
      `uploadFile(${file.name})`
    )
    const stat = await withRetry(() => this.client.stat(webdavTarget), `uploadFile.stat(${file.name})`) as FileStat
    return fileStatToStorageItem(stat, parentRelPath)
  }

  async getBinary(fileId: string): Promise<{ blob: Blob; mimeType: string }> {
    const libraryRelPath = idToPath(fileId)
    const webdavPath = this.toWebDavPath(libraryRelPath)
    const buffer = await withRetry(
      () => this.client.getFileContents(webdavPath),
      `getBinary(${fileId})`
    ) as Buffer
    const fileName = libraryRelPath.split('/').pop() || ''
    const mimeType = guessMimeType(fileName)
    return {
      blob: new Blob([buffer], { type: mimeType }),
      mimeType,
    }
  }

  /**
   * Teilstueck einer Datei (HTTP-Range), z. B. fuer Audio-Spruenge im Browser.
   * Der Range-Header geht unveraendert an WebDAV; antwortet Nextcloud ohne
   * Teilstueck (200), meldet `status` das — der Aufrufer entscheidet, nicht still.
   */
  async getBinaryRange(fileId: string, range: string): Promise<{ data: Buffer; status: number; contentRange: string | null; mimeType: string }> {
    const libraryRelPath = idToPath(fileId)
    const webdavPath = this.toWebDavPath(libraryRelPath)
    const res = await withRetry(
      () => this.client.getFileContents(webdavPath, { details: true, headers: { Range: range } }),
      `getBinaryRange(${fileId})`
    ) as ResponseDataDetailed<Buffer>
    const headers = res.headers as Record<string, string>
    const fileName = libraryRelPath.split('/').pop() || ''
    return { data: res.data, status: res.status, contentRange: headers['content-range'] ?? null, mimeType: guessMimeType(fileName) }
  }

  async getPathById(itemId: string): Promise<string> {
    return idToPath(itemId)
  }

  async getStreamingUrl(itemId: string): Promise<string> {
    // Proxy ueber die Nextcloud-API-Route (Credentials duerfen nicht an den Client)
    idToPath(itemId) // wirft fuer Kennungen ausserhalb der Library
    return `/api/storage/nextcloud?action=binary&fileId=${encodeURIComponent(itemId)}&libraryId=${encodeURIComponent(this.id)}`
  }

  async getDownloadUrl(itemId: string): Promise<string> {
    return this.getStreamingUrl(itemId)
  }

  async getPathItemsById(itemId: string): Promise<StorageItem[]> {
    const rootItem: StorageItem = {
      id: 'root',
      parentId: '',
      type: 'folder',
      metadata: { name: 'root', size: 0, modifiedAt: new Date(), mimeType: 'application/folder' },
    }

    if (itemId === 'root') return [rootItem]

    // Library-relativer Pfad → Segmente durchlaufen und jeweils per WebDAV-Pfad abfragen
    const libraryRelPath = idToPath(itemId)
    const segments = libraryRelPath.split('/').filter(Boolean)
    const pathItems: StorageItem[] = [rootItem]
    let currentRelPath = ''

    for (const segment of segments) {
      currentRelPath += '/' + segment
      try {
        const webdavPath = this.toWebDavPath(currentRelPath)
        const stat = await withRetry(
          () => this.client.stat(webdavPath),
          `getPathItemsById.stat(${currentRelPath})`
        ) as FileStat
        // Parent library-relativ berechnen
        const parentOfCurrent = currentRelPath.split('/').slice(0, -1).join('/') || '/'
        const item = fileStatToStorageItem(stat, parentOfCurrent)
        if (item.type === 'folder') {
          pathItems.push(item)
        }
      } catch (error) {
        console.warn('[NextcloudProvider] Ordnerkette unvollstaendig', { status: (error as { status?: number }).status })
        break
      }
    }

    return pathItems
  }
}
