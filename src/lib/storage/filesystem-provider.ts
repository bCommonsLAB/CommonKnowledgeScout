/**
 * @fileoverview File System Provider - Local Filesystem Storage Implementation
 * 
 * @description
 * FileSystemProvider implements the StorageProvider interface for local filesystems.
 * Uses an intelligent ID system and caching for optimal performance. Provides stable,
 * unique IDs for files and folders that persist across moves and updates.
 * 
 * @module storage
 * 
 * @exports
 * - FileSystemProvider: Local filesystem storage provider implementation
 * 
 * @usedIn
 * - src/lib/storage/storage-factory.ts: Created by factory for local storage libraries
 * - src/app/api/storage/filesystem/route.ts: Server-side filesystem operations
 * 
 * @dependencies
 * - @/lib/storage/types: StorageProvider interface and types
 * - fs/promises: Node.js filesystem operations
 * - path: Path manipulation utilities
 * - mime-types: MIME type detection
 * - crypto: Hash generation for file IDs
 */

import 'server-only'
import { StorageProvider, StorageItem, StorageValidationResult, StorageError } from './types';
import type { StorageUpdateOptions, StorageUpdateResult, StorageVersioning } from './types';
import type { StorageCapabilities, StorageCapabilityInfo } from './types';
import { StorageVersionConflictError } from './types';
import * as fs from 'fs/promises';
import { Stats } from 'fs';
import * as path from 'path';
import mime from 'mime-types';
import * as crypto from 'crypto';

/**
 * FileSystemProvider implementiert das StorageProvider Interface für lokale Dateisysteme.
 * Die Implementierung nutzt ein intelligentes ID-System und Caching für optimale Performance.
 * 
 * ID-Generierung:
 * - Dateien und Ordner haben stabile, eindeutige IDs
 * - IDs bleiben beim Verschieben erhalten
 * - IDs ändern sich bei Umbenennung oder Inhaltänderung
 * 
 * Caching-Strategie:
 * - Bidirektionales Caching (Pfad -> ID und ID -> Pfad)
 * - Cache wird bei Änderungen (move, delete) automatisch aktualisiert
 * - Verhindert wiederholte Hash-Berechnungen
 */
/**
 * Version einer Datei im Dateisystem: Aenderungszeit + Groesse.
 *
 * Nur auf Gleichheit zu pruefen (Vertrag von `StorageItemMetadata.version`).
 * `mtimeMs` allein reicht nicht — manche Dateisysteme runden auf Sekunden,
 * und eine gleich grosse Ersetzung innerhalb derselben Sekunde bliebe dann
 * unsichtbar.
 */
function fileVersion(stats: Stats): string {
  return `${stats.mtimeMs}-${stats.size}`;
}

export class FileSystemProvider implements StorageProvider, StorageVersioning, StorageCapabilities {
  name = 'Local FileSystem';
  id = 'filesystem';
  private basePath: string;
  private idCache: Map<string, string> = new Map(); // Cache für Path -> ID Mapping
  private pathCache: Map<string, string> = new Map(); // Cache für ID -> Path Mapping

  constructor(basePath: string) {
    this.basePath = basePath;
  }

  /**
   * Prüft, ob der Provider authentifiziert ist.
   * Für das lokale Dateisystem ist dies immer true, da keine Authentifizierung erforderlich ist.
   * @returns Immer true für das lokale Dateisystem
   */
  isAuthenticated(): boolean {
    return true;
  }

