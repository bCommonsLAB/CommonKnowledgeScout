/**
 * @fileoverview OneDrive Provider - Microsoft OneDrive Storage Implementation
 * 
 * @description
 * OneDriveProvider implements the StorageProvider interface for Microsoft OneDrive.
 * Handles OAuth authentication, token management, and file/folder operations through
 * the Microsoft Graph API. Supports token refresh and automatic authentication.
 * 
 * @module storage
 * 
 * @exports
 * - OneDriveProvider: OneDrive storage provider implementation
 * 
 * @usedIn
 * - src/lib/storage/storage-factory.ts: Created by factory for OneDrive libraries
 * - src/app/api/auth/onedrive: OneDrive authentication routes
 * - src/app/api/storage: Storage API routes
 * 
 * @dependencies
 * - @/lib/storage/types: StorageProvider interface and types
 * - @/types/library: ClientLibrary type definition
 */

import { StorageProvider, StorageItem, StorageValidationResult, StorageError, StorageItemMetadata, SPEICHER_NICHT_VERBUNDEN } from './types';
import type { StorageUpdateOptions, StorageUpdateResult, StorageVersioning } from './types';
import type { StorageCapabilities, StorageCapabilityInfo, StorageZugriffe, ZugriffeErgebnis } from './types';
import { liesOneDriveZugriffe } from './onedrive/zugriffe';
import { StorageVersionConflictError } from './types';
import { ClientLibrary } from '@/types/library';
import { FileLogger } from '@/lib/debug/logger';
import { meldeImBrowser } from '@/lib/urheberschaft/melde-im-browser';
import * as process from 'process';
import { relativerPfad } from './onedrive/relativer-pfad';
import { extractGraphEndpoint, parseRetryAfter } from './onedrive/errors';
import type { OneDriveTokenStore } from './onedrive/token-store';
import { oneDriveTokenStorageKey, resolveOneDriveTokenScope } from './onedrive/browser-token-key';
import { OneDriveGrenze, pruefeOneDriveKennung, type OneDriveBasis, type OneDriveOrt } from './onedrive/grenze';
import { pruefeEintragsname, pruefeRelativenPfad } from './library-grenze';

interface OneDriveFile {
  id: string;
  name: string;
  size: number;
  lastModifiedDateTime: string;
  /**
   * Erstellungszeitpunkt laut Graph (A1). Fehlt, wenn ein Aufrufpfad ihn
   * nicht mit `$select` anfordert — dann bleibt `createdAt` undefiniert.
   */
  createdDateTime?: string;
  /**
   * Concurrency-Token von Graph. Aendert sich bei JEDER Aenderung (Inhalt
   * ODER Metadaten) und ist der Wert, den `If-Match` akzeptiert. Der `cTag`
   * traefe die reine Inhaltsaenderung genauer, taugt aber nicht als
   * If-Match-Bedingung — die Trennung Inhalt/Metadaten (Q4) gehoert deshalb
   * in `stat`, nicht in die Sperre.
   */
  eTag?: string;
  file?: { mimeType: string };
  folder?: { childCount: number };
  parentReference?: {
    id?: string;
    driveId?: string;
    path?: string;
  };
  /** Verknuepfung auf einen geteilten Ordner in einem anderen Laufwerk. */
  remoteItem?: OneDriveOrt['remoteItem'];
}

interface OneDriveItemResponse {
  value: OneDriveFile[];
  '@odata.nextLink'?: string;
}

interface TokenResponse {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  token_type: string;
}

/**
 * Ist der Wert ein lesbarer ISO-Zeitstempel? (A1)
 *
 * Graph liefert `createdDateTime` nicht auf jedem Aufrufpfad. Ein fehlender
 * oder unlesbarer Wert bleibt UNDEFINIERT — ein `Invalid Date` waere
 * schlimmer als gar keine Angabe, weil er sich wie ein Datum anfuehlt.
 */
function gueltigesDatum(wert: string | undefined): boolean {
  if (typeof wert !== 'string' || wert.trim() === '') return false
  return !Number.isNaN(new Date(wert).getTime())
}

/**
 * Vereinheitlicht eTag-Schreibweisen (Anfuehrungszeichen, schwache eTags).
 *
 * Graph liefert den eTag typischerweise als `"{GUID},{n}"` — mit
 * Anfuehrungszeichen im Wert. Verglichen wird nur auf Gleichheit; ohne
 * Normalisierung waere derselbe Stand je nach Aufrufpfad mal gleich, mal
 * ungleich.
 */
