/**
 * @fileoverview File System Provider - Local Filesystem Storage Implementation
 * 
 * @description
 * FileSystemProvider implements the StorageProvider interface for local filesystems.
 * IDs are path IDs (`pfad-kennung.ts`), the same as `/api/storage/filesystem` builds.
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
 * - ./pfad-kennung: Pfad-Kennung als Datei-ID (gleich der Datei-Route)
 */

import 'server-only'
import { StorageProvider, StorageItem, StorageValidationResult, StorageError } from './types';
import type { StorageUpdateOptions, StorageUpdateResult, StorageVersioning } from './types';
import type { StorageCapabilities, StorageCapabilityInfo, StorageZugriffe, ZugriffeErgebnis } from './types';
import { StorageVersionConflictError } from './types';
import * as fs from 'fs/promises';
import { Stats } from 'fs';
import * as path from 'path';
import mime from 'mime-types';
import { ausserhalbDerLibrary, LibraryGrenzeFehler, pruefeNichtWurzel } from './library-grenze';
import { liegtDarin, lokalerPfadAusKennung, lokalesZiel, pruefeBasisordner, pruefeLokalenOrt } from './lokale-grenze';
import { kennungAusRelativemPfad } from './pfad-kennung';

/**
 * FileSystemProvider implementiert das StorageProvider Interface für lokale Dateisysteme.
 * Kennungen sind Pfad-Kennungen (siehe `generateFileId`), dieselben wie in
 * der Datei-Route des Browsers.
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

export class FileSystemProvider implements StorageProvider, StorageVersioning, StorageCapabilities, StorageZugriffe {
  name = 'Local FileSystem';
  id = 'filesystem';
  private basePath: string;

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
   * Kennung einer Datei oder eines Ordners: die Pfad-Kennung (`pfad-kennung.ts`),
   * Base64 des Pfads relativ zum Library-Ordner mit `/` als Trenner.
   *
   * Dieselbe Funktion bildet die Datei-Route `/api/storage/filesystem`, mit der
   * das Archiv im Browser arbeitet. Frueher bildete der Provider hier einen
   * Hash aus Name, Groesse, Zeiten, Inode und Dateianfang. Dann trug dieselbe
   * Datei zwei Kennungen: Twins, die ein Auftrag auf dem Server schrieb, hingen
   * an der Hash-Kennung, das Archiv suchte sie unter der Pfad-Kennung
   * (Befund Desktop-Funktionstest 14.12.2026: Transformation geschrieben,
   * Abschluss fand sie nicht; Kennungspruefung H3b wertete Hashes als „ohnePfad").
   *
   * Umbenennen und Verschieben aendern die Kennung, Inhaltsaenderungen nicht.
   */
  private generateFileId(absolutePath: string): string {
    if (!liegtDarin(this.basePath, absolutePath)) throw ausserhalbDerLibrary(this.id);
    const relativ = path.relative(this.basePath, absolutePath).split(path.sep).join('/');
    return kennungAusRelativemPfad(relativ);
  }

  /**
   * Absoluter Pfad aus einer Kennung. Nimmt nur `root` und Pfad-Kennungen an.
   * Andere Kennungen (alte Hash-Kennungen, Twin-Kennungen aus Mongo) werfen
   * laut, statt irgendeine Datei zu treffen. Der Ort liegt nachweislich im
   * Library-Ordner, auch ueber Verknuepfungen (`lokale-grenze.ts`).
   *
   * @throws StorageError `INVALID_ID` fuer eine Kennung ohne Pfad,
   *   `OUTSIDE_LIBRARY` ausserhalb des Library-Ordners,
   *   `FILE_NOT_FOUND`, wenn unter dem Pfad nichts liegt
   */
  private async findPathById(fileId: string): Promise<string> {
    const absolut = await lokalerPfadAusKennung(this.basePath, fileId);
    if (fileId === 'root') return absolut;
    try {
      await fs.stat(absolut);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        throw new StorageError(`Datei nicht gefunden: ${path.basename(absolut)}`, 'FILE_NOT_FOUND', this.id);
      }
      throw error;
    }
    return absolut;
  }

  private async getParentId(absolutePath: string): Promise<string> {
    if (absolutePath === this.basePath) return 'root';
    const parentPath = path.dirname(absolutePath);
    if (parentPath === this.basePath) return 'root';
    
    return this.generateFileId(parentPath);
  }

  private async statsToStorageItem(absolutePath: string, stats: Stats): Promise<StorageItem> {
    const id = this.generateFileId(absolutePath);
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
      pruefeBasisordner(this.basePath);
      const stats = await fs.stat(this.basePath);
      if (!stats.isDirectory()) {
        return {
          isValid: false,
          error: 'Der Ordner dieser Library ist kein Verzeichnis.'
        };
      }
      return { isValid: true };
    } catch (error) {
      // Den Pfad nennt nur das Server-Log: Die Meldung geht auch an Mitgestaltende.
      console.warn('[FileSystemProvider] Library-Ordner nicht zugaenglich', { basePath: this.basePath, error });
      if (error instanceof StorageError) return { isValid: false, error: error.message };
      const code = (error as NodeJS.ErrnoException).code;
      return {
        isValid: false,
        error: code === 'ENOENT'
          ? 'Der Ordner dieser Library wurde nicht gefunden. Bitte zuerst anlegen.'
          : `Der Ordner dieser Library ist nicht zugaenglich (${code ?? 'unbekannt'}).`
      };
    }
  }

  async listItemsById(folderId: string): Promise<StorageItem[]> {
    console.log(`[FileSystemProvider] listItemsById: folderId=${folderId}`);
    const absolutePath = await this.findPathById(folderId);
    const eintraege = await fs.readdir(absolutePath, { withFileTypes: true });
    
    const itemPromises = eintraege.map(async (eintrag) => {
      const itemPath = path.join(absolutePath, eintrag.name);
      try {
        // Nur Verknuepfungen koennen hinausfuehren; der Ordner selbst ist geprueft.
        if (eintrag.isSymbolicLink()) await pruefeLokalenOrt(this.basePath, itemPath);
        const stats = await fs.stat(itemPath);
        return this.statsToStorageItem(itemPath, stats);
      } catch (error) {
        console.warn('[FileSystemProvider] Eintrag nicht aufgelistet', {
          name: eintrag.name, code: (error as { code?: string }).code,
        });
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
    const newFolderPath = await lokalesZiel(this.basePath, parentPath, name);
    
    await fs.mkdir(newFolderPath, { recursive: true });
    const stats = await fs.stat(newFolderPath);
    return this.statsToStorageItem(newFolderPath, stats);
  }

  async deleteItem(itemId: string): Promise<void> {
    pruefeNichtWurzel(itemId, this.id);
    const absolutePath = await this.findPathById(itemId);
    const stats = await fs.stat(absolutePath);
    
    if (stats.isDirectory()) {
      await fs.rm(absolutePath, { recursive: true });
    } else {
      await fs.unlink(absolutePath);
    }
  }

  async moveItem(itemId: string, newParentId: string): Promise<void> {
    pruefeNichtWurzel(itemId, this.id);
    const sourcePath = await this.findPathById(itemId);
    const targetParentPath = await this.findPathById(newParentId);
    const fileName = path.basename(sourcePath);
    const targetPath = await lokalesZiel(this.basePath, targetParentPath, fileName);
    
    await fs.rename(sourcePath, targetPath);
  }

  async renameItem(itemId: string, newName: string): Promise<StorageItem> {
    pruefeNichtWurzel(itemId, this.id);
    const sourcePath = await this.findPathById(itemId);
    const parentPath = path.dirname(sourcePath);
    const targetPath = await lokalesZiel(this.basePath, parentPath, newName);
    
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
    
    // Führe die Umbenennung durch
    await fs.rename(sourcePath, targetPath);
    
    // Hole die neuen Stats und generiere das aktualisierte StorageItem
    const stats = await fs.stat(targetPath);
    return this.statsToStorageItem(targetPath, stats);
  }

  /** Wer den Rechner benutzt, steht in keiner Freigabe: nichts zu pruefen. */
  async liesZugriffe(): Promise<ZugriffeErgebnis> {
    return { art: 'nicht_moeglich', speicher: 'rechner', grund: 'rechner' };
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
        'Datei-Ids sind Pfad-Kennungen (Base64 des relativen Pfads): Umbenennen und Verschieben aendern sie.',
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

    // Die Pfad-Kennung bleibt beim Ersetzen dieselbe. Sie wird trotzdem neu
    // gebildet, statt `itemId` durchzureichen: bliebe die Annahme unbelegt,
    // faende der Aufrufer den Wechsel erst im naechsten NOT_FOUND.
    const neueId = this.generateFileId(absolutePath);
    return {
      id: neueId,
      version: fileVersion(after),
      ...(neueId === itemId ? {} : { idChanged: { from: itemId, to: neueId } }),
    };
  }

  async uploadFile(parentId: string, file: File): Promise<StorageItem> {
    const parentPath = await this.findPathById(parentId);
    const filePath = await lokalesZiel(this.basePath, parentPath, file.name);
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
      if (error instanceof LibraryGrenzeFehler) throw error;
      console.error('Fehler beim Auflösen des Pfads:', error);
      throw new StorageError(
        'Fehler beim Auflösen des Pfads',
        'PATH_RESOLUTION_ERROR',
        this.id
      );
    }
  }

  async getStreamingUrl(itemId: string): Promise<string> {
    // Für lokale Dateien verwenden wir eine API-Route; sie prüft die Kennung erneut
    await lokalerPfadAusKennung(this.basePath, itemId);
    return `/api/storage/filesystem?action=binary&fileId=${encodeURIComponent(itemId)}`;
  }

  async getDownloadUrl(itemId: string): Promise<string> {
    // Für lokale Dateien verwenden wir die gleiche API-Route wie für Streaming
    return this.getStreamingUrl(itemId);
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