  /**
   * Generiert eine eindeutige, stabile ID für eine Datei oder einen Ordner.
   * 
   * Für Ordner:
   * - Hash aus Name, Größe und Zeitstempeln
   * - Bleibt stabil solange der Name gleich bleibt
   * 
   * Für Dateien:
   * - Hash aus Name, Größe, Zeitstempeln, Inode und Datei-Fingerprint
   * - Fingerprint: Erste 4KB der Datei (Performance-Optimierung)
   * - Inode: Zusätzliche Eindeutigkeit bei gleichen Dateinamen
   * 
   * Besonderheiten:
   * - IDs sind pfadunabhängig (bleiben beim Verschieben gleich)
   * - IDs sind 22 Zeichen lang (base64url-kodiert)
   * - Ergebnisse werden gecached
   * 
   * @param absolutePath Absoluter Pfad zur Datei/Ordner
   * @param stats File Stats vom Filesystem
   * @returns Eindeutige ID als String
   */
  private async generateFileId(absolutePath: string, stats: Stats): Promise<string> {
    // Prüfe ob ID bereits im Cache
    const cachedId = this.idCache.get(absolutePath);
    if (cachedId) return cachedId;

    // Für Ordner: Verwende einen Hash aus Name, Größe und Modifikationsdatum
    if (stats.isDirectory()) {
      const hash = crypto.createHash('sha256');
      hash.update(path.basename(absolutePath)); // Nur der Ordnername
      hash.update(stats.size.toString());
      hash.update(stats.mtime.getTime().toString());
      hash.update(stats.ctime.getTime().toString());
      const id = hash.digest('base64url').slice(0, 22);
      this.idCache.set(absolutePath, id);
      this.pathCache.set(id, absolutePath);
      return id;
    }

    // Für Dateien: Verwende einen Hash aus Dateiname, Größe, Datum und Fingerprint
    try {
      const hash = crypto.createHash('sha256');
      
      // Metadaten für Eindeutigkeit, aber pfadunabhängig
      hash.update(path.basename(absolutePath)); // Nur der Dateiname
      hash.update(stats.size.toString());
      hash.update(stats.mtime.getTime().toString());
      hash.update(stats.ctime.getTime().toString());
      hash.update(stats.ino.toString()); // Inode-Nummer für zusätzliche Eindeutigkeit
      
      // Performance-Optimierung: Lies nur die ersten 4KB der Datei
      // Dies ist ein Kompromiss zwischen Eindeutigkeit und Performance
      if (stats.size > 0) {
        const fd = await fs.open(absolutePath, 'r');
        try {
          const buffer = Buffer.alloc(Math.min(4096, stats.size));
          await fd.read(buffer, 0, buffer.length, 0);
          hash.update(buffer);
        } finally {
          await fd.close();
        }
      }

      const id = hash.digest('base64url').slice(0, 22);
      this.idCache.set(absolutePath, id);
      this.pathCache.set(id, absolutePath);
      return id;
    } catch (error) {
      console.error('Fehler beim Generieren der File-ID:', error);
      throw new StorageError('Fehler beim Generieren der File-ID', 'ID_GENERATION_ERROR', this.id);
    }
  }

  /**
   * Findet den absoluten Pfad zu einer Datei anhand ihrer ID.
   * 
   * Suchstrategie:
   * 1. Prüft zuerst den Cache
   * 2. Falls nicht im Cache: Rekursive Suche im Filesystem
   * 3. Generiert IDs für gefundene Dateien und vergleicht
   * 
   * Performance-Optimierung:
   * - Bidirektionales Caching verhindert wiederholte Suchen
   * - Cache wird bei Änderungen (move, delete) aktualisiert
   * 
   * @param fileId Die zu suchende File-ID
   * @returns Absoluter Pfad zur Datei
   * @throws StorageError wenn die Datei nicht gefunden wird
   */
  private async findPathById(fileId: string): Promise<string> {
    if (fileId === 'root') {
      console.log(`[FileSystemProvider] findPathById: fileId=root, basePath=${this.basePath}`);
      return this.basePath;
    }
    
    // Unterstütze zusätzlich base64-kodierte relative Pfade (kompatibel zur Filesystem-API)
    try {
      const decoded = Buffer.from(fileId, 'base64').toString('utf-8');
      if (decoded && decoded !== fileId) {
        const normalizedRel = decoded.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
        if (normalizedRel && !normalizedRel.includes('..')) {
          const absoluteCandidate = path.join(this.basePath, normalizedRel);
          try {
            await fs.stat(absoluteCandidate);
            return absoluteCandidate;
          } catch {
            // ignore if path not exists; fall back to search
          }
        }
      }
    } catch {
      // ignore decode errors; fall back to search
    }

    // Prüfe zuerst den Cache
    const cachedPath = this.pathCache.get(fileId);
    if (cachedPath) return cachedPath;

    // Wenn nicht im Cache, durchsuche das Verzeichnis rekursiv
    const findInDir = async (dir: string): Promise<string | null> => {
      const items = await fs.readdir(dir);
      
      for (const item of items) {
        const itemPath = path.join(dir, item);
        const stats = await fs.stat(itemPath);
        
        // Generiere ID und vergleiche
        const itemId = await this.generateFileId(itemPath, stats);
        if (itemId === fileId) return itemPath;
        
        // Wenn es ein Verzeichnis ist, durchsuche es rekursiv
        if (stats.isDirectory()) {
          const found = await findInDir(itemPath);
          if (found) return found;
        }
      }
      
      return null;
    };

    const foundPath = await findInDir(this.basePath);
    if (!foundPath) {
      console.error(`[FileSystemProvider] findPathById: Datei nicht gefunden für fileId=${fileId}`);
      throw new StorageError('Datei nicht gefunden', 'FILE_NOT_FOUND', this.id);
    }

    return foundPath;
  }