function normalizeEtag(etag: string): string {
  return etag.replace(/^W\//, '').replace(/^"|"$/g, '');
}

/**
 * OneDrive Provider
 * Implementiert die StorageProvider-Schnittstelle für Microsoft OneDrive
 */
export class OneDriveProvider implements StorageProvider, StorageVersioning, StorageCapabilities, StorageZugriffe {
  private library: ClientLibrary;
  private baseUrl: string;
  private userEmail: string | null = null;
  private baseFolderId: string | null = null;
  private basePath: string = '';
  /** Der Zugang endet am Library-Ordner: jede Methode prueft hierueber (Contract §11). */
  private readonly grenze: OneDriveGrenze;
  private accessToken: string | null = null;
  private refreshToken: string | null = null;
  private tokenExpiry: number = 0;
  private authenticated: boolean = false;
  private oauthDefaults: {
    tenantId: string;
    clientId: string;
    clientSecret: string;
    redirectUri: string;
  } | null = null;
  
  // Neu: Token-Refresh Promise für Debouncing
  private refreshPromise: Promise<void> | null = null;
  // Neu: Flag für Token-Löschung
  private clearingTokens: boolean = false;
  // Performance: Cache für zuletzt gespeicherte Tokens (verhindert unnötige DB-Schreibvorgänge)
  private lastSavedTokenHash: string | null = null;
  // Performance: Debounce-Timer für DB-Schreibvorgänge (nur im Client-Kontext)
  private saveToDbTimer: ReturnType<typeof setTimeout> | null = null;
  // Performance: Cache für Token-Validierung (verhindert wiederholte Prüfungen innerhalb kurzer Zeit)
  private tokenValidationCache: { timestamp: number; token: string } | null = null;
  private readonly TOKEN_VALIDATION_CACHE_MS = 1000; // 1 Sekunde Cache
  // Performance: Request-Deduplizierung für parallele listItemsById-Aufrufe
  private pendingListRequests: Map<string, Promise<StorageItem[]>> = new Map();
  // Rate-Limit: Cache für letzte Rate-Limit-Fehler
  private rateLimitInfo: { retryAfter: number; timestamp: number } | null = null;
  // Rate-Limit: Globale Request-Queue für Microsoft Graph API (max 4 gleichzeitige Requests)
  private requestQueue: Array<{ 
    resolve: (value: Response) => void; 
    reject: (error: unknown) => void; 
    url: string; 
    options: RequestInit;
    maxRetries: number;
    retryDelay: number;
  }> = [];
  private activeRequests = 0;
  private queueProcessing = false; // Flag, um zu verhindern, dass processRequestQueue mehrfach parallel läuft
  // Microsoft Graph API Limits:
  // - 4 gleichzeitige Verbindungen pro Benutzerkonto (strikt)
  // - 10.000 Requests pro 10 Minuten pro App-ID
  // Wir verwenden ein globales Limit pro Provider-Instanz, das niedriger ist als das App-Limit
  private readonly MAX_CONCURRENT_REQUESTS = 4; // Per User Limit (Microsoft Graph API)
  private readonly MAX_CONCURRENT_REQUESTS_GLOBAL = 20; // Globales Limit pro Provider-Instanz (kann erhöht werden)
  private readonly MIN_REQUEST_DELAY_MS = 100; // Mindestabstand zwischen Requests (100ms = max 10 Requests/Sekunde)
  private lastRequestTime = 0;
  // Telemetrie: Tracking für Rate-Limit-Events
  private rateLimitEvents: Array<{ timestamp: number; endpoint: string; retryAfter: number; statusCode: number }> = [];
  private readonly MAX_TELEMETRY_EVENTS = 100; // Max Anzahl gespeicherter Events

  constructor(library: ClientLibrary, baseUrl?: string) {
    this.library = library;
    // Im Server-Kontext kann baseUrl übergeben werden, sonst relative URL verwenden
    this.baseUrl = baseUrl || '';
    this.grenze = new OneDriveGrenze(library.id, () => this.ladeBasis(), (id) => this.ladeOrt(id));
    // loadTokens ist jetzt async, aber wir können nicht await im Constructor verwenden
    // Daher wird es beim ersten ensureAccessToken aufgerufen
    this.loadOAuthDefaults(); // Lade OAuth-Standardwerte
  }

  get name() {
    return 'Microsoft OneDrive';
  }

  get id() {
    return this.library.id;
  }

  /**
   * Erstellt eine absolute oder relative API-URL je nach Kontext
   */
  private getApiUrl(path: string): string {
    return `${this.baseUrl}${path}`;
  }

  setUserEmail(email: string) {
    this.userEmail = email;
  }

  // Server-Kontext: direkter DB-Zugriff auf die Token-Ablage (Testsession
  // 25.08.2026 §2.1 — vorher lief jedes Token-Laden/-Speichern als
  // HTTP-Selbst-Aufruf durch den eigenen Next-Server). Injiziert die
  // StorageFactory; ohne Injektion bleibt der HTTP-Weg als benannter Rueckfall.
  private tokenStore: OneDriveTokenStore | null = null;

  setTokenStore(store: OneDriveTokenStore) {
    this.tokenStore = store;
  }

  /** localStorage-Schluessel je Speicher-Verbindung (Teil A), nie je Library; wirft ohne Bindung. */
  private tokenStorageKey(): string {
    return oneDriveTokenStorageKey(resolveOneDriveTokenScope(this.library));
  }

  /**
   * Browser ohne Tokens: holt sie von der Speicher-Verbindung (Login auf der
   * Konto-Seite) und legt sie in localStorage ab. false = dort auch keine
   * (Anmeldung erforderlich). Auf dem Server nur der aktuelle Stand.
   */
  public async ensureBrowserTokens(): Promise<boolean> {
    if (typeof window === 'undefined') return this.authenticated;
    this.tryHydrateTokensFromLocalStorage();
    if (this.accessToken) return true;
    try {
      const response = await fetch(this.getApiUrl(`/api/libraries/${this.library.id}/tokens`));
      if (response.status === 404) return false;
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = (await response.json()) as { accessToken?: string; refreshToken?: string; tokenExpiry?: number };
      if (!data.accessToken || !data.refreshToken) return false;
      const expiry = Number(data.tokenExpiry || 0) * 1000;
      localStorage.setItem(this.tokenStorageKey(), JSON.stringify({ accessToken: data.accessToken, refreshToken: data.refreshToken, expiry }));
      this.accessToken = data.accessToken;
      this.refreshToken = data.refreshToken;
      this.tokenExpiry = expiry;
      this.authenticated = true;
      return true;
    } catch (error) {
      console.error('[OneDriveProvider] Tokens der Speicher-Verbindung nicht abrufbar:', error);
      return false;
    }
  }

  private normalizeBasePath(input: string | undefined): string {
    if (!input) return '';
    const trimmed = input.trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
    return trimmed ? `/${pruefeRelativenPfad(trimmed, this.id)}` : '';
  }

  /** Ort eines Elements laut Graph (Grundlage der Grenzpruefung). */
  private async ladeOrt(id: string): Promise<OneDriveOrt> {
    const accessToken = await this.ensureAccessToken();
    const url = `https://graph.microsoft.com/v1.0/me/drive/items/${encodeURIComponent(id)}?$select=id,parentReference,remoteItem`;
    const response = await this.fetchWithRetry(url, { headers: { Authorization: `Bearer ${accessToken}` } });
    if (response.ok) return await response.json() as OneDriveOrt;
    if (response.status === 404) throw new StorageError('Datei oder Ordner nicht gefunden', 'NOT_FOUND', this.id);
    const errorData = await response.json().catch(() => null) as { error?: { message?: string } } | null;
    throw new StorageError(
      `Zugehoerigkeit zur Library nicht pruefbar: ${errorData?.error?.message || response.statusText}`,
      response.status === 401 ? 'AUTH_ERROR' : 'API_ERROR',
      this.id,
    );
  }

  /** Kennung und Laufwerk des Library-Ordners. */
  private async ladeBasis(): Promise<OneDriveBasis> {
    await this.ensureBaseFolderResolved();
    const ganzesLaufwerk = this.baseFolderId === null || this.baseFolderId === 'root';
    const ort = ganzesLaufwerk ? await this.ladeLaufwerkswurzel() : await this.ladeOrt(this.baseFolderId as string);
    // Ist der Library-Ordner ein geteilter Ordner aus einem anderen Laufwerk, zaehlt der Ort dort.
    const id = ort.remoteItem ? ort.remoteItem.id : ort.id;
    const driveId = (ort.remoteItem ?? ort).parentReference?.driveId;
    if (!id || !driveId) throw new StorageError('Das Laufwerk des Library-Ordners ist nicht feststellbar', 'API_ERROR', this.id);
    return { id, driveId, ganzesLaufwerk };
  }

  private async ladeLaufwerkswurzel(): Promise<OneDriveOrt> {
    const accessToken = await this.ensureAccessToken();
    const response = await this.fetchWithRetry('https://graph.microsoft.com/v1.0/me/drive/root?$select=id,parentReference', {
      headers: { Authorization: `Bearer ${accessToken}` }
    });
    if (!response.ok) throw new StorageError(`Laufwerk nicht lesbar: ${response.statusText}`, 'API_ERROR', this.id);
    return await response.json() as OneDriveOrt;
  }

  /** Geprueftes Ziel fuer neue Eintraege: Graph-Adresse des Elternordners. */
  private async ordnerAdresse(parentId: string): Promise<string> {
    await this.ensureBaseFolderResolved();
    if (parentId !== 'root') {
      await this.grenze.pruefe(parentId);
      return `https://graph.microsoft.com/v1.0/me/drive/items/${encodeURIComponent(parentId)}`;
    }
    return this.baseFolderId && this.baseFolderId !== 'root'
      ? `https://graph.microsoft.com/v1.0/me/drive/items/${encodeURIComponent(this.baseFolderId)}`
      : 'https://graph.microsoft.com/v1.0/me/drive/root';
  }

  private async ensureBaseFolderResolved(): Promise<void> {
    // Resolve once per provider lifecycle
    if (this.baseFolderId !== null) return;
    const configured = this.normalizeBasePath(this.library.path);
    this.basePath = configured;
    // If no base path configured, use root
    if (!configured) {
      this.baseFolderId = 'root';
      return;
    }

    const accessToken = await this.ensureAccessToken();
    // Try to resolve the configured path to an item id
    const tryResolve = async (): Promise<string | null> => {
      const url = `https://graph.microsoft.com/v1.0/me/drive/root:${configured.split('/').map(encodeURIComponent).join('/')}`;
      const res = await this.fetchWithRetry(url, { headers: { Authorization: `Bearer ${accessToken}` } });
      if (res.ok) {
        const data = await res.json() as { id?: string };
        return data.id ?? null;
      }
      if (res.status === 404) return null;
      // Other errors
      const txt = await res.text().catch(() => '');
      throw new StorageError(`Fehler beim Auflösen des Basisordners: ${txt || res.statusText}`,'API_ERROR', this.id);
    };

    const id: string | null = await tryResolve();
    if (id) {
      this.baseFolderId = id;
      return;
    }

    // Create path recursively
    const segments = configured.split('/').filter(Boolean);
    let parentId: string | 'root' = 'root';
    for (const segment of segments) {
      // Try to find child under parent
      let childId: string | null = null;
      const listUrl = parentId === 'root'
        ? 'https://graph.microsoft.com/v1.0/me/drive/root/children'
        : `https://graph.microsoft.com/v1.0/me/drive/items/${encodeURIComponent(parentId)}/children`;
      const listRes = await this.fetchWithRetry(listUrl, { headers: { Authorization: `Bearer ${accessToken}` } });
      if (listRes.ok) {
        const data = await listRes.json() as { value?: Array<{ id: string; name: string; folder?: unknown }> };
        const match = (data.value || []).find(x => x.name === segment && x.folder);
        if (match) childId = match.id;
      }
      if (!childId) {
        const createUrl = parentId === 'root'
          ? 'https://graph.microsoft.com/v1.0/me/drive/root/children'
          : `https://graph.microsoft.com/v1.0/me/drive/items/${encodeURIComponent(parentId)}/children`;
        const createRes = await this.fetchWithRetry(createUrl, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({ name: segment, folder: {}, '@microsoft.graph.conflictBehavior': 'rename' })
        });
        if (!createRes.ok) {
          const txt = await createRes.text().catch(() => '');
          throw new StorageError(`Fehler beim Erstellen des Basisordners "${segment}": ${txt || createRes.statusText}`,'API_ERROR', this.id);
        }
        const created = await createRes.json() as { id: string };
        childId = created.id;
      }
      parentId = childId as string;
    }
    this.baseFolderId = parentId;
  }

  private async loadTokens(userEmailFromContext?: string): Promise<void> {
    // Verwende userEmail aus dem Kontext, falls verfügbar
    const effectiveEmail = userEmailFromContext || this.userEmail;
    
    console.log('[OneDriveProvider][loadTokens] Starte Token-Laden', {
      libraryId: this.library.id,
      userEmail: effectiveEmail,
      hasUserEmailFromContext: !!userEmailFromContext,
      hasUserEmail: !!this.userEmail,
      isServerContext: typeof window === 'undefined',
      baseUrl: this.baseUrl,
      configKeys: this.library.config ? Object.keys(this.library.config as Record<string, unknown>) : []
    });
    
    // Server-Kontext: Tokens der Speicher-Verbindung ueber den injizierten
    // Token-Store (Teil A). Ohne Store gibt es keinen Rueckweg mehr — kein
    // HTTP-Selbst-Aufruf, kein Lesen aus der Library-Config.
    if (typeof window === 'undefined') {
      if (!this.tokenStore) {
        console.error('[OneDriveProvider][loadTokens] Kein Token-Store injiziert — Provider bitte ueber getServerProvider/StorageFactory erzeugen', {
          libraryId: this.library.id,
        });
        return;
      }
      try {
        const tokens = await this.tokenStore.load();
        if (!tokens) {
          console.warn('[OneDriveProvider][loadTokens] Keine Tokens an der Speicher-Verbindung', { libraryId: this.library.id, userEmail: effectiveEmail });
          return;
        }
        this.accessToken = tokens.accessToken;
        this.refreshToken = tokens.refreshToken;
        // tokenExpiry liegt als Unix-Sekunden in der DB → intern Millisekunden
        const expirySeconds = Number(tokens.tokenExpiry || 0);
        this.tokenExpiry = expirySeconds > 1000000000000 ? expirySeconds : expirySeconds * 1000;
        this.authenticated = true;
      } catch (error) {
        console.error('[OneDriveProvider][loadTokens] ❌ Tokens der Speicher-Verbindung nicht lesbar:', {
          error: error instanceof Error ? error.message : String(error),
        });
      }
      return;
    }

    // Client-Kontext: Tokens aus localStorage (Schluessel je Verbindung),
    // sonst einmalig von der Verbindung holen (Login auf der Konto-Seite)
    try {
      const tokensJson = localStorage.getItem(this.tokenStorageKey());
      if (tokensJson) {
        const tokens = JSON.parse(tokensJson);
        this.accessToken = tokens.accessToken;
        this.refreshToken = tokens.refreshToken;
        this.tokenExpiry = tokens.expiry;
        this.authenticated = true;
        console.log(`[OneDriveProvider] Tokens für ${this.library.id} aus localStorage geladen`);
        return;
      }
    } catch (error) {
      console.error('[OneDriveProvider] Fehler beim Laden der Tokens aus localStorage:', error);
      return;
    }
    await this.ensureBrowserTokens();
  }

  private async saveTokens(accessToken: string, refreshToken: string, expiresIn: number) {
    // Konvertiere expiresIn (Sekunden) in Millisekunden und addiere aktuelle Zeit
    const expiry = Date.now() + (expiresIn * 1000);
    this.accessToken = accessToken;
    this.refreshToken = refreshToken;
    this.tokenExpiry = expiry;
    this.authenticated = true;

    // Client-Kontext: Tokens im localStorage persistieren
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(this.tokenStorageKey(), JSON.stringify({
          accessToken,
          refreshToken,
          expiry
        }));
        
        console.log('[OneDriveProvider] Tokens im localStorage gespeichert', {
          libraryId: this.library.id,
          expiresIn: `${expiresIn} Sekunden`,
          expiryTime: new Date(expiry).toISOString()
        });
        
        // WICHTIG: Speichere Tokens auch in der DB, damit Server-seitige Tests funktionieren
        try {
          const dbApiUrl = this.getApiUrl(`/api/libraries/${this.library.id}/tokens`);
          console.log('[OneDriveProvider][saveTokens] Speichere Tokens in DB...', {
            apiUrl: dbApiUrl,
            libraryId: this.library.id,
            hasAccessToken: !!accessToken,
            hasRefreshToken: !!refreshToken,
            tokenExpiry: Math.floor(expiry / 1000)
          });
          
          const dbResponse = await fetch(dbApiUrl, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ accessToken, refreshToken, tokenExpiry: Math.floor(expiry / 1000).toString() })
          });
          
          if (!dbResponse.ok) {
            const errorData = await dbResponse.json().catch(() => ({ error: 'Unknown error' }));
            console.error('[OneDriveProvider][saveTokens] ❌ Fehler beim Speichern der Tokens in der DB:', {
              status: dbResponse.status,
              statusText: dbResponse.statusText,
              error: errorData.error || errorData,
              responseText: await dbResponse.text().catch(() => 'Could not read response')
            });
          } else {
            const result = await dbResponse.json().catch(() => ({}));
            console.log('[OneDriveProvider][saveTokens] ✅ Tokens erfolgreich in der DB gespeichert', {
              success: result.success,
              libraryId: this.library.id
            });
          }
        } catch (dbError) {
          console.error('[OneDriveProvider][saveTokens] ❌ Exception beim Speichern der Tokens in der DB:', {
            error: dbError instanceof Error ? dbError.message : String(dbError),
            stack: dbError instanceof Error ? dbError.stack : undefined,
            libraryId: this.library.id
          });
        }
      } catch (error) {
        console.error('[OneDriveProvider] Fehler beim Speichern der Tokens im localStorage:', error);
      }
    }

    // Server-Kontext: Tokens in der Library-Konfiguration persistieren (DB)
    if (typeof window === 'undefined') {
      try {
        if (!this.tokenStore) throw new Error('Kein Token-Store injiziert — Tokens koennen auf dem Server nicht gespeichert werden');
        await this.tokenStore.save({ accessToken, refreshToken, tokenExpiry: Math.floor(expiry / 1000) });
      } catch (error) {
        console.error('[OneDriveProvider] Fehler beim Speichern der Tokens in der DB:', error);
      }
    }
  }

  private async clearTokens() {
    // Verhindere mehrfache gleichzeitige Aufrufe
    if (this.clearingTokens) {
      console.log('[OneDriveProvider] Token-Löschung läuft bereits, überspringe...');
      return;
    }
    this.clearingTokens = true;

    // Client: localStorage räumen
    if (typeof window !== 'undefined') {
      try {
        localStorage.removeItem(this.tokenStorageKey());
        console.log(`[OneDriveProvider] Tokens für ${this.library.id} aus localStorage entfernt`);
      } catch (error) {
        console.error('[OneDriveProvider] Fehler beim Entfernen der Tokens aus localStorage:', error);
      }
    }

    // Server: DB-Eintrag löschen
    if (typeof window === 'undefined') {
      try {
        if (!this.tokenStore) throw new Error('Kein Token-Store injiziert — Tokens koennen auf dem Server nicht entfernt werden');
        await this.tokenStore.clear();
      } catch (error) {
        console.error('[OneDriveProvider] Fehler beim Entfernen der Tokens in der DB:', error);
      }
    }

    this.clearingTokens = false;
    
    // Setze lokale Variablen zurück
    this.accessToken = null;
    this.refreshToken = null;
    this.tokenExpiry = 0;
    this.authenticated = false;
  }

  private async loadOAuthDefaults() {
    try {
      // Im Server-Kontext (kein window-Objekt) die Umgebungsvariable direkt lesen
      if (typeof window === 'undefined') {
        const redirectUri = process.env.MS_REDIRECT_URI || '';
        if (redirectUri) {
          this.oauthDefaults = {
            tenantId: '',
            clientId: '',
            clientSecret: '',
            redirectUri
          };
          console.log('[OneDriveProvider] OAuth-Defaults aus Umgebungsvariablen geladen (Server-Kontext)');
        }
        return;
      }
      
      // Im Client-Kontext den API-Call machen
      const response = await fetch(this.getApiUrl('/api/settings/oauth-defaults'));
      if (response.ok) {
        const data = await response.json();
        if (data.hasDefaults) {
          this.oauthDefaults = data.defaults;
          console.log('[OneDriveProvider] OAuth-Defaults geladen');
        }
      }
    } catch (error) {
      console.error('[OneDriveProvider] Fehler beim Laden der OAuth-Defaults:', error);
    }
  }

  private getConfigValue(key: 'tenantId' | 'clientId' | 'clientSecret' | 'redirectUri'): string {
    // Erst in der Bibliotheks-Konfiguration nachschauen
    const value = this.library.config?.[key] as string;
    if (value) return value;
    
    // Für clientId und clientSecret keine Defaults verwenden - diese müssen explizit gesetzt werden
    if (key === 'clientId' || key === 'clientSecret') {
      return ''; // Leere Zeichenkette zurückgeben, damit wir prüfen können, ob der Wert fehlt
    }
    
    // Dann in den geladenen OAuth-Defaults
    if (this.oauthDefaults && this.oauthDefaults[key]) {
      return this.oauthDefaults[key];
    }
    
    // Fallback für tenantId
    if (key === 'tenantId') return 'common';
    
    // Fallback für redirectUri
    if (key === 'redirectUri') {
      // Im Server-Kontext direkt aus der Umgebungsvariable lesen
      if (typeof window === 'undefined' && process.env.MS_REDIRECT_URI) {
        return process.env.MS_REDIRECT_URI;
      }
      
      // Im Client-Kontext aus OAuth-Defaults
      if (this.oauthDefaults?.redirectUri) {
        return this.oauthDefaults.redirectUri;
      }
      
      throw new StorageError(
        "Fehlende Redirect URI in der Umgebungskonfiguration",
        "CONFIG_ERROR",
        this.id
      );
    }
    
    return '';
  }

  public async getAuthUrl(): Promise<string> {
    // Stelle sicher, dass OAuth-Defaults geladen sind
    if (!this.oauthDefaults) {
      try {
        await this.loadOAuthDefaults();
      } catch (error) {
        console.error('[OneDriveProvider] Fehler beim Laden der OAuth-Defaults:', error);
      }
    }

    const tenantId = this.getConfigValue('tenantId');
    const clientId = this.getConfigValue('clientId');
    const redirectUri = this.getConfigValue('redirectUri');

    if (!clientId) {
      throw new StorageError(
        "Fehlende Client ID für OneDrive-Authentifizierung",
        "CONFIG_ERROR",
        this.id
      );
    }

    if (!redirectUri) {
      throw new StorageError(
        "Fehlende Redirect URI für OneDrive-Authentifizierung",
        "CONFIG_ERROR",
        this.id
      );
    }

    return `https://login.microsoftonline.com/${tenantId}/oauth2/v2.0/authorize?client_id=${clientId}&response_type=code&redirect_uri=${encodeURIComponent(redirectUri)}&response_mode=query&scope=Files.ReadWrite offline_access`;
  }

  public async authenticate(code: string): Promise<boolean> {
    try {
      // Stelle sicher, dass OAuth-Defaults geladen sind
      if (!this.oauthDefaults) {
        try {
          await this.loadOAuthDefaults();
        } catch (error) {
          console.error('[OneDriveProvider] Fehler beim Laden der OAuth-Defaults:', error);
        }
      }

      const tenantId = this.getConfigValue('tenantId');
      const clientId = this.getConfigValue('clientId');
      const clientSecret = this.getConfigValue('clientSecret');
      const redirectUri = this.getConfigValue('redirectUri');

      // Fehlende Parameter identifizieren
      const missingParams = [
        !clientId ? 'Client ID' : '',
        !clientSecret ? 'Client Secret' : '',
        !redirectUri ? 'Redirect URI' : ''
      ].filter(Boolean).join(', ');

      if (missingParams) {
        throw new StorageError(
          `Fehlende Konfigurationsparameter für OneDrive-Authentifizierung: ${missingParams}`,
          "CONFIG_ERROR",
          this.id
        );
      }

      const tokenEndpoint = `https://login.microsoftonline.com/${tenantId}/oauth2/v2.0/token`;

      const params = new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        code,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
      });

      const response = await fetch(tokenEndpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded'
        },
        body: params.toString()
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new StorageError(
          `Token-Austausch fehlgeschlagen: ${errorData.error_description || response.statusText}`,
          "AUTH_ERROR",
          this.id
        );
      }

      const data = await response.json() as TokenResponse;
      await this.saveTokens(data.access_token, data.refresh_token, data.expires_in);
      return true;
    } catch (error) {
      // Ein gescheiterter Code-Austausch sagt nichts ueber bereits
      // gespeicherte Tokens — sie bleiben stehen (Befund 27.08.2026).
      console.error('[OneDriveProvider] Authentifizierungsfehler:', error);
      throw error;
    }
  }

  /**
   * Liest gespeicherte OAuth-Tokens synchron aus localStorage (nur Browser).
   * Ohne das liefert isAuthenticated() zunächst false, weil loadTokens() async ist —
   * storage-context listItems() bricht dann mit waitingForAuth ab, bevor
   * ensureAccessToken/listItemsById die Session laden könnte (erstmaliger Archiv-Start).
   */
  private tryHydrateTokensFromLocalStorage(): void {
    if (typeof window === 'undefined') return;
    if (this.accessToken) return;
    try {
      const tokensJson = localStorage.getItem(this.tokenStorageKey());
      if (!tokensJson) return;
      const tokens = JSON.parse(tokensJson) as {
        accessToken?: string;
        refreshToken?: string;
        expiry?: number;
      };
      if (tokens.accessToken) {
        this.accessToken = tokens.accessToken;
        this.refreshToken = tokens.refreshToken ?? null;
        this.tokenExpiry = tokens.expiry ?? 0;
        this.authenticated = true;
      }
    } catch (error) {
      console.error('[OneDriveProvider] tryHydrateTokensFromLocalStorage', error);
    }
  }

  public isAuthenticated(): boolean {
    if (typeof window !== 'undefined') {
      this.tryHydrateTokensFromLocalStorage();
    }
    // Wenn Tokens noch nicht geladen wurden, versuche sie synchron zu prüfen
    // (loadTokens ist async, daher können wir hier nicht warten)
    // Aber wir können prüfen, ob Tokens in der Config vorhanden sind
    if (!this.authenticated && !this.accessToken && !this.refreshToken) {
      // Prüfe ob Tokens in der Library-Config vorhanden sind (Server-Kontext)
      if (typeof window === 'undefined' && this.library.config) {
        const cfg = this.library.config as Record<string, unknown>
        if (cfg.accessToken && cfg.refreshToken) {
          // Tokens sind in der Config, aber noch nicht geladen
          // Markiere als nicht authentifiziert, damit loadTokens() aufgerufen wird
          return false
        }
      }
    }
    return this.authenticated && !!this.accessToken;
  }

  private async ensureAccessToken(): Promise<string> {
    // Performance: Cache-Validierung - wenn Token kürzlich validiert wurde, gib es zurück
    const now = Date.now();
    if (this.tokenValidationCache && 
        this.tokenValidationCache.token === this.accessToken &&
        (now - this.tokenValidationCache.timestamp) < this.TOKEN_VALIDATION_CACHE_MS) {
      return this.accessToken!;
    }
    
    // Wenn Tokens noch nicht geladen wurden, lade sie jetzt
    // Verwende userEmail aus dem Kontext, falls verfügbar
    if (!this.accessToken && !this.refreshToken) {
      console.log('[OneDriveProvider][ensureAccessToken] Keine Tokens vorhanden, lade Tokens...', {
        libraryId: this.library.id,
        userEmail: this.userEmail,
        isServerContext: typeof window === 'undefined'
      });
      await this.loadTokens(this.userEmail || undefined);
      console.log('[OneDriveProvider][ensureAccessToken] Nach loadTokens:', {
        hasAccessToken: !!this.accessToken,
        hasRefreshToken: !!this.refreshToken,
        authenticated: this.authenticated
      });
    }
    
    // Wenn kein Token vorhanden, Fehler werfen
    if (!this.accessToken) {
      console.error('[OneDriveProvider][ensureAccessToken] ❌ Kein Access-Token vorhanden - Authentifizierung erforderlich');
      throw new StorageError(
        `${SPEICHER_NICHT_VERBUNDEN}: Die Anmeldung bei OneDrive fehlt oder ist abgelaufen. ` +
          'Bitte in den Einstellungen unter „Archiv" neu anmelden — deine Dateien bleiben unberuehrt.',
        "AUTH_REQUIRED",
        this.id
      );
    }

    // Wenn Token in weniger als 5 Minuten abläuft, versuche Refresh
    const FIVE_MINUTES = 5 * 60 * 1000; // 5 Minuten in Millisekunden
    const timeUntilExpiry = this.tokenExpiry - now;
    
    // Nur refreshen wenn:
    // 1. Token abgelaufen ist ODER
    // 2. Token läuft in weniger als 5 Minuten ab UND
    // 3. Refresh-Token vorhanden ist UND
    // 4. Kein Refresh bereits läuft
    if (
      (this.tokenExpiry <= now || timeUntilExpiry <= FIVE_MINUTES) && 
      this.refreshToken && 
      !this.refreshPromise
    ) {
      // Log nur wenn Token wirklich refreshed wird
      console.log('[OneDriveProvider] Token läuft ab, starte Refresh...', {
        libraryId: this.library.id,
        tokenExpiry: new Date(this.tokenExpiry).toISOString(),
        currentTime: new Date(now).toISOString(),
        timeUntilExpiry: `${Math.floor(timeUntilExpiry / 1000)} Sekunden`,
        isExpired: this.tokenExpiry <= now
      });
      await this.refreshAccessToken();
      // Cache nach Refresh aktualisieren
      this.tokenValidationCache = { timestamp: Date.now(), token: this.accessToken! };
    } else if (this.refreshPromise) {
      // Wenn bereits ein Refresh läuft, warte darauf
      console.log('[OneDriveProvider] Token-Refresh läuft bereits, warte auf Abschluss...');
      await this.refreshPromise;
      // Cache nach Refresh aktualisieren
      this.tokenValidationCache = { timestamp: Date.now(), token: this.accessToken! };
    } else {
      // Token ist gültig - Cache aktualisieren
      this.tokenValidationCache = { timestamp: now, token: this.accessToken };
    }

    return this.accessToken;
  }

  /**
   * Verarbeitet die Request-Queue und führt Requests nacheinander aus.
   * Respektiert Microsoft Graph API Limits: max 4 gleichzeitige Requests pro User.
   * Verwendet globales Limit für bessere Lastverteilung.
   */
  private async processRequestQueue(): Promise<void> {
    // Verhindere mehrfache parallele Ausführung
    if (this.queueProcessing) {
      return;
    }

    // Wenn bereits maximale Anzahl von Requests aktiv ist, warte
    // Verwende das niedrigere Limit (per User Limit ist strikter)
    const effectiveLimit = Math.min(this.MAX_CONCURRENT_REQUESTS, this.MAX_CONCURRENT_REQUESTS_GLOBAL);
    if (this.activeRequests >= effectiveLimit) {
      return;
    }

    // Wenn keine Requests in der Queue sind, beende
    if (this.requestQueue.length === 0) {
      return;
    }

    this.queueProcessing = true;

    try {
      // Wenn Rate-Limit aktiv ist, warte
      if (this.rateLimitInfo) {
        const waitTime = this.rateLimitInfo.retryAfter * 1000 - (Date.now() - this.rateLimitInfo.timestamp);
        if (waitTime > 0) {
          console.log(`[OneDriveProvider] Rate-Limit aktiv, warte ${Math.ceil(waitTime / 1000)} Sekunden...`);
          await new Promise(resolve => setTimeout(resolve, waitTime));
          this.rateLimitInfo = null; // Reset nach Wartezeit
        }
      }

      // Verarbeite so viele Requests wie möglich (bis MAX_CONCURRENT_REQUESTS erreicht ist)
      while (this.requestQueue.length > 0 && this.activeRequests < this.MAX_CONCURRENT_REQUESTS) {
        const request = this.requestQueue.shift();
        if (!request) break;

        this.activeRequests++;

        // Führe Request asynchron aus (nicht await, damit mehrere parallel laufen können)
        this.executeRequest(request.url, request.options, request.maxRetries, request.retryDelay)
          .then(response => {
            request.resolve(response);
          })
          .catch(error => {
            request.reject(error);
          })
          .finally(() => {
            this.activeRequests--;
            // Verarbeite nächsten Request in der Queue
            this.processRequestQueue().catch(err => {
              console.error('[OneDriveProvider] Fehler beim Verarbeiten der Request-Queue:', err);
            });
          });

        // Mindestabstand zwischen Requests einhalten (Rate-Limiting)
        const timeSinceLastRequest = Date.now() - this.lastRequestTime;
        if (timeSinceLastRequest < this.MIN_REQUEST_DELAY_MS) {
          await new Promise(resolve => setTimeout(resolve, this.MIN_REQUEST_DELAY_MS - timeSinceLastRequest));
        }
        this.lastRequestTime = Date.now();
      }
    } finally {
      this.queueProcessing = false;
    }
  }

  /**
   * Führt einen einzelnen Request aus mit Retry-Logik.
   * Verbesserte 429/503 Behandlung mit detailliertem Logging und Telemetrie.
   */
  private async executeRequest(
    url: string,
    options: RequestInit,
    maxRetries: number = 5, // Erhöht von 3 auf 5 für bessere Resilienz
    retryDelay: number = 1000
  ): Promise<Response> {
    const endpoint = this.extractEndpoint(url);
    
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        const response = await fetch(url, options);
        
        // Rate-Limit-Fehler sauber erkennen (429 = Too Many Requests, 503 = Service Unavailable)
        if (response.status === 429 || response.status === 503) {
          // Versuche Retry-After aus Header zu lesen (Sekunden oder HTTP-Date).
          // Default 60s, falls Header fehlt oder unparsbar ist (Microsoft Graph-Empfehlung).
          const headerRetry = parseRetryAfter(response.headers.get('Retry-After'));
          let retryAfter = headerRetry ?? 60;
          
          // Versuche auch aus Error-Body zu lesen (Graph API liefert manchmal retryAfterSeconds).
          // Bewusster Fallback: JSON-Parse-Fehler wird ignoriert, weil der Body optional ist
          // und der Header bereits einen Default geliefert hat.
          try {
            const errorData = await response.json().catch(() => ({}));
            if (errorData.error?.retryAfterSeconds) {
              retryAfter = errorData.error.retryAfterSeconds;
            }
          } catch (jsonErr) {
            // Body-Parsing fehlgeschlagen — wir verwenden den Header-Wert.
            // Kein logging, weil es ein erwarteter Fall ist (manche Responses haben gar keinen Body).
            void jsonErr;
          }
          
          // Telemetrie: Speichere Rate-Limit-Event
          this.recordRateLimitEvent(endpoint, retryAfter, response.status);
          
          // Speichere Rate-Limit-Info für zukünftige Requests
          this.rateLimitInfo = {
            retryAfter: retryAfter,
            timestamp: Date.now()
          };
          
          if (attempt < maxRetries) {
            // Exponential Backoff zusätzlich zum Retry-After
            // Warte Retry-After + exponentielles Backoff
            const exponentialBackoff = retryDelay * Math.pow(2, attempt);
            const totalWaitTime = (retryAfter * 1000) + exponentialBackoff;
            
            FileLogger.warn('OneDriveProvider', 'Rate-Limit erreicht - warte vor Retry', {
              endpoint,
              statusCode: response.status,
              retryAfterSeconds: retryAfter,
              exponentialBackoffMs: exponentialBackoff,
              totalWaitTimeMs: totalWaitTime,
              attempt: attempt + 1,
              maxRetries: maxRetries + 1,
              activeRequests: this.activeRequests,
              queueLength: this.requestQueue.length
            });
            
            await new Promise(resolve => setTimeout(resolve, totalWaitTime));
            continue; // Retry
          } else {
            // Max Retries erreicht
            const errorText = await response.text().catch(() => '');
            FileLogger.error('OneDriveProvider', 'Rate-Limit: Max Retries erreicht', {
              endpoint,
              statusCode: response.status,
              retryAfterSeconds: retryAfter,
              attempts: maxRetries + 1,
              errorText: errorText.substring(0, 200) // Nur ersten 200 Zeichen loggen
            });
            
            throw new StorageError(
              `Rate-Limit erreicht nach ${maxRetries + 1} Versuchen (${response.status}): ${errorText.substring(0, 100) || response.statusText}`,
              'RATE_LIMIT_ERROR',
              this.id
            );
          }
        }
        
        // Erfolgreiche Response - logge bei Bedarf
        if (attempt > 0) {
          FileLogger.info('OneDriveProvider', 'Request erfolgreich nach Retry', {
            endpoint,
            attempts: attempt + 1,
            statusCode: response.status
          });
        }
        
        // Andere Fehler direkt zurückgeben
        return response;
      } catch (error) {
        // Rate-Limit-Fehler bereits behandelt - weiterwerfen
        if (error instanceof StorageError && error.code === 'RATE_LIMIT_ERROR') {
          throw error;
        }
        
        // Netzwerkfehler oder andere Fehler
        if (attempt < maxRetries) {
          // Exponential Backoff für andere Fehler
          const delay = retryDelay * Math.pow(2, attempt);
          FileLogger.warn('OneDriveProvider', 'Request fehlgeschlagen - Retry mit Exponential Backoff', {
            endpoint,
            attempt: attempt + 1,
            maxRetries: maxRetries + 1,
            delayMs: delay,
            error: error instanceof Error ? error.message : String(error)
          });
          
          await new Promise(resolve => setTimeout(resolve, delay));
          continue;
        } else {
          // Max Retries erreicht
          FileLogger.error('OneDriveProvider', 'Request fehlgeschlagen - Max Retries erreicht', {
            endpoint,
            attempts: maxRetries + 1,
            error: error instanceof Error ? error.message : String(error)
          });
          throw error;
        }
      }
    }
    
    throw new Error('Unerwarteter Fehler in executeRequest');
  }

  /**
   * Extrahiert den Endpoint aus einer Graph API URL für Telemetrie.
   * Delegiert an `extractGraphEndpoint` aus `onedrive/errors.ts` (Welle 1, Schritt 4 extrahiert).
   */
  private extractEndpoint(url: string): string {
    return extractGraphEndpoint(url);
  }

  /**
   * Speichert Rate-Limit-Events für Telemetrie.
   */
  private recordRateLimitEvent(endpoint: string, retryAfter: number, statusCode: number): void {
    this.rateLimitEvents.push({
      timestamp: Date.now(),
      endpoint,
      retryAfter,
      statusCode
    });
    
    // Begrenze Anzahl gespeicherter Events
    if (this.rateLimitEvents.length > this.MAX_TELEMETRY_EVENTS) {
      this.rateLimitEvents.shift();
    }
  }

  /**
   * Gibt Telemetrie-Daten für Rate-Limit-Events zurück (für Monitoring).
   */
  public getRateLimitTelemetry(): {
    events: Array<{ timestamp: number; endpoint: string; retryAfter: number; statusCode: number }>;
    activeRequests: number;
    queueLength: number;
    rateLimitActive: boolean;
  } {
    return {
      events: [...this.rateLimitEvents],
      activeRequests: this.activeRequests,
      queueLength: this.requestQueue.length,
      rateLimitActive: this.rateLimitInfo !== null && 
        (this.rateLimitInfo.retryAfter * 1000 - (Date.now() - this.rateLimitInfo.timestamp)) > 0
    };
  }

  /**
   * Führt einen Fetch mit Retry-Logik und Rate-Limit-Behandlung durch.
   * Alle Requests werden über eine Queue geleitet, um Microsoft Graph API Limits zu respektieren.
   */
  private async fetchWithRetry(
    url: string, 
    options: RequestInit, 
    maxRetries: number = 3,
    retryDelay: number = 1000
  ): Promise<Response> {
    // Prüfe Rate-Limit-Info
    if (this.rateLimitInfo) {
      const waitTime = this.rateLimitInfo.retryAfter * 1000 - (Date.now() - this.rateLimitInfo.timestamp);
      if (waitTime > 0) {
        console.log(`[OneDriveProvider] Rate-Limit aktiv, warte ${Math.ceil(waitTime / 1000)} Sekunden...`);
        await new Promise(resolve => setTimeout(resolve, waitTime));
        this.rateLimitInfo = null; // Reset nach Wartezeit
      }
    }

    // Füge Request zur Queue hinzu
    return new Promise<Response>((resolve, reject) => {
      this.requestQueue.push({ resolve, reject, url, options, maxRetries, retryDelay });
      // Starte Queue-Verarbeitung, falls nicht bereits aktiv
      this.processRequestQueue().catch(err => {
        console.error('[OneDriveProvider] Fehler beim Verarbeiten der Request-Queue:', err);
        reject(err);
      });
    });
  }

  private async refreshAccessToken(): Promise<void> {
    // Wenn bereits ein Refresh läuft, warte auf dessen Abschluss
    if (this.refreshPromise) {
      console.log('[OneDriveProvider] Token-Refresh läuft bereits, warte auf Abschluss...');
      return this.refreshPromise;
    }

    // Erstelle ein neues Refresh-Promise
    this.refreshPromise = (async () => {
      try {
        if (!this.refreshToken) {
          throw new StorageError(
            "Kein Refresh-Token verfügbar",
            "AUTH_ERROR",
            this.id
          );
        }

        // Server: direkt ueber den Token-Store (Azure-App der Speicher-Verbindung),
        // kein HTTP-Selbst-Aufruf. Browser: Refresh-Route mit Clerk-Session.
        if (typeof window === 'undefined') {
          if (!this.tokenStore) {
            throw new StorageError('Kein Token-Store injiziert — Token-Refresh auf dem Server nicht moeglich', "AUTH_ERROR", this.id);
          }
          try {
            const data = await this.tokenStore.refresh(this.refreshToken);
            await this.saveTokens(data.accessToken, data.refreshToken, data.expiresIn);
            return;
          } catch (storeError) {
            const code = (storeError as { code?: unknown }).code;
            const meldung = `Token-Aktualisierung fehlgeschlagen: ${storeError instanceof Error ? storeError.message : String(storeError)}`;
            if (code === 'invalid_grant') {
              await this.clearTokens();
              throw new StorageError(`${meldung} — die gespeicherte Anmeldung wurde entfernt, OneDrive bitte neu verbinden.`, "AUTH_REQUIRED", this.id);
            }
            throw new StorageError(`${meldung} — die gespeicherte Anmeldung BLEIBT erhalten.`, "AUTH_ERROR", this.id);
          }
        }

        const response = await fetch(this.getApiUrl('/api/auth/onedrive/refresh'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            libraryId: this.library.id,
            refreshToken: this.refreshToken
          })
        });

        if (!response.ok) {
          const errorData = await response.json().catch(() => ({} as Record<string, unknown>));
          const meldung = `Token-Aktualisierung fehlgeschlagen: ${errorData.details || errorData.error || response.statusText}`;
          // NUR `invalid_grant` heisst „das Refresh-Token ist tot" (Befund
          // 27.08.2026: ein Netzwerkfehler loeschte die Anmeldung aus der DB).
          if (errorData.code === 'invalid_grant') {
            await this.clearTokens();
            throw new StorageError(
              `${meldung} — die gespeicherte Anmeldung wurde entfernt, OneDrive bitte neu verbinden.`,
              "AUTH_REQUIRED",
              this.id
            );
          }
          throw new StorageError(
            `${meldung} — die gespeicherte Anmeldung BLEIBT erhalten.`,
            "AUTH_ERROR",
            this.id
          );
        }

        const data = await response.json();
        await this.saveTokens(data.accessToken, data.refreshToken, data.expiresIn);
        console.log('[OneDriveProvider] Token erfolgreich über Server erneuert');
      } catch (error) {
        // Bewusst OHNE clearTokens: Netzwerkfehler, falscher Port oder eine
        // 500 der eigenen Route sagen NICHTS ueber die Gueltigkeit der
        // Anmeldung. Geloescht wird nur oben, bei `invalid_grant`.
        console.error('[OneDriveProvider] Fehler bei Token-Aktualisierung:', error);
        throw error;
      } finally {
        // Lösche das Promise nach Abschluss
        this.refreshPromise = null;
      }
    })();

    return this.refreshPromise;
  }

  // Konvertiert OneDrive-Dateiinformationen in ein StorageItem
  private mapOneDriveFileToStorageItem(file: OneDriveFile): StorageItem {
    const metadata: StorageItemMetadata = {
      name: file.name,
      size: file.size,
      modifiedAt: new Date(file.lastModifiedDateTime),
      // A1: Graph fuehrt beide Zeiten. Fehlt `createdDateTime` (Aufrufpfad
      // ohne $select) oder ist es unlesbar, bleibt `createdAt` undefiniert —
      // „nicht sicher bekannt" statt eines Ersatzwerts.
      ...(gueltigesDatum(file.createdDateTime) ? { createdAt: new Date(file.createdDateTime as string) } : {}),
      mimeType: file.file?.mimeType || (file.folder ? 'application/folder' : 'application/octet-stream'),
      // Fehlt nur, wenn ein Aufrufpfad eTag nicht mit $select anfordert;
      // dann ist versioniertes Schreiben fuer dieses Item nicht moeglich
      // und der Aufrufer meldet das, statt ungeschuetzt zu schreiben.
      ...(file.eTag ? { version: normalizeEtag(file.eTag) } : {}),
    };

    return {
      id: file.id,
      parentId: file.parentReference?.id || 'root',
      type: file.folder ? 'folder' : 'file',
      metadata
    };
  }

  // StorageProvider Methoden

  async validateConfiguration(): Promise<StorageValidationResult> {
    try {
      // Stelle sicher, dass OAuth-Defaults geladen sind
      if (!this.oauthDefaults) {
        try {
          await this.loadOAuthDefaults();
        } catch (error) {
          console.error('[OneDriveProvider] Fehler beim Laden der OAuth-Defaults:', error);
        }
      }

      // App-Werte liegen seit Teil A an der Speicher-Verbindung: im Browser
      // sind sie nicht sichtbar, auf dem Server mischt sie die Factory ein.
      // Ohne Bindung gilt weiter die Pruefung der (Alt-)Config.
      const clientId = this.getConfigValue('clientId');
      const clientSecret = this.getConfigValue('clientSecret');
      const redirectUri = this.getConfigValue('redirectUri');

      // Fehlende Parameter identifizieren
      const missingParams = this.library.storageConnectionId
        ? ''
        : [
            !clientId ? 'Client ID' : '',
            !clientSecret ? 'Client Secret' : '',
            !redirectUri ? 'Redirect URI' : ''
          ].filter(Boolean).join(', ');

      if (missingParams) {
        return {
          isValid: false,
          error: `Fehlende Konfigurationsparameter für OneDrive-Authentifizierung: ${missingParams}`
        };
      }

      // Wenn wir keinen Access Token haben, ist Konfiguration gültig,
      // aber Authentifizierung erforderlich
      if (!this.isAuthenticated()) {
        return {
          isValid: true,
          error: "Authentifizierung erforderlich"
        };
      }

      // Mit einem API-Aufruf testen, ob die Authentifizierung funktioniert
      try {
        await this.ensureAccessToken();
        const response = await this.fetchWithRetry('https://graph.microsoft.com/v1.0/me/drive/root', {
          headers: {
            'Authorization': `Bearer ${this.accessToken}`
          }
        });

        if (!response.ok) {
          const errorData = await response.json();
          return {
            isValid: false,
            error: `OneDrive API-Fehler: ${errorData.error?.message || response.statusText}`
          };
        }

        return { isValid: true };
      } catch (error) {
        return {
          isValid: false,
          error: error instanceof Error ? error.message : "Unbekannter Fehler bei der Validierung"
        };
      }
    } catch (error) {
      return {
        isValid: false,
        error: error instanceof Error ? error.message : "Unbekannter Fehler bei der Validierung"
      };
    }
  }

  async listItemsById(folderId: string): Promise<StorageItem[]> {
    // Request-Deduplizierung: Wenn bereits ein Request für diesen Ordner läuft, warte darauf
    const requestKey = `${this.library.id}:${folderId}`;
    const existingRequest = this.pendingListRequests.get(requestKey);
    if (existingRequest) {
      return existingRequest;
    }

    const requestPromise = this._listItemsByIdInternal(folderId);
    this.pendingListRequests.set(requestKey, requestPromise);
    
    try {
      const result = await requestPromise;
      return result;
    } finally {
      // Request aus Cache entfernen nach Abschluss
      this.pendingListRequests.delete(requestKey);
    }
  }

  private async _listItemsByIdInternal(folderId: string): Promise<StorageItem[]> {
    try {
      const accessToken = await this.ensureAccessToken();
      await this.ensureBaseFolderResolved();
      
      // URL für den API-Aufruf mit $select für optimierte Payload-Größe
      // Nur benötigte Felder abrufen: id, name, size, lastModifiedDateTime, file, folder, parentReference
      const selectFields = 'id,name,size,lastModifiedDateTime,createdDateTime,eTag,file,folder,parentReference,remoteItem';
      const url = `${await this.ordnerAdresse(folderId)}/children?$select=${selectFields}`;

      // Sammle alle Items über alle Seiten hinweg
      const allItems: StorageItem[] = [];
      let nextLink: string | undefined = url;

      while (nextLink) {
        const response = await this.fetchWithRetry(nextLink, {
          headers: {
            'Authorization': `Bearer ${accessToken}`
          }
        });

        if (!response.ok) {
          const errorData = await response.json().catch(() => ({}));
          throw new StorageError(
            `Fehler beim Abrufen der Dateien: ${errorData.error?.message || response.statusText}`,
            "API_ERROR",
            this.id
          );
        }

        const data = await response.json() as OneDriveItemResponse;
        const eigene = await this.grenze.merkeInhalt(data.value);
        const items = eigene.map(file => this.mapOneDriveFileToStorageItem(file));
        allItems.push(...items);

        // Prüfe auf nächste Seite
        nextLink = data['@odata.nextLink'];
        
        // Debug: Logge Pagination-Info
        if (nextLink) {
          FileLogger.debug('OneDriveProvider', 'Pagination: Lade nächste Seite', {
            folderId,
            currentPageItems: items.length,
            totalItemsSoFar: allItems.length,
            hasNextPage: true
          });
        }
      }

      FileLogger.debug('OneDriveProvider', 'listItemsById: Alle Seiten geladen', {
        folderId,
        totalItems: allItems.length,
        pagesLoaded: nextLink === undefined ? 1 : 'multiple'
      });

      return allItems;
    } catch (error) {
      console.error('[OneDriveProvider] listItemsById Fehler:', error);
      if (error instanceof StorageError) {
        throw error;
      }
      throw new StorageError(
        error instanceof Error ? error.message : "Unbekannter Fehler beim Auflisten der Dateien",
        "UNKNOWN_ERROR",
        this.id
      );
    }
  }

  async getItemById(itemId: string): Promise<StorageItem> {
    try {
      // Validierung der itemId
      if (!itemId || itemId.trim() === '') {
        throw new StorageError(
          "Item-ID darf nicht leer sein",
          "INVALID_INPUT",
          this.id
        );
      }

      const accessToken = await this.ensureAccessToken();
      
      // URL für den API-Aufruf mit $select für optimierte Payload-Größe
      const selectFields = 'id,name,size,lastModifiedDateTime,createdDateTime,eTag,file,folder,parentReference,remoteItem';
      // 'root' ist der Library-Ordner, nicht die Laufwerkswurzel. Die Form der
      // Kennung prueft die Grenze, bevor sie in die Adresse kommt.
      await this.ensureBaseFolderResolved();
      if (itemId !== 'root') pruefeOneDriveKennung(itemId, this.id);
      const zielId = itemId === 'root' ? this.baseFolderId ?? 'root' : itemId;
      const url = zielId === 'root'
        ? `https://graph.microsoft.com/v1.0/me/drive/root?$select=${selectFields}`
        : `https://graph.microsoft.com/v1.0/me/drive/items/${encodeURIComponent(zielId)}?$select=${selectFields}`;

      console.log('[OneDriveProvider] getItemById:', { itemId, url: url.replace(accessToken, '[TOKEN]') });

      const response = await this.fetchWithRetry(url, {
        headers: {
          'Authorization': `Bearer ${accessToken}`
        }
      });

      if (!response.ok) {
        let errorMessage = response.statusText;
        let errorCode = response.status.toString();
        
        try {
          const errorData = await response.json();
          errorMessage = errorData.error?.message || errorData.error_description || errorData.message || errorMessage;
          errorCode = errorData.error?.code || errorCode;
          
          console.error('[OneDriveProvider] getItemById API-Fehler:', {
            status: response.status,
            statusText: response.statusText,
            error: errorData,
            itemId,
            url: url.replace(accessToken, '[TOKEN]')
          });
        } catch {
          // Wenn JSON-Parsing fehlschlägt, verwende Status-Text
          const text = await response.text().catch(() => '');
          errorMessage = text || errorMessage;
          console.error('[OneDriveProvider] getItemById API-Fehler (kein JSON):', {
            status: response.status,
            statusText: response.statusText,
            text,
            itemId,
            url: url.replace(accessToken, '[TOKEN]')
          });
        }

        // Spezielle Behandlung für häufige Fehler
        if (response.status === 404) {
          throw new StorageError(
            `Datei nicht gefunden (Item-ID: ${itemId})`,
            "NOT_FOUND",
            this.id
          );
        }
        
        if (response.status === 401 || response.status === 403) {
          throw new StorageError(
            `Zugriff verweigert: ${errorMessage}`,
            "AUTH_ERROR",
            this.id
          );
        }

        throw new StorageError(
          `Fehler beim Abrufen der Datei (${errorCode}): ${errorMessage}`,
          "API_ERROR",
          this.id
        );
      }

      const file = await response.json() as OneDriveFile;
      if (itemId !== 'root') await this.grenze.pruefeGelesen(file);
      const item = this.mapOneDriveFileToStorageItem(file);
      // Der Elternordner des Library-Ordners geht niemanden etwas an; Aufstiege enden hier.
      return itemId === 'root' || await this.grenze.istBasis(file.id) ? { ...item, parentId: '' } : item;
    } catch (error) {
      console.error('[OneDriveProvider] getItemById Fehler:', error);
      if (error instanceof StorageError) {
        throw error;
      }
      throw new StorageError(
        error instanceof Error ? error.message : "Unbekannter Fehler beim Abrufen der Datei",
        "UNKNOWN_ERROR",
        this.id
      );
    }
  }

  async createFolder(parentId: string, name: string): Promise<StorageItem> {
    try {
      const accessToken = await this.ensureAccessToken();
      await this.ensureBaseFolderResolved();
      
      pruefeEintragsname(name, this.id);
      const url = `${await this.ordnerAdresse(parentId)}/children`;

      const response = await this.fetchWithRetry(url, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          name,
          folder: {},
          '@microsoft.graph.conflictBehavior': 'rename'
        })
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new StorageError(
          `Fehler beim Erstellen des Ordners: ${errorData.error?.message || response.statusText}`,
          "API_ERROR",
          this.id
        );
      }

      const folder = await response.json() as OneDriveFile;
      await this.grenze.merkeInhalt([folder]);
      return this.mapOneDriveFileToStorageItem(folder);
    } catch (error) {
      console.error('[OneDriveProvider] createFolder Fehler:', error);
      if (error instanceof StorageError) {
        throw error;
      }
      throw new StorageError(
        error instanceof Error ? error.message : "Unbekannter Fehler beim Erstellen des Ordners",
        "UNKNOWN_ERROR",
        this.id
      );
    }
  }

  /** Welle Z1: Im Browser geht OneDrive am Server vorbei; er erfaehrt es hierueber. */
  private melde(aktion: 'hochgeladen' | 'ersetzt' | 'geloescht', datei: { id: string; name?: string; ordnerId?: string }): void {
    const { id: sourceId, name, ordnerId } = datei;
    meldeImBrowser(this.id, { aktion, sourceId, name, ordnerId }, async () => (await this.getItemById(ordnerId ?? 'root')).metadata.name);
  }

  /** Name und Ordner fuer die Meldung; nur im Browser. Ein Fehler hier darf das Loeschen nicht verhindern. */
  private async fuerMeldung(itemId: string): Promise<{ name?: string; ordnerId?: string }> {
    if (typeof window === 'undefined') return {};
    try {
      const item = await this.getItemById(itemId);
      return { name: item.metadata.name, ordnerId: item.parentId || 'root' };
    } catch (error) {
      console.warn('[OneDriveProvider] Name vor dem Löschen nicht lesbar:', error);
      return {};
    }
  }

  async deleteItem(itemId: string): Promise<void> {
    try {
      const accessToken = await this.ensureAccessToken();
      
      if (itemId === 'root') {
        throw new StorageError(
          "Der Root-Ordner kann nicht gelöscht werden",
          "INVALID_OPERATION",
          this.id
        );
      }

      await this.grenze.pruefeVeraenderung(itemId);
      // Welle Z1: Name und Ordner sind nur VOR dem Loeschen lesbar (fuer „Was ist neu?“).
      const vorher = await this.fuerMeldung(itemId);
      const url = `https://graph.microsoft.com/v1.0/me/drive/items/${encodeURIComponent(itemId)}`;
      const response = await fetch(url, {
        method: 'DELETE',
        headers: {
          'Authorization': `Bearer ${accessToken}`
        }
      });

      if (!response.ok) {
        // Bei DELETE gibt es möglicherweise keine JSON-Antwort
        const errorText = await response.text();
        throw new StorageError(
          `Fehler beim Löschen des Elements: ${errorText || response.statusText}`,
          "API_ERROR",
          this.id
        );
      }
      this.grenze.vergiss(itemId);
      this.melde('geloescht', { id: itemId, ...vorher });
    } catch (error) {
      console.error('[OneDriveProvider] deleteItem Fehler:', error);
      if (error instanceof StorageError) {
        throw error;
      }
      throw new StorageError(
        error instanceof Error ? error.message : "Unbekannter Fehler beim Löschen",
        "UNKNOWN_ERROR",
        this.id
      );
    }
  }

  async moveItem(itemId: string, newParentId: string): Promise<void> {
    try {
      const accessToken = await this.ensureAccessToken();
      
      if (itemId === 'root') {
        throw new StorageError(
          "Der Root-Ordner kann nicht verschoben werden",
          "INVALID_OPERATION",
          this.id
        );
      }

      // Quelle UND Ziel frisch pruefen; 'root' ist der Library-Ordner, nicht die Laufwerkswurzel.
      await this.grenze.pruefeVeraenderung(itemId);
      await this.grenze.pruefe(newParentId, { frisch: true });
      const url = `https://graph.microsoft.com/v1.0/me/drive/items/${encodeURIComponent(itemId)}`;
      const parentReference = { id: newParentId === 'root' ? (await this.grenze.holeBasis()).id : newParentId };

      const response = await this.fetchWithRetry(url, {
        method: 'PATCH',
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          parentReference
        })
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new StorageError(
          `Fehler beim Verschieben des Elements: ${errorData.error?.message || response.statusText}`,
          "API_ERROR",
          this.id
        );
      }
    } catch (error) {
      console.error('[OneDriveProvider] moveItem Fehler:', error);
      if (error instanceof StorageError) {
        throw error;
      }
      throw new StorageError(
        error instanceof Error ? error.message : "Unbekannter Fehler beim Verschieben",
        "UNKNOWN_ERROR",
        this.id
      );
    }
  }

  async renameItem(itemId: string, newName: string): Promise<StorageItem> {
    try {
      const accessToken = await this.ensureAccessToken();
      
      if (itemId === 'root') {
        throw new StorageError(
          "Der Root-Ordner kann nicht umbenannt werden",
          "INVALID_OPERATION",
          this.id
        );
      }

      pruefeEintragsname(newName, this.id);
      await this.grenze.pruefeVeraenderung(itemId);
      // Umbenennen des Items über die Microsoft Graph API
      const url = `https://graph.microsoft.com/v1.0/me/drive/items/${encodeURIComponent(itemId)}`;
      
      const response = await this.fetchWithRetry(url, {
        method: 'PATCH',
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          name: newName
        })
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new StorageError(
          `Fehler beim Umbenennen des Elements: ${errorData.error?.message || response.statusText}`,
          "API_ERROR",
          this.id
        );
      }

      const renamedFile = await response.json() as OneDriveFile;
      return this.mapOneDriveFileToStorageItem(renamedFile);
    } catch (error) {
      console.error('[OneDriveProvider] renameItem Fehler:', error);
      if (error instanceof StorageError) {
        throw error;
      }
      throw new StorageError(
        error instanceof Error ? error.message : "Unbekannter Fehler beim Umbenennen",
        "UNKNOWN_ERROR",
        this.id
      );
    }
  }

  /**
   * Ersetzt eine bestehende Datei unter Versionsbedingung (Welle ST1).
   *
   * Graph erzwingt die Bedingung per `if-match` und antwortet mit 412, ohne
   * etwas zu schreiben. Adressiert wird ueber die itemId, nicht ueber
   * Elternordner + Name — die Datei behaelt damit ihre Id, und gespeicherte
   * fileIds laufen nicht ins Leere.
   */
  async updateFile(itemId: string, content: Blob, options: StorageUpdateOptions): Promise<StorageUpdateResult> {
    if (itemId === 'root') throw new StorageError('Der Library-Ordner ist keine Datei', 'INVALID_OPERATION', this.id);
    const accessToken = await this.ensureAccessToken();
    await this.grenze.pruefe(itemId);
    const arrayBuffer = await content.arrayBuffer();

    const response = await this.fetchWithRetry(
      `https://graph.microsoft.com/v1.0/me/drive/items/${encodeURIComponent(itemId)}/content`,
      {
        method: 'PUT',
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          // Wie uploadFile: octet-stream ist die einzige Wahl, die alle
          // Tenants/Proxies zuverlaessig durchlassen.
          'Content-Type': 'application/octet-stream',
          'if-match': `"${options.ifVersion}"`,
        },
        body: arrayBuffer,
      }
    );

    if (response.status === 412) {
      const aktuell = await this.leseVersion(itemId);
      throw new StorageVersionConflictError(
        `Datei wurde zwischenzeitlich geaendert: ${itemId}`,
        options.ifVersion,
        aktuell,
        this.id,
      );
    }

    if (!response.ok) {
      // Detail-Message ist optional — ein unlesbarer Fehlerkoerper darf die
      // eigentliche Fehlermeldung nicht verschlucken.
      const errorData = await response.json().catch(() => null) as { error?: { message?: string } } | null;
      throw new StorageError(
        `Fehler beim Schreiben der Datei: ${errorData?.error?.message || response.statusText}`,
        'API_ERROR',
        this.id,
      );
    }

    const updated = await response.json() as OneDriveFile;
    if (!updated.eTag) {
      throw new StorageError(
        `Graph lieferte nach dem Schreiben keinen eTag fuer ${itemId} — ` +
        `der naechste versionierte Schreibvorgang haette keine Bedingung mehr.`,
        'API_ERROR',
        this.id,
      );
    }
    return {
      id: updated.id,
      version: normalizeEtag(updated.eTag),
      ...(updated.id === itemId ? {} : { idChanged: { from: itemId, to: updated.id } }),
    };
  }

  /** Fuer wen der Library-Ordner freigegeben ist (`onedrive/zugriffe.ts`); legt nie einen Ordner an. */
  async liesZugriffe(): Promise<ZugriffeErgebnis> {
    return liesOneDriveZugriffe(this.normalizeBasePath(this.library.path), async (url) => {
      const accessToken = await this.ensureAccessToken();
      return this.fetchWithRetry(url, { headers: { Authorization: `Bearer ${accessToken}` } });
    });
  }

  /** Selbstauskunft (Welle ST4) — siehe `storage-capabilities.ts`. */
  beschreibeFaehigkeiten(): StorageCapabilityInfo {
    return {
      provider: 'onedrive',
      grossKleinSchreibungRelevant: false,
      // SharePoint/OneDrive begrenzen den GESAMTEN Pfad, nicht nur den Namen.
      pfadLimit: 400,
      namensLimit: 255,
      maxDateigroesse: 250 * 1024 * 1024 * 1024,
      papierkorbVorhanden: true,
      aufbewahrungTage: 93,
      // Graph sichert keine Normalform zu, und geraten waere schlimmer als
      // nicht gewusst: ein Agent wuerde darauf bauen und Dateien nicht
      // finden, die da sind.
      unicodeNormalisierung: null,
      // Welle ST5 (Cowork-Befund 28.08.2026): Hier stand 'millisekunde',
      // aber jeder Zeitstempel aus stat/ordner_listen endete auf .000Z —
      // sekundengenau. Millisekunden kamen nur bei Artefakten aus der
      // eigenen Pipeline. Die Selbstauskunft versprach mehr, als sie hielt;
      // `bericht_veraltet` haette sich darauf verlassen. Jetzt `null`
      // (= nicht sicher bekannt), bis es jemand belastbar misst.
      zeitstempelGenauigkeit: null,
      // Graph fuehrt cTag (Inhalt) getrennt von eTag (Inhalt ODER Metadaten).
      trenntInhaltVonMetadaten: true,
      hinweise: [
        'Pfadlimit gilt fuer den gesamten Pfad — "_"-Twin-Ordner verdoppeln den Dateinamen darin.',
        'Unicode-Normalform nicht zugesichert: bei Umlauten im Namen exakte Schreibweise verwenden, nicht rekonstruieren.',
        'Frisch angelegte Items sind fuer die API teils bis zu einer Minute unsichtbar.',
        'Zeitstempel kamen in der Praxis sekundengenau (.000Z) zurueck, obwohl Graph Millisekunden vorsieht — fuer Veraltet-Regeln nicht auf Millisekunden bauen.',
      ],
    };
  }

  /** Aktuelle Version eines Items — nur fuer die Konfliktmeldung. */
  private async leseVersion(itemId: string): Promise<string | null> {
    const item = await this.getItemById(itemId);
    return item.metadata.version ?? null;
  }

  async uploadFile(parentId: string, file: File): Promise<StorageItem> {
    try {
      const accessToken = await this.ensureAccessToken();
      await this.ensureBaseFolderResolved();
      
      const name = pruefeEintragsname(file.name, this.id);
      const url = `${await this.ordnerAdresse(parentId)}:/${encodeURIComponent(name)}:/content`;

      // Datei als ArrayBuffer lesen
      const arrayBuffer = await file.arrayBuffer();

      const response = await this.fetchWithRetry(url, {
        method: 'PUT',
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          // OneDrive /content Upload verlangt binären Stream; sichere Wahl ist application/octet-stream
          // Einige Tenants/Proxies reagieren fehlerhaft auf text/markdown → daher immer octet-stream
          'Content-Type': 'application/octet-stream'
        },
        body: arrayBuffer
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new StorageError(
          `Fehler beim Hochladen der Datei: ${errorData.error?.message || response.statusText}`,
          "API_ERROR",
          this.id
        );
      }

      const uploadedFile = await response.json() as OneDriveFile;
      await this.grenze.merkeInhalt([uploadedFile]);
      const item = this.mapOneDriveFileToStorageItem(uploadedFile);
      // Graph: 201 = neu angelegt, 200 = vorhandene Datei ersetzt.
      this.melde(response.status === 201 ? 'hochgeladen' : 'ersetzt', { id: item.id, name: item.metadata.name, ordnerId: item.parentId });
      return item;
    } catch (error) {
      console.error('[OneDriveProvider] uploadFile Fehler:', error);
      if (error instanceof StorageError) {
        throw error;
      }
      throw new StorageError(
        error instanceof Error ? error.message : "Unbekannter Fehler beim Hochladen",
        "UNKNOWN_ERROR",
        this.id
      );
    }
  }

  async getBinary(fileId: string): Promise<{ blob: Blob; mimeType: string; }> {
    try {
      const accessToken = await this.ensureAccessToken();
      await this.ensureBaseFolderResolved();
      
      if (fileId === 'root') {
        throw new StorageError(
          "Der Root-Ordner hat keinen binären Inhalt",
          "INVALID_OPERATION",
          this.id
        );
      }

      // Prüfe, ob fileId ein Base64-kodierter Pfad ist (aus ingestion-service)
      // Versuche zu dekodieren - wenn erfolgreich, handelt es sich um einen Pfad
      // WICHTIG: OneDrive Item-IDs sehen manchmal wie Base64 aus, müssen aber direkt verwendet werden
      let isPath = false
      let normalizedPath = ''
      
      // Prüfe zuerst: Wenn fileId wie eine OneDrive Item-ID aussieht (32 Zeichen, alphanumerisch), behandle direkt als Item-ID
      // OneDrive Item-IDs haben typischerweise das Format: 32 Zeichen alphanumerisch (z.B. "01XERETUL7BWNVHE3CV5CJ65TLD5WNPOTG")
      const looksLikeOneDriveItemId = /^[A-Z0-9]{32,}$/.test(fileId)
      
      if (!looksLikeOneDriveItemId) {
        // Nur wenn es nicht wie eine OneDrive Item-ID aussieht, versuche Base64-Decodierung
        try {
          const decoded = Buffer.from(fileId, 'base64').toString('utf-8')
          // Wenn Dekodierung erfolgreich ist und das Ergebnis wie ein Pfad aussieht
          if (decoded && decoded.includes('/') && !decoded.match(/^[A-Za-z0-9_-]+$/)) {
            // Prüfe auf ungültige UTF-8 Zeichen (z.B. durch falsche Encoding)
            // Einfache Prüfung: Wenn der String viele nicht-druckbare Zeichen enthält, ist er wahrscheinlich falsch dekodiert
            const invalidChars = decoded.match(/[\x00-\x08\x0B-\x0C\x0E-\x1F\x7F-\x9F]/g)
            if (!invalidChars || invalidChars.length < decoded.length * 0.1) {
              // Weniger als 10% ungültige Zeichen - wahrscheinlich gültig
              isPath = true
              normalizedPath = decoded
            } else {
              console.warn('[OneDriveProvider] getBinary: Pfad enthält viele ungültige Zeichen, behandeln als Item-ID', {
                originalFileId: fileId.substring(0, 50), // Nur ersten 50 Zeichen loggen
                decodedPath: decoded.substring(0, 100), // Nur ersten 100 Zeichen loggen
                invalidCharsCount: invalidChars.length,
                totalLength: decoded.length
              })
              // Behandle als Item-ID statt Pfad
              isPath = false
              normalizedPath = ''
            }
          }
        } catch {
          // Nicht Base64-kodiert, behandele als Item-ID
        }
      } else {
        // Sieht wie eine OneDrive Item-ID aus - behandle direkt als Item-ID
        console.log('[OneDriveProvider] getBinary: Erkannt als OneDrive Item-ID', {
          fileId: fileId.substring(0, 50)
        })
      }

      let itemId = fileId
      let itemPath = ''
      
      const getBinaryStartTime = Date.now()
      FileLogger.info('OneDriveProvider', 'getBinary: Starte Laden der Datei', {
        fileId: fileId.substring(0, 50),
        isOneDriveItemId: looksLikeOneDriveItemId,
        isPath,
        normalizedPath: normalizedPath ? normalizedPath.substring(0, 100) : undefined,
      })

      // Wenn es ein Pfad ist, verwende Microsoft Graph's Pfad-Auflösung
      if (isPath && normalizedPath) {
        // Normalisiere den Pfad (ersetze Backslashes durch Forward-Slashes, entferne führende/trailing Slashes)
        const normalized = normalizedPath.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '')
        
        // Prüfe nochmal auf ungültige Zeichen nach Normalisierung
        const hasInvalidChars = /[\x00-\x08\x0B-\x0C\x0E-\x1F\x7F-\x9F]/.test(normalized)
        if (hasInvalidChars) {
          console.error('[OneDriveProvider] getBinary: Pfad enthält ungültige Zeichen nach Normalisierung', {
            originalFileId: fileId.substring(0, 50),
            normalizedPath: normalized.substring(0, 200), // Nur ersten 200 Zeichen loggen
          })
          throw new StorageError(
            `Ungültiger Pfad: Enthält ungültige Zeichen. Bitte verwenden Sie die Item-ID statt des Pfads.`,
            "INVALID_INPUT",
            this.id
          );
        }
        
        // Pfad relativ zum baseFolder auflösen; er darf nicht aus ihm hinausführen
        pruefeRelativenPfad(normalized, this.id)
        const fullPath = this.basePath 
          ? `${this.basePath.replace(/^\/+|\/+$/g, '')}/${normalized}`.replace(/^\/+|\/+$/g, '')
          : normalized
        
        console.log('[OneDriveProvider] getBinary: Pfad erkannt', {
          originalFileId: fileId.substring(0, 50),
          decodedPath: normalized,
          basePath: this.basePath,
          fullPath,
        })
        
        // URL-encode den Pfad für Microsoft Graph
        // WICHTIG: encodeURIComponent kodiert alle Sonderzeichen korrekt
        const encodedPath = encodeURIComponent(fullPath)
        itemPath = `root:/${encodedPath}`
        
        // Versuche Item-ID über Pfad zu erhalten
        let pathItemResponse: Response;
        try {
          const pathUrl = `https://graph.microsoft.com/v1.0/me/drive/${itemPath}`
          console.log('[OneDriveProvider] getBinary: Versuche Pfad aufzulösen', {
            pathUrl: pathUrl.replace(accessToken, '[TOKEN]'),
            fullPath
          })
          
          pathItemResponse = await this.fetchWithRetry(pathUrl, {
          headers: {
            'Authorization': `Bearer ${accessToken}`
          }
          });
        } catch (fetchError) {
          // Netzwerkfehler abfangen
          console.error('[OneDriveProvider] getBinary: Netzwerkfehler beim Abrufen des Pfads', {
            fullPath,
            error: fetchError instanceof Error ? fetchError.message : 'Unknown error'
          })
          throw new StorageError(
            `Netzwerkfehler beim Abrufen des Pfads "${normalized}": ${fetchError instanceof Error ? fetchError.message : 'Failed to fetch'}`,
            "NETWORK_ERROR",
            this.id
          );
        }

        if (pathItemResponse.ok) {
          const pathItem = await pathItemResponse.json() as OneDriveFile
          itemId = pathItem.id
          console.log('[OneDriveProvider] getBinary: Pfad erfolgreich aufgelöst', {
            path: fullPath,
            itemId,
          })
        } else {
          // Fallback: Versuche direkt mit Pfad
          const errorData = await pathItemResponse.json().catch(() => ({}))
          console.error('[OneDriveProvider] getBinary: Fehler beim Auflösen des Pfads', {
            path: fullPath,
            itemPath,
            status: pathItemResponse.status,
            error: errorData,
          })
          throw new StorageError(
            `Fehler beim Auflösen des Pfads "${normalized}": ${errorData.error?.message || pathItemResponse.statusText}`,
            "API_ERROR",
            this.id
          )
        }
      }

      // Dateiinformationen abrufen, um den MIME-Typ zu erhalten
      pruefeOneDriveKennung(itemId, this.id)
      let itemResponse: Response;
      try {
        itemResponse = await this.fetchWithRetry(`https://graph.microsoft.com/v1.0/me/drive/items/${encodeURIComponent(itemId)}`, {
        headers: {
          'Authorization': `Bearer ${accessToken}`
        }
      });
      } catch (fetchError) {
        // Netzwerkfehler abfangen
        throw new StorageError(
          `Netzwerkfehler beim Abrufen der Dateiinformationen: ${fetchError instanceof Error ? fetchError.message : 'Failed to fetch'}`,
          "NETWORK_ERROR",
          this.id
        );
      }

      if (!itemResponse.ok) {
        const errorData = await itemResponse.json();
        throw new StorageError(
          `Fehler beim Abrufen der Dateiinformationen: ${errorData.error?.message || itemResponse.statusText}`,
          "API_ERROR",
          this.id
        );
      }

      const fileInfo = await itemResponse.json() as OneDriveFile;
      await this.grenze.pruefeGelesen(fileInfo);
      const itemInfoDuration = Date.now() - getBinaryStartTime
      
      FileLogger.info('OneDriveProvider', 'getBinary: Dateiinformationen abgerufen', {
        fileId: itemId.substring(0, 50),
        fileName: fileInfo.name,
        fileSize: fileInfo.size,
        mimeType: fileInfo.file?.mimeType,
        durationMs: itemInfoDuration,
      })
      
      if (fileInfo.folder) {
        throw new StorageError(
          "Der angegebene Pfad ist ein Ordner und hat keinen binären Inhalt",
          "INVALID_OPERATION",
          this.id
        );
      }

      // Dateiinhalt abrufen
      const contentStartTime = Date.now()
      FileLogger.info('OneDriveProvider', 'getBinary: Starte Laden des Dateiinhalts', {
        fileId: itemId.substring(0, 50),
        fileName: fileInfo.name,
        fileSize: fileInfo.size,
      })
      
      let contentResponse: Response;
      try {
        contentResponse = await this.fetchWithRetry(`https://graph.microsoft.com/v1.0/me/drive/items/${encodeURIComponent(itemId)}/content`, {
        headers: {
          'Authorization': `Bearer ${accessToken}`
        }
      });
      } catch (fetchError) {
        const contentDuration = Date.now() - contentStartTime
        FileLogger.error('OneDriveProvider', 'getBinary: Netzwerkfehler beim Laden des Dateiinhalts', {
          fileId: itemId.substring(0, 50),
          fileName: fileInfo.name,
          durationMs: contentDuration,
          error: fetchError instanceof Error ? fetchError.message : String(fetchError),
        })
        // Netzwerkfehler abfangen
        throw new StorageError(
          `Netzwerkfehler beim Abrufen des Dateiinhalts: ${fetchError instanceof Error ? fetchError.message : 'Failed to fetch'}`,
          "NETWORK_ERROR",
          this.id
        );
      }

      const contentDuration = Date.now() - contentStartTime
      
      if (!contentResponse.ok) {
        FileLogger.error('OneDriveProvider', 'getBinary: Fehler beim Abrufen des Dateiinhalts', {
          fileId: itemId.substring(0, 50),
          fileName: fileInfo.name,
          status: contentResponse.status,
          statusText: contentResponse.statusText,
          durationMs: contentDuration,
        })
        throw new StorageError(
          `Fehler beim Abrufen des Dateiinhalts: ${contentResponse.statusText}`,
          "API_ERROR",
          this.id
        );
      }

      const blobStartTime = Date.now()
      const blob = await contentResponse.blob();
      const blobDuration = Date.now() - blobStartTime
      const mimeType = fileInfo.file?.mimeType || contentResponse.headers.get('content-type') || 'application/octet-stream';
      const totalDuration = Date.now() - getBinaryStartTime

      FileLogger.info('OneDriveProvider', 'getBinary: Datei erfolgreich geladen', {
        fileId: itemId.substring(0, 50),
        fileName: fileInfo.name,
        fileSize: fileInfo.size,
        blobSize: blob.size,
        mimeType,
        itemInfoDurationMs: itemInfoDuration,
        contentDurationMs: contentDuration,
        blobDurationMs: blobDuration,
        totalDurationMs: totalDuration,
      })

      return { blob, mimeType };
    } catch (error) {
      console.error('[OneDriveProvider] getBinary Fehler:', error);
      if (error instanceof StorageError) {
        throw error;
      }
      // Netzwerkfehler erkennen (Failed to fetch)
      if (error instanceof TypeError && error.message === 'Failed to fetch') {
        throw new StorageError(
          "Netzwerkfehler: Verbindung zu OneDrive konnte nicht hergestellt werden. Bitte überprüfen Sie Ihre Internetverbindung.",
          "NETWORK_ERROR",
          this.id
        );
      }
      throw new StorageError(
        error instanceof Error ? error.message : "Unbekannter Fehler beim Abrufen des Binärinhalts",
        "UNKNOWN_ERROR",
        this.id
      );
    }
  }



  async getPathById(itemId: string): Promise<string> {
    try {
      const accessToken = await this.ensureAccessToken();
      await this.ensureBaseFolderResolved();
      
      if (itemId === 'root') {
        return '/';
      }

      // Item-Informationen abrufen mit $select für optimierte Payload-Größe
      // Nur benötigte Felder: name und parentReference für Pfad-Aufbau
      const selectFields = 'id,name,parentReference,remoteItem';
      pruefeOneDriveKennung(itemId, this.id);
      const response = await this.fetchWithRetry(`https://graph.microsoft.com/v1.0/me/drive/items/${encodeURIComponent(itemId)}?$select=${selectFields}`, {
        headers: {
          'Authorization': `Bearer ${accessToken}`
        }
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new StorageError(
          `Fehler beim Abrufen des Pfads: ${errorData.error?.message || response.statusText}`,
          "API_ERROR",
          this.id
        );
      }

      const item = await response.json() as OneDriveFile;
      await this.grenze.pruefeGelesen(item);
      if (await this.grenze.istBasis(item.id)) return '/';

      const elternPfad = item.parentReference?.path;
      if (elternPfad === undefined) return item.name;
      return relativerPfad(elternPfad, item.name, this.basePath) ?? await this.pfadUeberNamen(item);
    } catch (error) {
      console.error('[OneDriveProvider] getPathById Fehler:', error);
      if (error instanceof StorageError) {
        throw error;
      }
      throw new StorageError(
        error instanceof Error ? error.message : "Unbekannter Fehler beim Abrufen des Pfads",
        "UNKNOWN_ERROR",
        this.id
      );
    }
  }

  /**
   * Pfad ueber die Namen der Elternordner. Noetig, wenn der gemeldete Pfad nicht
   * mit dem eingetragenen Library-Ordner beginnt (Ordner inzwischen umbenannt
   * oder verschoben) — der fremde Teil des Pfads wird nie herausgegeben.
   */
  private async pfadUeberNamen(item: OneDriveFile): Promise<string> {
    const namen = [item.name];
    let elternId = item.parentReference?.id;
    while (elternId && !(await this.grenze.istBasis(elternId))) {
      const ordner = await this.getItemById(elternId);
      namen.unshift(ordner.metadata.name);
      elternId = ordner.parentId;
    }
    return `/${namen.join('/')}`;
  }

  async getDownloadUrl(itemId: string): Promise<string> {
    try {
      const accessToken = await this.ensureAccessToken();
      await this.grenze.pruefe(itemId);
      
      const response = await this.fetchWithRetry(
        `https://graph.microsoft.com/v1.0/me/drive/items/${encodeURIComponent(itemId)}?select=@microsoft.graph.downloadUrl`,
        {
          headers: {
            'Authorization': `Bearer ${accessToken}`,
            'Accept': 'application/json'
          }
        }
      );

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      const data = await response.json();
      if (!data['@microsoft.graph.downloadUrl']) {
        throw new Error('Keine Download-URL in der API-Antwort');
      }

      return data['@microsoft.graph.downloadUrl'];
    } catch (error) {
      console.error('[OneDriveProvider] getDownloadUrl Fehler:', error);
      if (error instanceof StorageError) throw error;
      throw new StorageError('Fehler beim Abrufen der Download-URL: ' + (error instanceof Error ? error.message : String(error)));
    }
  }

  async getStreamingUrl(itemId: string): Promise<string> {
    // WICHTIG: Für die Anzeige von PDFs (und anderen Dateien) im Browser verwenden wir
    // eine Proxy-Route statt der direkten Microsoft-URL. Die Microsoft Graph API URL
    // (`@microsoft.graph.downloadUrl`) hat standardmäßig `Content-Disposition: attachment`,
    // was einen Download statt einer inline-Anzeige auslöst.
    //
    // Die Proxy-Route `/api/storage?action=binary` lädt die Datei über `getBinary` und
    // setzt für PDFs `Content-Disposition: inline`, damit sie im Browser angezeigt werden.
    //
    // Hinweis: Die direkte URL wäre schneller, aber für PDFs in iframes funktioniert sie nicht.
    // Falls Performance kritisch ist und keine inline-Anzeige benötigt wird, kann man
    // getDownloadUrl() verwenden, die weiterhin die direkte Microsoft-URL zurückgibt.
    //
    // Die Adresse führt nur auf unsere eigene Route; ob die Datei zur Library gehört,
    // prüft `getBinary` dort beim Abruf. Hier eine Abfrage je Bild würde Galerien ausbremsen.
    if (itemId !== 'root') pruefeOneDriveKennung(itemId, this.id);
    const libraryId = this.library?.id;
    if (!libraryId) {
      throw new StorageError('Library-ID fehlt für Streaming-URL');
    }
    
    // Verwende die baseUrl (API-Basis) oder baue eine relative URL
    // Die baseUrl wird vom StorageFactory gesetzt und zeigt auf das API-Root
    const baseApiUrl = this.baseUrl || '';
    
    // Baue die Proxy-URL, die über die generische Storage-Route läuft
    // Diese Route lädt die Datei und setzt korrekte Headers für inline-Anzeige
    return `${baseApiUrl}/api/storage?action=binary&fileId=${encodeURIComponent(itemId)}&libraryId=${encodeURIComponent(libraryId)}`;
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
      // Eltern in den Cache schreiben, falls sie fehlen.
      // Bewusster Schluck: Wenn der Eltern-Lookup fehlschlaegt (z.B. weil der
      // User keine Berechtigung mehr fuer einen tieferen Ordner hat), bricht
      // das den Pfad-Aufbau nicht ab — die UI zeigt dann nur die kuerzere
      // Breadcrumb. Wir loggen den Fehler, statt ihn still zu schlucken.
      if (parentId !== 'root' && !pathItems.find(item => item.id === parentId)) {
        try {
          const parentItem = await this.getItemById(parentId);
          pathItems.push(parentItem);
        } catch (parentErr) {
          FileLogger.warn('OneDriveProvider', 'getPathItemsById: Eltern-Item konnte nicht geladen werden', {
            parentId,
            error: parentErr instanceof Error ? parentErr.message : String(parentErr),
          });
        }
      }
      pathItems.push(folder);
      parentId = folder.id;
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