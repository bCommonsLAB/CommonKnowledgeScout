/**
 * @fileoverview Storage Factory - Creates and manages storage provider instances
 * 
 * @description
 * The StorageFactory is responsible for creating and caching storage provider
 * instances based on library configuration. It supports multiple storage backends
 * (local filesystem, OneDrive) and provides a unified interface for file operations.
 * Uses singleton pattern to maintain a single factory instance across the application.
 * 
 * @module storage
 * 
 * @exports
 * - StorageFactory: Main factory class for creating storage providers
 * - LocalStorageProvider: Local filesystem provider implementation
 * 
 * @usedIn
 * - src/contexts/storage-context.tsx: Creates providers for React context
 * - src/app/api/storage: Server-side storage operations
 * - src/components/library/library.tsx: Client-side storage access
 * - src/lib/storage/server-provider.ts: Server-side provider creation
 * 
 * @dependencies
 * - @/lib/storage/types: StorageProvider interface and types
 * - @/lib/storage/filesystem-provider: Local filesystem implementation
 * - @/lib/storage/onedrive-provider: OneDrive implementation
 * - @/types/library: ClientLibrary type definition
 * - @/lib/debug/logger: Authentication logging
 */

import { StorageProvider, StorageItem, StorageValidationResult } from './types';
import { ClientLibrary, StorageConfig } from '@/types/library';
import { OneDriveProvider } from './onedrive-provider';
import { getSupportedLibraryTypesString } from './supported-types';
import { AuthLogger } from '@/lib/debug/logger';

interface LibraryPathProvider {
  _libraryPath?: string;
}

class LocalStorageProvider implements StorageProvider {
  private library: ClientLibrary;
  private baseUrl: string;
  private userEmail: string | null = null;
  // Deduplizierung paralleler Ordner-Listings pro Bibliothek/Ordner
  private pendingRequests: Map<string, Promise<StorageItem[]>> = new Map();

  constructor(library: ClientLibrary, baseUrl?: string) {
    this.library = library;
    // Im Server-Kontext kann baseUrl übergeben werden, sonst relative URL verwenden
    this.baseUrl = baseUrl || '';
  }

  /**
   * Prüft, ob der Provider authentifiziert ist.
   * Für das lokale Dateisystem ist dies immer true, da keine Authentifizierung erforderlich ist.
   * @returns Immer true für das lokale Dateisystem
   */
  isAuthenticated(): boolean {
    return true;
  }

  // Setzt die Benutzer-E-Mail für Server-zu-Server API-Calls
  setUserEmail(email: string) {
    this.userEmail = email;
    //console.log(`[LocalStorageProvider] User E-Mail gesetzt: ${email}`);
  }

  get name() {
    return 'Local Filesystem';
  }

  get id() {
    return this.library.id;
  }

  private getApiUrl(path: string): string {
    const url = `${this.baseUrl}${path}`;
    // E-Mail als Parameter anhängen, wenn im Server-Kontext
    if (this.userEmail) {
      const separator = url.includes('?') ? '&' : '?';
      return `${url}${separator}email=${encodeURIComponent(this.userEmail)}`;
    }
    return url;
  }