  private async getParentId(absolutePath: string): Promise<string> {
    if (absolutePath === this.basePath) return 'root';
    const parentPath = path.dirname(absolutePath);
    if (parentPath === this.basePath) return 'root';
    
    const stats = await fs.stat(parentPath);
    return this.generateFileId(parentPath, stats);
  }

  private async statsToStorageItem(absolutePath: string, stats: Stats): Promise<StorageItem> {
    const id = await this.generateFileId(absolutePath, stats);
    const parentId = await this.getParentId(absolutePath);

    return {
      id,
      parentId,
      type: stats.isDirectory() ? 'folder' : 'file',
      metadata: {
        name: path.basename(absolutePath),
        size: stats.size,
        modifiedAt: stats.mtime,
        // A1: `birthtime` ist der Erstellungszeitpunkt. Node setzt ihn auf
        // 1970-01-01, wenn das Dateisystem ihn nicht fuehrt — dieser Fall
        // bleibt undefiniert („nicht sicher bekannt"), statt als Datum
        // durchzugehen.
        ...(stats.birthtimeMs > 0 ? { createdAt: stats.birthtime } : {}),
        mimeType: stats.isFile() ? mime.lookup(absolutePath) || 'application/octet-stream' : 'folder',
        // Kein eTag im Dateisystem — mtime+size ist die beste verfuegbare
        // Aussage darueber, ob sich der Inhalt geaendert hat.
        version: fileVersion(stats)
      }
    };
  }