  async listItemsById(folderId: string): Promise<StorageItem[]> {
    const requestKey = `${this.library.id}:${folderId}`;
    const existing = this.pendingRequests.get(requestKey);
    if (existing) {
      // Gleichzeitige Anfragen für denselben Ordner zusammenführen
      return existing;
    }

    const requestPromise = (async (): Promise<StorageItem[]> => {
      const url = this.getApiUrl(`/api/storage/filesystem?action=list&fileId=${folderId}&libraryId=${this.library.id}`);
      //console.log(`[LocalStorageProvider] Calling API:`, url);
      /*
      AuthLogger.debug('LocalStorageProvider', 'Starting listItemsById API call', {
        folderId,
        libraryId: this.library.id,
        hasUserEmail: !!this.userEmail,
        userEmail: this.userEmail ? `${this.userEmail.split('@')[0]}@...` : null,
        url: url.replace(/email=[^&]+/, 'email=***')
      });
      */
      try {
        const response = await fetch(url, {
          method: 'GET',
          headers: {
            'Content-Type': 'application/json',
          },
          cache: 'no-store'
        });
        
        if (!response.ok) {
          console.error(`[LocalStorageProvider] API call failed:`, {
            status: response.status,
            statusText: response.statusText,
            url,
            libraryId: this.library.id,
            folderId,
            userEmail: this.userEmail
          });
          
          // Versuche, die spezifische Fehlermeldung aus der Response zu extrahieren
          let errorMessage = `HTTP ${response.status}: ${response.statusText}`;
          
          try {
            const errorData = await response.json();
            if (errorData.error) {
              errorMessage = errorData.error;
            }
            if (errorData.errorCode) {
              console.error(`[LocalStorageProvider] Error code:`, errorData.errorCode);
            }
          } catch (parseError) {
            console.warn(`[LocalStorageProvider] Konnte Fehlermeldung nicht parsen:`, parseError);
          }
          
          // Spezifische Behandlung für verschiedene HTTP-Status-Codes
          if (response.status === 404) {
            throw new Error(`Bibliothek nicht gefunden. Bitte überprüfen Sie die Bibliothekskonfiguration.`);
          } else if (response.status === 400) {
            throw new Error(`Ungültige Anfrage: ${errorMessage}`);
          } else if (response.status === 500) {
            throw new Error(`Server-Fehler beim Laden der Bibliothek. Bitte überprüfen Sie, ob der Bibliothekspfad existiert und zugänglich ist.`);
          } else {
            throw new Error(`Fehler beim Laden der Bibliothek: ${errorMessage}`);
          }
          
          // AuthLogger für Fehler
          AuthLogger.error('LocalStorageProvider', 'API call failed', {
            status: response.status,
            statusText: response.statusText,
            errorMessage,
            folderId,
            libraryId: this.library.id,
            hasUserEmail: !!this.userEmail
          });
        }
        
        const data = await response.json();
        //console.log(`[LocalStorageProvider] Successfully loaded ${data.length} items`);
        
        // API call successful Log entfernt (zu viele Logs bei jedem erfolgreichen Call)
        
        return data as StorageItem[];
        
      } catch (error) {
        const errorDetails = error instanceof Error ? {
          message: error.message,
          name: error.name,
          stack: error.stack?.split('\n').slice(0, 3)
        } : { error: String(error) };
        
        console.error(`[LocalStorageProvider] Exception in listItemsById:`, {
          ...errorDetails,
          libraryId: this.library.id,
          folderId,
          userEmail: this.userEmail,
          libraryPath: this.library.path
        });
        
        AuthLogger.error('LocalStorageProvider', 'Exception in listItemsById', {
          ...errorDetails,
          libraryId: this.library.id,
          folderId,
          hasUserEmail: !!this.userEmail,
          libraryPath: this.library.path
        });
        
        // Re-throw den Fehler mit zusätzlichem Kontext
        if (error instanceof Error) {
          throw new Error(`Fehler beim Laden der Bibliothek "${this.library.label}": ${error.message}`);
        } else {
          throw new Error(`Unbekannter Fehler beim Laden der Bibliothek "${this.library.label}"`);
        }
      }
    })();

    this.pendingRequests.set(requestKey, requestPromise);
    try {
      return await requestPromise;
    } finally {
      this.pendingRequests.delete(requestKey);
    }
  }

  async getItemById(fileId: string): Promise<StorageItem> {
    const url = this.getApiUrl(`/api/storage/filesystem?action=get&fileId=${fileId}&libraryId=${this.library.id}`);
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error('Failed to get item');
    }
    return response.json();
  }

  async createFolder(parentId: string, name: string): Promise<StorageItem> {
    const url = this.getApiUrl(`/api/storage/filesystem?action=createFolder&fileId=${parentId}&libraryId=${this.library.id}`);
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ name }),
    });
    if (!response.ok) {
      throw new Error('Failed to create folder');
    }
    return response.json();
  }

  async deleteItem(fileId: string): Promise<void> {
    // SICHERHEIT: Mongo-Shadow-Twin-IDs dürfen nicht an die Filesystem-API gesendet werden.
    if (fileId.startsWith('mongo-shadow-twin:')) {
      throw new Error(`[StorageFactory] Mongo-Shadow-Twin-ID kann nicht über Filesystem gelöscht werden`)
    }
    const url = this.getApiUrl(`/api/storage/filesystem?fileId=${encodeURIComponent(fileId)}&libraryId=${encodeURIComponent(this.library.id)}`);
    const response = await fetch(url, {
      method: 'DELETE',
    });
    if (!response.ok) {
      throw new Error('Failed to delete item');
    }
  }

  async moveItem(fileId: string, newParentId: string): Promise<void> {
    const url = this.getApiUrl(`/api/storage/filesystem?fileId=${fileId}&newParentId=${newParentId}&libraryId=${this.library.id}`);
    const response = await fetch(url, {
      method: 'PATCH',
    });
    if (!response.ok) {
      throw new Error('Failed to move item');
    }
  }

  async renameItem(itemId: string, newName: string): Promise<StorageItem> {
    const url = this.getApiUrl(`/api/storage/filesystem?action=rename&fileId=${itemId}&libraryId=${this.library.id}`);
    const response = await fetch(url, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ name: newName }),
    });
    if (!response.ok) {
      throw new Error('Failed to rename item');
    }
    return response.json();
  }

  async uploadFile(parentId: string, file: File): Promise<StorageItem> {
    console.log('Preparing upload:', {
      parentId,
      fileName: file.name,
      fileSize: file.size,
      fileType: file.type
    });

    const formData = new FormData();
    formData.append('file', file, file.name);

    const url = this.getApiUrl(`/api/storage/filesystem?action=upload&fileId=${parentId}&libraryId=${this.library.id}`);
    const response = await fetch(url, {
      method: 'POST',
      body: formData,
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({ error: 'Unknown error' }));
      throw new Error(errorData.error || 'Failed to upload file');
    }

    return response.json();
  }

  /**
   * Performance-Optimierung für filesystem:
   * ZIP wird in *einem* Request an die filesystem-API geschickt und serverseitig entpackt.
   *
   * WICHTIG: Diese Methode ist bewusst NICHT Teil des generischen StorageProvider-Interfaces.
   * Sie wird über Feature-Detection verwendet (nur wenn vorhanden).
   */
  async saveAndExtractZipInFolder(parentId: string, zipBase64: string): Promise<StorageItem[]> {
    if (!zipBase64) return []
    const url = this.getApiUrl(`/api/storage/filesystem?action=saveAndExtractZipInFolder&fileId=${parentId}&libraryId=${this.library.id}`)
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ zipBase64 }),
    })
    if (!response.ok) {
      const errorData = await response.json().catch(() => ({ error: 'Unknown error' }))
      throw new Error(errorData.error || 'Failed to save and extract zip')
    }
    const data = await response.json().catch(() => ({})) as { savedItems?: StorageItem[] }
    return Array.isArray(data.savedItems) ? data.savedItems : []
  }

  async downloadFile(fileId: string): Promise<Blob> {
    const url = this.getApiUrl(`/api/storage/filesystem?action=download&fileId=${fileId}&libraryId=${this.library.id}`);
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error('Failed to download file');
    }
    return response.blob();
  }

  async getBinary(fileId: string): Promise<{ blob: Blob; mimeType: string }> {
    const url = this.getApiUrl(`/api/storage/filesystem?action=binary&fileId=${fileId}&libraryId=${this.library.id}`);
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error('Failed to get binary');
    }
    const blob = await response.blob();
    return {
      blob,
      mimeType: response.headers.get('Content-Type') || 'application/octet-stream',
    };
  }



  async getPathById(itemId: string): Promise<string> {
    const url = this.getApiUrl(`/api/storage/filesystem?action=path&fileId=${itemId}&libraryId=${this.library.id}`);
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error('Failed to get path');
    }
    return response.text();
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

  async validateConfiguration(): Promise<StorageValidationResult> {
    return { isValid: true };
  }

  async getStreamingUrl(itemId: string): Promise<string> {
    // Für lokale Dateien verwenden wir die filesystem API-Route mit action=binary
    return this.getApiUrl(`/api/storage/filesystem?action=binary&fileId=${encodeURIComponent(itemId)}&libraryId=${this.library.id}`);
  }

  async getDownloadUrl(itemId: string): Promise<string> {
    // Für lokale Dateien ist die Download-URL identisch mit der Streaming-URL
    return this.getStreamingUrl(itemId);
  }
}