  public async validateConfiguration(): Promise<StorageValidationResult> {
    console.log('[StorageProvider] validateConfiguration aufgerufen');
    
    try {
      const stats = await fs.stat(this.basePath);
      if (!stats.isDirectory()) {
        return {
          isValid: false,
          error: `Storage path ${this.basePath} exists but is not a directory`
        };
      }
      return { isValid: true };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        return {
          isValid: false,
          error: `Storage path ${this.basePath} does not exist. Please create the directory first.`
        };
      }
      return {
        isValid: false,
        error: `Cannot access storage path ${this.basePath}: ${(error as Error).message}`
      };
    }
  }

  async listItemsById(folderId: string): Promise<StorageItem[]> {
    console.log(`[FileSystemProvider] listItemsById: folderId=${folderId}`);
    const absolutePath = await this.findPathById(folderId);
    console.log(`[FileSystemProvider] Absoluter Pfad für folderId=${folderId}: ${absolutePath}`);
    const items = await fs.readdir(absolutePath);
    
    const itemPromises = items.map(async (item) => {
      const itemPath = path.join(absolutePath, item);
      try {
        const stats = await fs.stat(itemPath);
        return this.statsToStorageItem(itemPath, stats);
      } catch {
        return null;
      }
    });

    const results = await Promise.all(itemPromises);
    return results.filter((item): item is StorageItem => item !== null);
  }

  async getItemById(itemId: string): Promise<StorageItem> {
    const absolutePath = await this.findPathById(itemId);
    const stats = await fs.stat(absolutePath);
    return this.statsToStorageItem(absolutePath, stats);
  }

  async createFolder(parentId: string, name: string): Promise<StorageItem> {
    const parentPath = await this.findPathById(parentId);
    const newFolderPath = path.join(parentPath, name);
    
    await fs.mkdir(newFolderPath, { recursive: true });
    const stats = await fs.stat(newFolderPath);
    return this.statsToStorageItem(newFolderPath, stats);
  }

  async deleteItem(itemId: string): Promise<void> {
    const absolutePath = await this.findPathById(itemId);
    const stats = await fs.stat(absolutePath);
    
    // Entferne aus dem Cache
    this.idCache.delete(absolutePath);
    this.pathCache.delete(itemId);
    
    if (stats.isDirectory()) {
      await fs.rm(absolutePath, { recursive: true });
    } else {
      await fs.unlink(absolutePath);
    }
  }

  async moveItem(itemId: string, newParentId: string): Promise<void> {
    const sourcePath = await this.findPathById(itemId);
    const targetParentPath = await this.findPathById(newParentId);
    const fileName = path.basename(sourcePath);
    const targetPath = path.join(targetParentPath, fileName);
    
    // Entferne alte Einträge aus dem Cache
    this.idCache.delete(sourcePath);
    this.pathCache.delete(itemId);
    
    await fs.rename(sourcePath, targetPath);
  }

  async renameItem(itemId: string, newName: string): Promise<StorageItem> {
    const sourcePath = await this.findPathById(itemId);
    const parentPath = path.dirname(sourcePath);
    const targetPath = path.join(parentPath, newName);
    
    // Prüfe ob Zieldatei bereits existiert
    try {
      await fs.access(targetPath);
      throw new StorageError(
        `Eine Datei mit dem Namen "${newName}" existiert bereits`,
        'FILE_EXISTS',
        this.id
      );
    } catch (error) {
      // Wenn die Datei nicht existiert, ist das gut - wir können fortfahren
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        throw error;
      }
    }
    
    // Entferne alte Einträge aus dem Cache
    this.idCache.delete(sourcePath);
    this.pathCache.delete(itemId);
    
    // Führe die Umbenennung durch
    await fs.rename(sourcePath, targetPath);
    
    // Hole die neuen Stats und generiere das aktualisierte StorageItem
    const stats = await fs.stat(targetPath);
    return this.statsToStorageItem(targetPath, stats);
  }

  /**
   * Selbstauskunft (Welle ST4) — siehe `storage-capabilities.ts`.
   *
   * Der wichtigste Satz hier ist `papierkorbVorhanden: false`. `deleteItem`
   * ruft `fs.rm`/`fs.unlink`: geloescht ist geloescht. Die Archiv-Grundregel
   * „Geloescht wird nie" haengt an dieser Angabe, deshalb steht sie hier
   * ausdruecklich und wird nicht wohlwollend gerundet.
   */
  beschreibeFaehigkeiten(): StorageCapabilityInfo {
    return {
      provider: 'filesystem',
      // Linux ja, macOS/Windows meist nein — der Prozess kennt das Dateisystem
      // hinter basePath nicht zuverlaessig (Mounts, Netzlaufwerke).
      grossKleinSchreibungRelevant: null,
      pfadLimit: null,
      namensLimit: 255,
      maxDateigroesse: null,
      papierkorbVorhanden: false,
      aufbewahrungTage: null,
      unicodeNormalisierung: null,
      // Node liefert mtimeMs mit Nachkommastellen; wie fein das Dateisystem
      // wirklich aufloest, ist damit nicht gesagt.
      zeitstempelGenauigkeit: null,
      trenntInhaltVonMetadaten: false,
      hinweise: [
        'KEIN Papierkorb: Loeschen ist endgueltig und nicht wiederherstellbar.',
        'Gross-/Kleinschreibung und Unicode-Normalform haengen am Dateisystem hinter basePath.',
        'Datei-Ids sind Hashes aus Name, Groesse und Zeitstempel — ueber Prozessgrenzen hinweg nicht stabil.',
      ],
    };
  }

  /**
   * Ersetzt eine bestehende Datei unter Versionsbedingung (Welle ST1).
   *
   * Grenze, die ehrlich benannt gehoert: Zwischen der Pruefung und dem
   * `writeFile` liegt ein kurzes Fenster, in dem ein anderer Prozess
   * schreiben koennte — das Dateisystem bietet kein atomares
   * „schreibe nur, wenn unveraendert". Fuer den lokalen Provider (ein
   * Server, ein Prozess) ist das Fenster praktisch bedeutungslos; bei
   * OneDrive und Nextcloud erzwingt der Server die Bedingung wirklich.
   */
  async updateFile(itemId: string, content: Blob, options: StorageUpdateOptions): Promise<StorageUpdateResult> {
    const absolutePath = await this.findPathById(itemId);
    const before = await fs.stat(absolutePath);
    if (!before.isFile()) {
      throw new StorageError(`Kein Datei-Item: ${itemId}`, 'INVALID_TYPE', this.id);
    }

    const aktuell = fileVersion(before);
    if (aktuell !== options.ifVersion) {
      throw new StorageVersionConflictError(
        `Datei wurde zwischenzeitlich geaendert: ${path.basename(absolutePath)}`,
        options.ifVersion,
        aktuell,
        this.id,
      );
    }

    const buffer = Buffer.from(await content.arrayBuffer());
    await fs.writeFile(absolutePath, buffer);
    const after = await fs.stat(absolutePath);

    // Die Id haengt am Pfad-Cache und bleibt deshalb dieselbe. Sie wird
    // trotzdem neu erfragt, statt `itemId` durchzureichen: bliebe die
    // Annahme unbelegt, faende der Aufrufer den Wechsel erst im naechsten
    // NOT_FOUND.
    const neueId = await this.generateFileId(absolutePath, after);
    return {
      id: neueId,
      version: fileVersion(after),
      ...(neueId === itemId ? {} : { idChanged: { from: itemId, to: neueId } }),
    };
  }

  async uploadFile(parentId: string, file: File): Promise<StorageItem> {
    const parentPath = await this.findPathById(parentId);
    const filePath = path.join(parentPath, file.name);
    const buffer = Buffer.from(await file.arrayBuffer());
    
    await fs.writeFile(filePath, buffer);
    const stats = await fs.stat(filePath);
    return this.statsToStorageItem(filePath, stats);
  }

  async getBinary(fileId: string): Promise<{ blob: Blob; mimeType: string; }> {
    const absolutePath = await this.findPathById(fileId);
    const stats = await fs.stat(absolutePath);
    
    if (!stats.isFile()) {
      throw new StorageError('Not a file', 'INVALID_TYPE', this.id);
    }

    const buffer = await fs.readFile(absolutePath);
    const mimeType = mime.lookup(absolutePath) || 'application/octet-stream';
    return { 
      blob: new Blob([buffer], { type: mimeType }),
      mimeType
    };
  }

  async getPathById(itemId: string): Promise<string> {
    if (itemId === 'root') return '/';
    
    try {
      const absolutePath = await this.findPathById(itemId);
      // Konvertiere absoluten Pfad zu relativem Pfad vom Basis-Verzeichnis
      const relativePath = path.relative(this.basePath, absolutePath);
      // Ersetze Backslashes durch Forward Slashes für konsistente Pfade
      return relativePath ? `/${relativePath.replace(/\\/g, '/')}` : '/';
    } catch (error) {
      console.error('Fehler beim Auflösen des Pfads:', error);
      throw new StorageError(
        'Fehler beim Auflösen des Pfads',
        'PATH_RESOLUTION_ERROR',
        this.id
      );
    }
  }

  async getStreamingUrl(itemId: string): Promise<string> {
    // Für lokale Dateien verwenden wir eine API-Route
    return `/api/storage/filesystem?action=binary&fileId=${encodeURIComponent(itemId)}`;
  }

  async getDownloadUrl(itemId: string): Promise<string> {
    // Für lokale Dateien verwenden wir die gleiche API-Route wie für Streaming
    return `/api/storage/filesystem?action=binary&fileId=${encodeURIComponent(itemId)}`;
  }

  async getPathItemsById(itemId: string): Promise<StorageItem[]> {
    if (itemId === 'root') {
      // Root-Item erzeugen
      return [
        {
          id: 'root',
          parentId: '',
          type: 'folder',
          metadata: {
            name: 'root',
            size: 0,
            modifiedAt: new Date(),
            mimeType: 'application/folder'
          }
        }
      ];
    }
    const path = await this.getPathById(itemId); // z.B. /foo/bar/baz
    const segments = path.split('/').filter(Boolean);
    let parentId = 'root';
    const pathItems: StorageItem[] = [];
    for (const segment of segments) {
      const children = await this.listItemsById(parentId);
      const folder = children.find(child => child.metadata.name === segment && child.type === 'folder');
      if (!folder) break;
      pathItems.push(folder);
      parentId = folder.id;
    }
    
    // PERFORMANCE-OPTIMIERUNG: Füge Zielordner hinzu, wenn er ein Ordner ist
    // (verhindert zusätzlichen getItemById-Call in useFolderNavigation)
    if (itemId !== 'root' && pathItems.length > 0) {
      const lastPathItem = pathItems[pathItems.length - 1];
      // Wenn der letzte Pfad-Ordner nicht der Zielordner ist, lade ihn
      if (lastPathItem.id !== itemId) {
        try {
          const targetItem = await this.getItemById(itemId);
          if (targetItem.type === 'folder') {
            pathItems.push(targetItem);
          }
        } catch {
          // Ignore - Zielordner konnte nicht geladen werden
        }
      }
    }
    
    return [{
      id: 'root',
      parentId: '',
      type: 'folder',
      metadata: {
        name: 'root',
        size: 0,
        modifiedAt: new Date(),
        mimeType: 'application/folder'
      }
    }, ...pathItems];
  }
} 