/**
 * Client-seitiger Proxy-Provider fuer Nextcloud.
 * Analog zum LocalStorageProvider, ruft aber /api/storage/nextcloud auf.
 * Credentials liegen ausschliesslich server-seitig (in library.config.nextcloud).
 */
class NextcloudClientProvider implements StorageProvider {
  private library: ClientLibrary;
  private baseUrl: string;
  private userEmail: string | null = null;
  // Deduplizierung paralleler Anfragen (gleicher Ordner → nur 1 Request)
  private pendingRequests: Map<string, Promise<StorageItem[]>> = new Map();

  constructor(library: ClientLibrary, baseUrl?: string) {
    this.library = library;
    this.baseUrl = baseUrl || '';
  }

  isAuthenticated(): boolean {
    return true;
  }

  setUserEmail(email: string) {
    this.userEmail = email;
  }

  get name() {
    return 'Nextcloud (WebDAV)';
  }

  get id() {
    return this.library.id;
  }

  private getApiUrl(path: string): string {
    const url = `${this.baseUrl}${path}`;
    if (this.userEmail) {
      const sep = url.includes('?') ? '&' : '?';
      return `${url}${sep}email=${encodeURIComponent(this.userEmail)}`;
    }
    return url;
  }

  async listItemsById(folderId: string): Promise<StorageItem[]> {
    // Deduplizierung: Gleichzeitige Anfragen für denselben Ordner zusammenführen
    const requestKey = `${this.library.id}:${folderId}`;
    const existing = this.pendingRequests.get(requestKey);
    if (existing) {
      return existing;
    }

    const requestPromise = (async () => {
      const url = this.getApiUrl(`/api/storage/nextcloud?action=list&fileId=${encodeURIComponent(folderId)}&libraryId=${encodeURIComponent(this.library.id)}`);
      const res = await fetch(url, { cache: 'no-store' });
      if (!res.ok) {
        // 429 Rate-Limit: Spezifischen Fehler werfen, damit der StorageContext ihn erkennt
        if (res.status === 429) {
          const err = new Error('Nextcloud Rate-Limit erreicht. Bitte kurz warten.');
          (err as unknown as { code: string }).code = 'RATE_LIMITED';
          throw err;
        }
        throw new Error(`Fehler beim Laden (${res.status})`);
      }
      return res.json() as Promise<StorageItem[]>;
    })();

    this.pendingRequests.set(requestKey, requestPromise);
    try {
      return await requestPromise;
    } finally {
      this.pendingRequests.delete(requestKey);
    }
  }

  async getItemById(fileId: string): Promise<StorageItem> {
    const url = this.getApiUrl(`/api/storage/nextcloud?action=get&fileId=${encodeURIComponent(fileId)}&libraryId=${encodeURIComponent(this.library.id)}`);
    const res = await fetch(url);
    if (!res.ok) throw new Error('Fehler beim Laden des Items');
    return res.json();
  }

  async createFolder(parentId: string, name: string): Promise<StorageItem> {
    const url = this.getApiUrl(`/api/storage/nextcloud?action=createFolder&fileId=${encodeURIComponent(parentId)}&libraryId=${encodeURIComponent(this.library.id)}`);
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name }),
    });
    if (!res.ok) throw new Error('Fehler beim Erstellen des Ordners');
    return res.json();
  }

  async deleteItem(fileId: string): Promise<void> {
    const url = this.getApiUrl(`/api/storage/nextcloud?fileId=${encodeURIComponent(fileId)}&libraryId=${encodeURIComponent(this.library.id)}`);
    const res = await fetch(url, { method: 'DELETE' });
    if (!res.ok) throw new Error('Fehler beim Loeschen');
  }

  async moveItem(fileId: string, newParentId: string): Promise<void> {
    const url = this.getApiUrl(`/api/storage/nextcloud?fileId=${encodeURIComponent(fileId)}&newParentId=${encodeURIComponent(newParentId)}&libraryId=${encodeURIComponent(this.library.id)}`);
    const res = await fetch(url, { method: 'PATCH' });
    if (!res.ok) throw new Error('Fehler beim Verschieben');
  }

  async renameItem(itemId: string, newName: string): Promise<StorageItem> {
    const url = this.getApiUrl(`/api/storage/nextcloud?action=rename&fileId=${encodeURIComponent(itemId)}&libraryId=${encodeURIComponent(this.library.id)}`);
    const res = await fetch(url, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: newName }),
    });
    if (!res.ok) throw new Error('Fehler beim Umbenennen');
    return res.json();
  }

  async uploadFile(parentId: string, file: File): Promise<StorageItem> {
    const formData = new FormData();
    formData.append('file', file, file.name);
    const url = this.getApiUrl(`/api/storage/nextcloud?action=upload&fileId=${encodeURIComponent(parentId)}&libraryId=${encodeURIComponent(this.library.id)}`);
    const res = await fetch(url, { method: 'POST', body: formData });
    if (!res.ok) throw new Error('Fehler beim Upload');
    return res.json();
  }

  async getBinary(fileId: string): Promise<{ blob: Blob; mimeType: string }> {
    const url = this.getApiUrl(`/api/storage/nextcloud?action=binary&fileId=${encodeURIComponent(fileId)}&libraryId=${encodeURIComponent(this.library.id)}`);
    const res = await fetch(url);
    if (!res.ok) throw new Error('Fehler beim Laden der Binaerdaten');
    const blob = await res.blob();
    return { blob, mimeType: res.headers.get('Content-Type') || 'application/octet-stream' };
  }

  async getPathById(itemId: string): Promise<string> {
    const url = this.getApiUrl(`/api/storage/nextcloud?action=path&fileId=${encodeURIComponent(itemId)}&libraryId=${encodeURIComponent(this.library.id)}`);
    const res = await fetch(url);
    if (!res.ok) throw new Error('Fehler beim Laden des Pfads');
    return res.text();
  }

  async getPathItemsById(itemId: string): Promise<StorageItem[]> {
    if (itemId === 'root') {
      return [{ id: 'root', parentId: '', type: 'folder', metadata: { name: 'root', size: 0, modifiedAt: new Date(), mimeType: 'application/folder' } }];
    }
    // Pfad aufloesen und Ordner iterativ laden (wie LocalStorageProvider)
    const path = await this.getPathById(itemId);
    const segments = path.split('/').filter(Boolean);
    let parentId = 'root';
    const pathItems: StorageItem[] = [];
    for (const segment of segments) {
      const children = await this.listItemsById(parentId);
      const folder = children.find(c => c.metadata.name === segment && c.type === 'folder');
      if (!folder) break;
      pathItems.push(folder);
      parentId = folder.id;
    }
    return [{ id: 'root', parentId: '', type: 'folder', metadata: { name: 'root', size: 0, modifiedAt: new Date(), mimeType: 'application/folder' } }, ...pathItems];
  }

  async validateConfiguration(): Promise<StorageValidationResult> {
    return { isValid: true };
  }

  async getStreamingUrl(itemId: string): Promise<string> {
    return this.getApiUrl(`/api/storage/nextcloud?action=binary&fileId=${encodeURIComponent(itemId)}&libraryId=${this.library.id}`);
  }

  async getDownloadUrl(itemId: string): Promise<string> {
    return this.getStreamingUrl(itemId);
  }
}

/**
 * Library-Sicht der Factory. Im Server-Kontext mischt `toFactoryLibrary`
 * (src/lib/storage-connections/library-storage.ts) die Zugangsdaten der
 * Speicher-Verbindung in `config` und traegt Verbindungs-Id und -Stand als
 * Cache-Fingerabdruck ohne Geheimnisse ein.
 */
export interface FactoryLibrary extends ClientLibrary {
  storageConnectionUpdatedAt?: string;
}

export class StorageFactory {
  private static instance: StorageFactory;
  private libraries: FactoryLibrary[] = [];
  private providers = new Map<string, StorageProvider>();
  // Config-Fingerprint je gecachtem Provider: weicht er ab (z.B. neue Credentials
  // oder geaenderter Pfad), wird der Provider neu gebaut statt wiederverwendet.
  private providerConfigKeys = new Map<string, string>();
  private apiBaseUrl: string | null = null;
  private userEmail: string | null = null;
  // Server-Kontext: true → direkte Provider (WebDAV) statt HTTP-Proxies erstellen.
  // Nötig, weil Server-zu-Server-Aufrufe keine Clerk-Session haben.
  private serverContext = false;

  private constructor() {}

  static getInstance(): StorageFactory {
    if (!StorageFactory.instance) {
      StorageFactory.instance = new StorageFactory();
    }
    return StorageFactory.instance;
  }

  // Setzt die Basis-URL für API-Anfragen, wichtig für serverseitige Aufrufe
  setApiBaseUrl(baseUrl: string) {
    this.apiBaseUrl = baseUrl;
  }

  /**
   * Aktiviert den Server-Kontext.
   * Im Server-Kontext werden direkte Provider (z.B. NextcloudProvider via WebDAV)
   * statt HTTP-Proxies erstellt, da Server-zu-Server-Aufrufe keine Clerk-Session haben.
   */
  setServerContext(isServer: boolean) {
    this.serverContext = isServer;
  }

  /**
   * Setzt die Benutzer-E-Mail für alle Provider
   * Wichtig für Client-zu-Server API-Aufrufe
   */
  setUserEmail(email: string) {
    this.userEmail = email;
    // Update existing providers
    this.providers.forEach((provider) => {
      if ('setUserEmail' in provider && typeof provider.setUserEmail === 'function') {
        (provider as unknown as { setUserEmail?: (e: string) => void }).setUserEmail?.(email);
      }
    });
  }

  setLibraries(libraries: FactoryLibrary[]) {
    if (libraries.length === 0) {
      // Bibliotheksliste nicht leeren, wenn eine neue leere Liste übergeben wird
      // Dies verhindert Probleme, wenn die Komponente mit einer leeren Liste initialisiert wird
      return;
    }
    
    this.libraries = libraries;
    
    // Die Provider nur zurücksetzen, wenn sich die IDs der Bibliotheken geändert haben
    // Dies verhindert unnötiges Neuladen bei redundanten setLibraries-Aufrufen
    const currentProviderIds = Array.from(this.providers.keys());
    const newLibraryIds = libraries.map(lib => lib.id);
    
    const hasChanges = currentProviderIds.some(id => !newLibraryIds.includes(id)) ||
                       newLibraryIds.some(id => !currentProviderIds.includes(id));
    
    if (hasChanges) {
      this.providers.clear();
      this.providerConfigKeys.clear();
    }
  }

  /**
   * Eine einzelne Library nach dem Speichern (PATCH) in der Factory nachziehen.
   *
   * Hintergrund: Der Jotai-Zustand wird nach dem Speichern aktualisiert, die
   * Factory hielt aber weiter die alte Kopie (z. B. Typ `local` statt
   * `nextcloud`) und baute daraus den falschen Provider — der Verzeichnis-
   * Picker rief dann `/api/storage/filesystem` fuer eine Nextcloud-Library.
   * Der gecachte Provider wird verworfen; `getProvider` baut ihn aus der
   * neuen Config neu.
   */
  updateLibrary(library: FactoryLibrary): void {
    const index = this.libraries.findIndex(lib => lib.id === library.id);
    if (index >= 0) {
      this.libraries[index] = library;
    } else {
      this.libraries.push(library);
    }
    this.providers.delete(library.id);
    this.providerConfigKeys.delete(library.id);
  }

  // Löscht einen bestimmten Provider aus dem Cache, um eine Neuinitialisierung zu erzwingen
  async clearProvider(libraryId: string): Promise<void> {
    console.log(`StorageFactory: Lösche Provider für Bibliothek ${libraryId} aus dem Cache`);
    
    // Zusätzliche Debugging-Informationen
    const existingProvider = this.providers.get(libraryId);
    const library = this.libraries.find(lib => lib.id === libraryId);
    
    if (existingProvider) {
      console.log(`StorageFactory: Lösche Provider-Details:`, {
        providerId: libraryId,
        providerName: existingProvider.name,
        cachedLibraryPath: (existingProvider as LibraryPathProvider)._libraryPath || 'nicht verfügbar',
        aktuelleBibliothekPath: library?.path || 'nicht verfügbar',
        zeitpunkt: new Date().toISOString()
      });
    } else {
      console.log(`StorageFactory: Kein Provider im Cache für Bibliothek ${libraryId}`);
    }
    
    this.providers.delete(libraryId);
    this.providerConfigKeys.delete(libraryId);
    console.log(`StorageFactory: Provider für ${libraryId} wurde aus dem Cache entfernt`);
  }

  /** Bekannte Library der Factory (z. B. fuer den Token-Geltungsbereich im Browser). */
  getLibrary(libraryId: string): FactoryLibrary | undefined {
    return this.libraries.find(lib => lib.id === libraryId);
  }

  /**
   * Fingerprint aus den provider-relevanten Feldern. Liegt die Library auf
   * einer Speicher-Verbindung (nextcloud/onedrive seit Teil A), besteht er aus
   * Typ, Pfad, Kontext, Verbindungs-Id und -Stand — die Config mit den
   * Geheimnissen geht nicht mehr in den Schluessel ein. Sonst (local, inbox)
   * wie bisher aus Typ, Pfad, Config und Kontext. Weicht der Key ab, baut
   * `getProvider` den Provider neu, statt den Cache vorsorglich zu leeren.
   */
  private buildProviderConfigKey(library: FactoryLibrary): string {
    if (library.storageConnectionId) {
      return JSON.stringify({
        type: library.type,
        path: library.path ?? '',
        server: this.serverContext,
        connectionId: library.storageConnectionId,
        connectionUpdatedAt: library.storageConnectionUpdatedAt ?? '',
      });
    }
    return JSON.stringify({
      type: library.type,
      path: library.path ?? '',
      server: this.serverContext,
      config: library.config ?? {},
    });
  }

  async getProvider(libraryId: string): Promise<StorageProvider> {
    // Library zuerst aufloesen: der Cache ist config-bewusst, wir brauchen die
    // aktuelle Config, um den gecachten Provider zu validieren.
    const library = this.libraries.find(lib => lib.id === libraryId);
    if (!library) {
      console.error(`StorageFactory: Bibliothek ${libraryId} nicht gefunden!`);
      console.log(`StorageFactory: Verfügbare Bibliotheken:`, this.libraries.map(lib => ({
        id: lib.id,
        label: lib.label
      })));
      
      // Spezifischen Fehler werfen, den wir später abfangen können
      const error = new Error(`Bibliothek ${libraryId} nicht gefunden`);
      error.name = 'LibraryNotFoundError';
      interface LibraryNotFoundError extends Error {
        errorCode: string;
        libraryId: string;
      }
      const typedError = error as LibraryNotFoundError;
      typedError.errorCode = 'LIBRARY_NOT_FOUND';
      typedError.libraryId = libraryId;
      throw typedError;
    }

    // Config-bewusster Cache: gecachten Provider nur wiederverwenden, wenn Typ,
    // Pfad, Config und Kontext unveraendert sind. So bleibt der Provider ueber den
    // ganzen Batch erhalten, ohne dass veraltete Credentials zurueckkommen.
    const configKey = this.buildProviderConfigKey(library);
    const cached = this.providers.get(libraryId);
    if (cached && this.providerConfigKeys.get(libraryId) === configKey) {
      return cached;
    }

    // Create provider based on library type
    let provider: StorageProvider;
    switch (library.type) {
      case 'local':
        if (this.serverContext) {
          // Server-Kontext: direkter Node-fs-Provider statt HTTP-Proxy (kein
          // Clerk-Session noetig). Ermoeglicht serverseitiges Schreiben in lokale
          // Libraries, u.a. Promote (Inbox -> lokales Archiv, KI-2). Dynamischer
          // Import, damit `fs` nicht im Client-Bundle landet.
          if (!library.path || library.path.trim().length === 0) {
            throw new Error('Lokale Library hat keinen Speicherpfad konfiguriert.');
          }
          const { FileSystemProvider } = await import('./filesystem-provider');
          provider = new FileSystemProvider(library.path);
        } else {
          // Client-Kontext: HTTP-Proxy, der /api/storage/filesystem (mit Session) aufruft.
          provider = new LocalStorageProvider(library, this.apiBaseUrl || undefined);
        }
        // Set user email if available
        if (this.userEmail && 'setUserEmail' in (provider as unknown as { setUserEmail?: (e: string) => void })) {
          (provider as unknown as { setUserEmail?: (e: string) => void }).setUserEmail?.(this.userEmail);
          //console.log(`StorageFactory: User-Email an LocalStorageProvider gesetzt`);
        }
        break;
      case 'onedrive': {
        const oneDrive = new OneDriveProvider(library, this.apiBaseUrl || undefined);
        // Set user email if available
        if (this.userEmail) {
          oneDrive.setUserEmail(this.userEmail);
        }
        // Server-Kontext: Token-Laden/-Speichern als direkter DB-Zugriff statt
        // HTTP-Selbst-Aufruf (Testsession 25.08.2026 §2.1). Dynamischer Import,
        // damit MongoDB nicht im Client-Bundle landet (Muster wie 'local'/'nextcloud').
        if (this.serverContext && this.userEmail) {
          const { createDbTokenStore } = await import('./onedrive/token-db');
          oneDrive.setTokenStore(createDbTokenStore(this.userEmail, library.id));
        }
        provider = oneDrive;
        break;
      }
      case 'nextcloud':
        if (this.serverContext) {
          // Server-Kontext: Direkt den WebDAV-Provider erstellen (kein HTTP-Proxy nötig).
          // Dynamischer Import, damit das webdav-Paket nicht im Client-Bundle landet.
          const { NextcloudProvider } = await import('./nextcloud-provider');
          const nc = (library.config as Record<string, unknown>)?.nextcloud as
            | { webdavUrl?: string; username?: string; appPassword?: string }
            | undefined;

          const missing: string[] = [];
          if (!nc?.webdavUrl) missing.push('webdavUrl');
          if (!nc?.username) missing.push('username');
          if (!nc?.appPassword) missing.push('appPassword');

          if (missing.length > 0) {
            throw new Error(
              `Nextcloud-Zugangsdaten unvollständig (${missing.join(', ')}). ` +
              `Die Library liegt auf einer Speicher-Verbindung; bitte unter Mein Konto → Speicher-Verbindungen prüfen.`
            );
          }

          // library.path als Basispfad uebergeben (analog zum OneDrive-/Filesystem-Provider)
          provider = new NextcloudProvider(nc!.webdavUrl!, nc!.username!, nc!.appPassword!, library.id, library.path);
        } else {
          // Client-Kontext: HTTP-Proxy verwenden, der /api/storage/nextcloud aufruft
          provider = new NextcloudClientProvider(library, this.apiBaseUrl || undefined);
        }
        if (this.userEmail && 'setUserEmail' in (provider as unknown as { setUserEmail?: (e: string) => void })) {
          (provider as unknown as { setUserEmail?: (e: string) => void }).setUserEmail?.(this.userEmail);
        }
        break;
      case 'inbox': {
        // Interner, NUR serverseitig konstruierter Inbox-Provider (ADR-0004 II):
        // duenner, content-adressierter Blob-Bereich; kein Client-Proxy.
        // Dynamischer Import, damit @azure/storage-blob nicht im Client-Bundle landet.
        // Ablage nach KS_MEDIA_MODE (Welle O2): Azure Blob oder Ordner auf dem Geraet.
        if (!this.serverContext) {
          throw new Error('Inbox-Provider ist nur im Server-Kontext verfügbar (kein Client-Proxy).');
        }
        const { InboxBlobProvider } = await import('./inbox/inbox-blob-provider');
        const { createMediaStore } = await import('@/lib/media/create-media-store');
        const inboxConfig = (library.config as unknown as StorageConfig | undefined) ?? null;
        provider = new InboxBlobProvider(library.id, createMediaStore(inboxConfig));
        break;
      }
      default:
        console.warn(`StorageFactory: Nicht unterstützter Bibliothekstyp "${library.type}" für Bibliothek "${library.label}"`);
        console.info(`StorageFactory: Unterstützte Typen: ${getSupportedLibraryTypesString()}`);
        
        // Spezifischen Fehler werfen, den wir graceful handhaben können
        const error = new Error(`Bibliothekstyp "${library.type}" wird noch nicht unterstützt. Unterstützte Typen: ${getSupportedLibraryTypesString()}`);
        error.name = 'UnsupportedLibraryTypeError';
        interface UnsupportedLibraryTypeError extends Error {
          errorCode: string;
          libraryType: string;
          libraryId: string;
        }
        const typedError = error as UnsupportedLibraryTypeError;
        typedError.errorCode = 'UNSUPPORTED_LIBRARY_TYPE';
        typedError.libraryType = library.type;
        typedError.libraryId = library.id;
        throw typedError;
    }

    // Cache provider + zugehoerigen Config-Fingerprint
    this.providers.set(libraryId, provider);
    this.providerConfigKeys.set(libraryId, configKey);
    return provider;
  }
} 