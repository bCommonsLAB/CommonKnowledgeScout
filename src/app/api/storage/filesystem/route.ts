/**
 * @fileoverview Filesystem Storage API Route - Server-side Filesystem Operations
 * 
 * @description
 * API route handler for filesystem storage operations. Provides server-side file and folder
 * management including list, get, create, delete, move, rename, and upload operations.
 * Handles authentication, library validation, and file system access. Uses FileSystemProvider
 * for actual file operations.
 * 
 * @module storage
 * 
 * @exports
 * - GET: List items, get item, download file
 * - POST: Create folder, upload file
 * - DELETE: Delete item
 * - PATCH: Move item, rename item
 * 
 * @usedIn
 * - Next.js framework: Route handler for /api/storage/filesystem
 * - src/lib/storage/filesystem-provider.ts: Provider calls this API
 * - src/lib/storage/filesystem-client.ts: Client calls this API
 * 
 * @dependencies
 * - @/lib/auth/sitzungs-email: E-Mail der angemeldeten Person
 * - @/lib/services/library-service: Library service for validation
 * - @/lib/storage/types: Storage types
 * - @/types/library: Library types
 * - fs/promises: Node.js filesystem operations
 */

import { NextRequest, NextResponse } from 'next/server';
import { isUtf8 } from 'buffer';
import { promises as fs } from 'fs';
import { Stats } from 'fs';
import * as pathLib from 'path';
import mime from 'mime-types';
import type { StorageError, StorageItem } from '@/lib/storage/types';
import { Library as LibraryType } from '@/types/library';
import { archivSperreAntwort } from '@/lib/library-access/archiv-recht';
import { LibraryService } from '@/lib/services/library-service';
import { sitzungsPerson } from '@/lib/auth/sitzungs-email';
import { AuthLogger } from '@/lib/debug/logger';
import { kennungAusRelativemPfad } from '@/lib/storage/pfad-kennung';
import { ausserhalbDerLibrary, grenzStatus, pruefeEintragsname, pruefeRelativenPfad } from '@/lib/storage/library-grenze';
import { LOKALER_PROVIDER, liegtDarin, lokalerPfadAusKennung, lokalesZiel, pruefeBasisordner, pruefeLokalenOrt } from '@/lib/storage/lokale-grenze';
import { helferOrdnerFuerZugriff } from '@/lib/verbindung/helfer-ordner';
import { meldeAusDerApp, personDerSitzung, schreibeMitUrheber } from '@/lib/urheberschaft/dateien';
import { mitgestaltenRechtAntwort } from '@/lib/library-access/mitgestalten-recht';

// Force dynamic rendering - verhindert Caching
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// Debug-Zeitstempel für jeden Request
const REQUEST_ID = () => `REQ_${Date.now()}_${Math.random().toString(36).substring(7)}`;

// Minimal-Logging über ENV schaltbar
const VERBOSE = process.env.DEBUG_FILESYSTEM === 'true';
const vLog = (...args: unknown[]) => { if (VERBOSE) console.log(...args); };
const vWarn = (...args: unknown[]) => { if (VERBOSE) console.warn(...args); };

/**
 * Normalisiert Query-Parameter, die aus Client-Bugs gelegentlich als String "undefined"/"null" kommen.
 * In diesem Projekt ist "root" der sichere Default für FileSystem-IDs.
 */
function normalizeFileIdParam(value: string | null | undefined): string {
  const v = (value ?? '').trim()
  if (!v) return 'root'
  if (v === 'undefined' || v === 'null') return 'root'
  return v
}

/**
 * E-Mail der angemeldeten Person — nur aus der Sitzung. Im Modus `lokal` ist
 * das der feste Besitzer. Server-Code ohne Sitzung ruft diese Route nicht auf,
 * er nimmt `getServerProvider` (direkter Dateisystem-Provider).
 */
async function getUserEmail(): Promise<string | undefined> {
  try {
    const { email, isAuthenticated } = await sitzungsPerson();
    if (email) return email;
    AuthLogger.warn('FileSystemAPI', isAuthenticated ? 'User has no email addresses' : 'No session');
  } catch (error) {
    AuthLogger.error('FileSystemAPI', 'Authentication failed', error);
  }
  return undefined;
}

async function getLibrary(libraryId: string, email: string): Promise<LibraryType | undefined | NextResponse> {
  // Zentrale Berechtigungsprüfung über LibraryService.getLibrary():
  // Prüft eigene Libraries UND Co-Creator-/Reader-Zugriff automatisch.
  const libraryService = LibraryService.getInstance();
  const lib = await libraryService.getLibrary(email, libraryId);
  if (lib) {
    const gesperrt = await archivSperreAntwort(libraryId, email);
    if (gesperrt) return gesperrt;
  }
  if (!lib || lib.type !== 'helfer') return lib ?? undefined;
  // Welle H3b „Dateien bei den Helfern“: Es gilt der Ordner DIESES Rechners,
  // nur nach bestandener Kennungspruefung. An der Web-Instanz, ohne Ordner
  // oder bei abweichenden Kennungen: 423 mit Klartext, kein Zugriff.
  try {
    return { ...lib, path: await helferOrdnerFuerZugriff(lib.id) };
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : String(error), errorCode: 'HELFER_ORDNER_GESPERRT', libraryId },
      { status: 423 },
    );
  }
}


/**
 * Absoluter Pfad zu einer Kennung. Er liegt nachweislich im Library-Ordner, auch
 * über Verknüpfungen (`lokale-grenze.ts`). Nur 'root' ergibt den Library-Ordner:
 * Ein Rückfall darauf würde beim Löschen das ganze Verzeichnis treffen.
 */
async function getPathFromId(library: LibraryType, fileId: string): Promise<string> {
  // Clients schicken gelegentlich die Texte "undefined"/"null" statt root.
  const kennung = fileId === 'undefined' || fileId === 'null' ? 'root' : fileId;
  return lokalerPfadAusKennung(library.path, kennung);
}

/** Antwort auf einen Fehler: ohne Serverpfade, Einzelheiten stehen im Server-Log. */
function fehlerAntwort(error: unknown): { error: string; status: number } {
  const status = grenzStatus(error);
  if (status !== null) return { error: (error as Error).message, status };
  const code = (error as NodeJS.ErrnoException).code;
  if (code === 'ENOENT') return { error: 'Datei oder Ordner nicht gefunden', status: 500 };
  // Meldungen des Dateisystems nennen den vollen Pfad auf dem Server.
  if (typeof (error as NodeJS.ErrnoException).syscall === 'string') {
    return { error: `Fehler beim Zugriff auf das Dateisystem (${code ?? 'unbekannt'})`, status: 500 };
  }
  return { error: error instanceof Error ? error.message : 'Unbekannter Fehler', status: 500 };
}

/**
 * Heuristik: In diesem Projekt sind Storage-IDs Base64 (siehe getIdFromPath()).
 * Wenn Clients aus Versehen einen Dateinamen oder relativen Pfad schicken, wollen wir NICHT dekodieren,
 * weil Buffer.from(x, 'base64') sonst Müll erzeugt (Windows-Pfade mit "��").
 */
function isLikelyBase64Id(value: string): boolean {
  if (!value) return false
  if (value === 'root') return true
  // Auch kurze Kennungen (Ordnername bis fünf Zeichen) sind Kennungen, keine Namen.
  const klartext = Buffer.from(value, 'base64')
  if (klartext.length > 0 && klartext.toString('base64') === value && isUtf8(klartext)) return true
  // Base64 alphabet (+ optional "=" padding). encodeURIComponent bleibt auf Client-Seite, daher hier normale Base64.
  if (!/^[A-Za-z0-9+/=]+$/.test(value)) return false
  if (value.length < 8) return false
  if (value.length % 4 !== 0) return false
  return true
}

/**
 * Windows-sicherer Dateiname: entfernt Pfadtrenner/Reservierte Zeichen.
 * (Wir vermeiden komplizierte Logik – Ziel ist nur: kein Path-Traversal + kein Crash.)
 */
function sanitizeFileName(input: string): string {
  const raw = typeof input === 'string' ? input : ''
  const trimmed = raw.trim()
  if (!trimmed) return ''
  // Entferne Pfadsegmente (nur Basename)
  const base = trimmed.replace(/\\/g, '/').split('/').pop() || ''
  // Entferne Windows-reservierte Zeichen + Control chars
  return base
    .replace(/[<>:"/\\|?*\u0000-\u001F]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
}

// Konvertiert einen Pfad in eine ID
function getIdFromPath(library: LibraryType, absolutePath: string): string {
  if (!liegtDarin(library.path, absolutePath)) throw ausserhalbDerLibrary(LOKALER_PROVIDER);
  // Eine Stelle fuer die Pfad-Kennung (Welle H3b): die Kennungspruefung der Helfer bildet sie gleich.
  return kennungAusRelativemPfad(pathLib.relative(library.path, absolutePath).split(pathLib.sep).join('/'));
}

// Konvertiert Stats in ein StorageItem
async function statsToStorageItem(library: LibraryType, absolutePath: string, stats: Stats): Promise<StorageItem> {
  const id = getIdFromPath(library, absolutePath);
  const parentId = id === 'root' ? 'root' : getIdFromPath(library, pathLib.dirname(absolutePath));

  return {
    id,
    parentId,
    type: stats.isDirectory() ? 'folder' : 'file',
    metadata: {
      name: pathLib.basename(absolutePath),
      size: stats.size,
      mimeType: stats.isFile() ? mime.lookup(absolutePath) || 'application/octet-stream' : 'folder',
      modifiedAt: stats.mtime
    }
  };
}

/**
 * Prüft, ob ein Pfad ein Shadow-Twin-Ordner ist (beginnt mit Punkt)
 */
function isShadowTwinFolderPath(absolutePath: string, libraryPath: string): boolean {
  // Normalisiere Pfade für Vergleich
  const normalizedPath = pathLib.normalize(absolutePath).replace(/\\/g, '/');
  const normalizedLibraryPath = pathLib.normalize(libraryPath).replace(/\\/g, '/');
  
  // Prüfe, ob der Pfad innerhalb der Bibliothek liegt
  if (!normalizedPath.startsWith(normalizedLibraryPath)) {
    return false;
  }
  
  // Extrahiere den relativen Pfad zur Bibliothek
  const relativePath = normalizedPath.slice(normalizedLibraryPath.length).replace(/^\/+/, '');
  
  // Prüfe, ob ein Ordner-Name im Pfad mit Punkt beginnt (Shadow-Twin-Ordner)
  const pathParts = relativePath.split('/');
  return pathParts.some(part => part.startsWith('.') && part.length > 1);
}

// Listet Items in einem Verzeichnis
async function listItems(library: LibraryType, fileId: string): Promise<StorageItem[]> {
  const absolutePath = await getPathFromId(library, fileId);
  
  try {
    // Prüfe zuerst, ob das Verzeichnis existiert
    const stats = await fs.stat(absolutePath);
    if (!stats.isDirectory()) {
      console.error(`[API] Pfad ist kein Verzeichnis: "${absolutePath}"`);
      const error = new Error('Der angegebene Pfad ist kein Verzeichnis');
      error.name = 'NotDirectoryError';
      throw error;
    }
    
    const items = await fs.readdir(absolutePath, { withFileTypes: true });
    
    const itemPromises = items.map(async (item) => {
      const itemPath = pathLib.join(absolutePath, item.name);
      try {
        // Nur Verknüpfungen können hinausführen; der Ordner selbst ist geprüft.
        if (item.isSymbolicLink()) await pruefeLokalenOrt(library.path, itemPath);
        const stats = await fs.stat(itemPath);
        return await statsToStorageItem(library, itemPath, stats);
      } catch (error) {
        console.warn('[API][filesystem][list] Eintrag nicht aufgelistet', { name: item.name, code: (error as NodeJS.ErrnoException).code });
        return null;
      }
    });

    const results = await Promise.all(itemPromises);
    const validResults = results.filter((item): item is StorageItem => item !== null);
    
    return validResults;
  } catch (error) {
    console.error(`[API] Fehler beim Lesen des Verzeichnisses "${absolutePath}":`, error);
    
    // Spezifische Fehlerbehandlung für verschiedene Fehlertypen
    if (error instanceof Error) {
      // NodeJS SystemError hat eine code Eigenschaft
      const nodeError = error as Error & { code?: string };
      if (nodeError.code === 'ENOENT') {
        // Verzeichnis existiert nicht
        // Prüfe, ob es ein Shadow-Twin-Ordner ist (kann nach Migration gelöscht worden sein)
        if (isShadowTwinFolderPath(absolutePath, library.path)) {
          // Shadow-Twin-Ordner wurde wahrscheinlich nach Migration gelöscht
          // Gebe leeres Array zurück statt Fehler zu werfen
          console.log(`[API] Shadow-Twin-Ordner nicht gefunden (wahrscheinlich nach Migration gelöscht): "${absolutePath}"`);
          return [];
        }
        
        // Prüfe, ob es der Bibliotheks-Pfad selbst ist
        const normalizedPath = pathLib.normalize(absolutePath).replace(/\\/g, '/');
        const normalizedLibraryPath = pathLib.normalize(library.path).replace(/\\/g, '/');
        if (normalizedPath === normalizedLibraryPath) {
          // Bibliothek selbst nicht gefunden - echter Fehler
          const specificError = new Error(`Die Bibliothek "${library.label}" konnte nicht gefunden werden: Ihr Ordner fehlt auf dem Server.`);
          specificError.name = 'LibraryPathNotFoundError';
          throw specificError;
        }
        
        // Anderes Verzeichnis nicht gefunden - gebe leeres Array zurück
        console.log(`[API] Verzeichnis nicht gefunden: "${absolutePath}"`);
        return [];
      } else if (nodeError.code === 'EACCES') {
        // Keine Berechtigung
        const specificError = new Error(`Keine Berechtigung für den Zugriff auf die Bibliothek "${library.label}"`);
        specificError.name = 'LibraryAccessDeniedError';
        throw specificError;
      } else if (error.name === 'NotDirectoryError') {
        // Bereits behandelt
        throw error;
      }
    }
    
    // Für alle anderen Fehler
    throw error;
  }
}

/**
 * Verarbeitet Anfragen, wenn eine Bibliothek nicht gefunden wurde
 */
async function handleLibraryNotFound(libraryId: string, userEmail?: string): Promise<NextResponse> {
  
  return NextResponse.json({ 
    error: `Bibliothek mit ID: ${libraryId} nicht gefunden`,
    errorCode: 'LIBRARY_NOT_FOUND',
    libraryId: libraryId,
    userEmail: userEmail
  }, { status: 404 });
}

export async function GET(request: NextRequest) {
  // TEST: Sofortige Response um zu sehen ob die Route überhaupt erreicht wird
  const testParam = request.nextUrl.searchParams.get('test');
  if (testParam === 'ping') {
    return new NextResponse('PONG - Route is reachable!', {
      status: 200,
      headers: {
        'Content-Type': 'text/plain',
        'X-Test-Response': 'true',
        'X-Timestamp': new Date().toISOString()
      }
    });
  }
  
  
  const requestId = REQUEST_ID();
  
  // Auch in die Response schreiben
  const debugHeaders = new Headers();
  debugHeaders.set('X-Debug-Request-Id', requestId);
  debugHeaders.set('X-Debug-Timestamp', new Date().toISOString());
  
  const url = new URL(request.url);
  const action = url.searchParams.get('action');
  const fileId = normalizeFileIdParam(url.searchParams.get('fileId'));
  const libraryId = url.searchParams.get('libraryId');
  
  vLog(`[API][filesystem] GET Request:`, {
    requestId,
    action,
    fileId,
    libraryId,
    timestamp: new Date().toISOString()
  });
  
  // Validiere erforderliche Parameter
  if (!libraryId) {
    vWarn(`[API][filesystem] ❌ Fehlender libraryId Parameter`);
    return NextResponse.json({ 
      error: 'libraryId is required',
      errorCode: 'MISSING_LIBRARY_ID',
      requestId 
    }, { status: 400 });
  }

  // fileId ist absichtlich optional (root fallback), damit Requests wie fileId=undefined nicht 404/500 erzeugen.

  const userEmail = await getUserEmail();
  if (!userEmail) {
    vWarn(`[API][filesystem] ❌ Keine E-Mail gefunden`);
    return NextResponse.json({ 
      error: 'Nicht authentifiziert',
      errorCode: 'NO_USER_EMAIL',
      requestId 
    }, { status: 401 });
  }


  const library = await getLibrary(libraryId, userEmail);
  if (library instanceof NextResponse) return library;

  if (!library) {
    console.warn(`[API][filesystem] ❌ Bibliothek nicht gefunden`);
    return handleLibraryNotFound(libraryId, userEmail);
  }

  // WICHTIG: Diese Route ist nur für lokale Filesystem-Libraries gedacht
  // OneDrive-/Nextcloud-Libraries haben eigene Routen
  if (library.type === 'onedrive' || library.type === 'nextcloud') {
    const routeHint = library.type === 'nextcloud'
      ? '/api/storage/nextcloud'
      : '/api/storage';
    console.warn(`[API][filesystem] ❌ Diese Route unterstützt keine ${library.type}-Libraries. Verwende ${routeHint}`, {
      libraryId: library.id,
      libraryType: library.type,
      action,
      fileId
    });
    return NextResponse.json({ 
      error: `${library.type}-Libraries werden über ${routeHint} unterstützt, nicht über /api/storage/filesystem`,
      errorCode: 'WRONG_ROUTE_FOR_PROVIDER',
      libraryId: library.id,
      libraryType: library.type,
      requestId 
    }, { status: 400 });
  }

  vLog(`[API][filesystem] Bibliothek gefunden:`, {
    libraryId: library.id,
    libraryLabel: library.label,
    libraryPath: library.path,
    libraryType: library.type
  });

  try {
    switch (action) {
      case 'list': {
        vLog(`[API][filesystem][list] Starte Verzeichnisauflistung:`, {
          requestId,
          fileId,
          libraryId,
          libraryPath: library.path
        });
        
        const items = await listItems(library, fileId);
        
        vLog(`[API][filesystem][list] Erfolgreich ${items.length} Items geladen:`, {
          requestId,
          itemCount: items.length,
          fileId
        });
        
        return NextResponse.json(items, { headers: debugHeaders });
      }

      case 'get': {
        try {
          const absolutePath = await getPathFromId(library, fileId);
          const stats = await fs.stat(absolutePath);
          const item = await statsToStorageItem(library, absolutePath, stats);
          return NextResponse.json(item, { headers: debugHeaders });
        } catch (error) {
          const nodeError = error as NodeJS.ErrnoException;
          if (nodeError.code === 'ENOENT') {
            const absolutePath = await getPathFromId(library, fileId);
            console.error('[API][filesystem][get] Datei nicht gefunden:', {
              fileId,
              absolutePath,
              libraryId,
              userEmail,
              requestId
            });
            return NextResponse.json({ 
              error: 'Datei nicht gefunden',
              errorCode: 'FILE_NOT_FOUND',
              fileId,
              requestId
            }, { status: 404 });
          }
          throw error; // Andere Fehler weiterwerfen
        }
      }

      case 'binary': {
        vLog(`[API][filesystem][binary] 🖼️ Binary-Request gestartet:`, {
          requestId,
          fileId,
          libraryId,
          userEmail,
          timestamp: new Date().toISOString()
        });

        try {
          if (!fileId || fileId === 'root') {
            console.error('[API][filesystem] Ungültige Datei-ID für binary:', {
              fileId,
              libraryId,
              userEmail
            });
            return NextResponse.json({ 
              error: 'Invalid file ID',
              errorCode: 'INVALID_FILE_ID',
              requestId 
            }, { status: 400 });
          }

          const absolutePath = await getPathFromId(library, fileId);

          let stats: Awaited<ReturnType<typeof fs.stat>>;
          try {
            stats = await fs.stat(absolutePath);
          } catch (error) {
            const nodeError = error as NodeJS.ErrnoException;
            if (nodeError.code === 'ENOENT') {
              // Datei nicht gefunden - gebe 404 zurück statt 500
              console.warn('[API][filesystem][binary] Datei nicht gefunden:', {
                fileId,
                absolutePath,
                libraryId,
                userEmail,
                requestId
              });
              return NextResponse.json({ 
                error: 'Datei nicht gefunden',
                errorCode: 'FILE_NOT_FOUND',
                fileId,
                requestId
              }, { status: 404 });
            }
            throw error; // Andere Fehler weiterwerfen
          }
          
          if (!stats.isFile()) {
            console.error('[API][filesystem] Keine Datei:', {
              path: absolutePath,
              libraryId,
              fileId,
              userEmail
            });
            return NextResponse.json({ 
              error: 'Not a file',
              errorCode: 'NOT_A_FILE',
              requestId 
            }, { status: 400 });
          }

          // Logge Dateigröße vor dem Lesen
          vLog(`[API][filesystem][binary] 📊 Starte Datei-Laden:`, {
            absolutePath,
            fileSize: stats.size,
            fileSizeMB: (stats.size / 1024 / 1024).toFixed(2),
            requestId
          });
          
          const readStartTime = Date.now();
          const content = await fs.readFile(absolutePath);
          const readDuration = Date.now() - readStartTime;
          
          vLog(`[API][filesystem][binary] ✅ Datei geladen:`, {
            absolutePath,
            fileSize: stats.size,
            fileSizeMB: (stats.size / 1024 / 1024).toFixed(2),
            readDurationMs: readDuration,
            readDurationSec: (readDuration / 1000).toFixed(2),
            requestId
          });

          const mimeType = mime.lookup(absolutePath) || 'application/octet-stream';
          vLog(`[API][filesystem][binary] 🏷️ MIME-Type erkannt:`, {
            mimeType,
            filename: pathLib.basename(absolutePath),
            extension: pathLib.extname(absolutePath)
          });
          
          // Spezielle Headers für PDFs, damit sie im Browser angezeigt werden
          const headers: HeadersInit = {
            'Content-Type': mimeType,
            'Content-Length': stats.size.toString(),
            'Cache-Control': 'no-store',
            'X-Debug-Request-Id': requestId,
            'X-Debug-File-Size': stats.size.toString(),
            'X-Debug-Mime-Type': mimeType
          };
          
          // Für PDFs Content-Disposition auf inline setzen
          // WICHTIG: Dateinamen bereinigen, um Probleme mit nicht-ASCII-Zeichen in HTTP-Headers zu vermeiden
          // RFC 5987-konforme Kodierung verwenden für Dateinamen mit Sonderzeichen
          if (mimeType === 'application/pdf') {
            const rawFilename = pathLib.basename(absolutePath);
            // Bereinige Dateinamen: Ersetze problematische Zeichen (z.B. typografische Apostrophe) durch ASCII-Äquivalente
            const cleanedFilename = rawFilename
              .replace(/['']/g, "'") // Typografische Apostrophe → Standard-Apostroph
              .replace(/[""]/g, '"') // Typografische Anführungszeichen → Standard-Anführungszeichen
              .replace(/[–—]/g, '-') // En/Em-Dash → Bindestrich
              .replace(/[^\x20-\x7E]/g, '_'); // Alle anderen nicht-ASCII-Zeichen → Unterstrich
            
            // Verwende RFC 5987-konforme Kodierung für den Dateinamen im Header
            // Format: filename="fallback"; filename*=UTF-8''encoded
            const encodedFilename = encodeURIComponent(rawFilename).replace(/'/g, "%27");
            headers['Content-Disposition'] = `inline; filename="${cleanedFilename}"; filename*=UTF-8''${encodedFilename}`;
          }
          
          vLog(`[API][filesystem][binary] 🚀 Sende Response:`, {
            status: 200,
            headers: Object.fromEntries(Object.entries(headers).filter(([key]) => !key.startsWith('X-Debug-'))),
            contentLength: content.length
          });
          
          return new NextResponse(content, { headers });
        } catch (error) {
          const errorMessage = error instanceof Error ? error.message : String(error);
          const errorName = error instanceof Error ? error.name : 'UnknownError';
          const errorStack = error instanceof Error ? error.stack : undefined;
          const status = grenzStatus(error);
          if (status !== null) {
            return NextResponse.json({ error: errorMessage, errorCode: (error as StorageError).code, requestId }, { status });
          }
          
          console.error('[API][filesystem] 💥 FEHLER:', {
            error: {
              message: errorMessage,
              name: errorName,
              stack: errorStack
            },
            action: 'binary',
            libraryId,
            fileId,
            userEmail,
            requestId
          });
          
          // Prüfe, ob es ein Header-Encoding-Problem ist
          const isHeaderEncodingError = errorMessage.includes('ByteString') || errorMessage.includes('character at index');
          
          return NextResponse.json({ 
            error: isHeaderEncodingError 
              ? 'Dateiname enthält ungültige Zeichen für HTTP-Header'
              : 'Fehler beim Laden der Datei',
            errorCode: isHeaderEncodingError ? 'HEADER_ENCODING_ERROR' : 'FILE_LOAD_ERROR',
            errorDetails: {
              message: fehlerAntwort(error).error,
              name: errorName,
              isHeaderEncodingError
            },
            requestId 
          }, { status: 500 });
        }
      }

      case 'path': {
        return handleGetPath(library, fileId);
      }

      default:
        console.error('[API][filesystem] Ungültige Aktion:', {
          action,
          libraryId,
          fileId,
          userEmail
        });
        return NextResponse.json({ 
          error: 'Invalid action',
          errorCode: 'INVALID_ACTION',
          requestId 
        }, { status: 400 });
    }
  } catch (error) {
    console.error(`[API][filesystem] 💥 FEHLER:`, {
      error: error instanceof Error ? {
        message: error.message,
        stack: error.stack,
        name: error.name
      } : error,
      action,
      libraryId,
      fileId,
      userEmail,
      requestId
    });
    
    // Spezifische Fehlerbehandlung
    let errorMessage = 'Unbekannter Server-Fehler';
    let statusCode = 500;
    
    if (error instanceof Error) {
      if (error.name === 'LibraryPathNotFoundError') {
        errorMessage = error.message;
        statusCode = 404;
      } else if (error.name === 'LibraryAccessDeniedError') {
        errorMessage = error.message;
        statusCode = 403;
      } else if (error.name === 'NotDirectoryError') {
        errorMessage = error.message;
        statusCode = 400;
      } else {
        const antwort = fehlerAntwort(error);
        errorMessage = antwort.error;
        statusCode = antwort.status;
      }
    }
    
    return NextResponse.json({ 
      error: errorMessage,
      errorCode: 'SERVER_ERROR',
      requestId
    }, { status: statusCode });
  }
}

export async function POST(request: NextRequest) {
  const searchParams = request.nextUrl.searchParams;
  const action = searchParams.get('action');
  const fileId = normalizeFileIdParam(searchParams.get('fileId'));
  const libraryId = searchParams.get('libraryId') || '';

  vLog(`[API] POST ${action} fileId=${fileId}, libraryId=${libraryId}`);

  const userEmail = await getUserEmail();

  if (!userEmail) {
    return NextResponse.json({ error: 'Nicht authentifiziert', errorCode: 'NO_USER_EMAIL' }, { status: 401 });
  }

  const library = await getLibrary(libraryId, userEmail);
  if (library instanceof NextResponse) return library;
  if (!library) {
    return handleLibraryNotFound(libraryId, userEmail);
  }
  const verweigert = await mitgestaltenRechtAntwort(userEmail, libraryId, 'Dateien ändern');
  if (verweigert) return verweigert;

  try {
    switch (action) {
      case 'createFolder': {
        const { name } = await request.json();
        const parentPath = await getPathFromId(library, fileId);
        const newFolderPath = await lokalesZiel(library.path, parentPath, name);
        
        await fs.mkdir(newFolderPath, { recursive: true });
        const stats = await fs.stat(newFolderPath);
        const item = await statsToStorageItem(library, newFolderPath, stats);
        
        return NextResponse.json(item);
      }

      case 'saveAndExtractZipInFolder': {
        // Performance-Optimierung für filesystem:
        // - statt N einzelner Upload-Requests (action=upload) nur 1 Request mit Base64-ZIP
        // - serverseitiges Entpacken + direktes Schreiben ins Filesystem
        const body = await request.json().catch(() => ({})) as { zipBase64?: unknown }
        const zipBase64 = typeof body.zipBase64 === 'string' ? body.zipBase64 : ''
        if (!zipBase64) {
          return NextResponse.json({ error: 'zipBase64 fehlt' }, { status: 400 })
        }

        const parentPath = await getPathFromId(library, fileId)
        await fs.mkdir(parentPath, { recursive: true })

        // ZIP laden
        const JSZip = await import('jszip')
        const zip = new JSZip.default()
        const buf = Buffer.from(zipBase64, 'base64')
        // Wenn der Input kein ZIP ist (oder leer), soll das NICHT als 500 hochpoppen.
        // Das passiert z.B. bei PDFs ohne eingebettete Bilder, wenn upstream ein leeres/kleines Payload liefert.
        const looksLikeZipMagic = buf.length >= 4 && buf[0] === 0x50 && buf[1] === 0x4b // 'PK'
        if (!looksLikeZipMagic || buf.length < 256) {
          return NextResponse.json({
            savedItems: [],
            skipped: true,
            reason: 'invalid_zip_or_too_small',
            bytes: buf.length,
          })
        }

        let zipContent: Awaited<ReturnType<typeof zip.loadAsync>>
        try {
          zipContent = await zip.loadAsync(buf)
        } catch (error) {
          const msg = error instanceof Error ? error.message : String(error)
          return NextResponse.json({
            savedItems: [],
            skipped: true,
            reason: 'invalid_zip',
            message: msg,
            bytes: buf.length,
          })
        }

        const saved: StorageItem[] = []

        for (const [zipPath, entry] of Object.entries(zipContent.files)) {
          if (entry.dir) continue

          // Nur Basename verwenden (kein Traversal)
          const originalName = zipPath.replace(/\\/g, '/').split('/').pop() || ''
          const safeNameRaw = sanitizeFileName(originalName)
          if (!safeNameRaw) continue

          // Gleiche Namenslogik wie in ImageExtractionService (minimal):
          // Konvertiere image_XXX → page_XXX (mit führenden Nullen)
          const finalName = safeNameRaw.replace(/^image_(\d+)/, (_m, pageNum: string) => {
            return `page_${String(pageNum).padStart(3, '0')}`
          })

          const outPath = await lokalesZiel(library.path, parentPath, finalName)
          const fileBuffer = await entry.async('nodebuffer')

          // Überschreiben ist ok (idempotenter Import)
          await fs.writeFile(outPath, fileBuffer, { flag: 'w' })
          const st = await fs.stat(outPath)
          const item = await statsToStorageItem(library, outPath, st)
          saved.push(item)
        }

        return NextResponse.json({ savedItems: saved })
      }

      case 'upload': {
        const formData = await request.formData();
        
        const file = formData.get('file');
  
        if (!file || !(file instanceof File)) {
          console.error('[API] Invalid file object received');
          return NextResponse.json({ error: 'No valid file provided' }, { status: 400 });
        }

        try {
          // IMPORTANT:
          // - fileId ist im Normalfall die Parent-Folder-ID (Base64).
          // - In manchen Browser-Flows kommt file.name als "blob" an; dann brauchen wir einen Fallback.
          // - Wenn Clients aus Versehen einen Dateinamen/relativen Pfad als fileId senden, dürfen wir NICHT Base64-dekodieren.
          const rawIncomingName = typeof file.name === 'string' ? file.name : ''
          const isBlobName = rawIncomingName.trim().length === 0 || rawIncomingName === 'blob'
          // Ein Name mit Pfad wird abgewiesen, nicht auf seinen letzten Teil gekürzt.
          if (!isBlobName) pruefeEintragsname(rawIncomingName, LOKALER_PROVIDER)

          // Fallback: wenn file.name="blob" und fileId keine Base64-ID ist, interpretieren wir fileId als Dateiname/relativen Pfad.
          const fileIdLooksLikePath = fileId !== 'root' && !isLikelyBase64Id(fileId)

          let parentPath = pruefeBasisordner(library.path)
          let finalFileName = sanitizeFileName(rawIncomingName)

          if (fileId === 'root') {
            parentPath = library.path
          } else if (isLikelyBase64Id(fileId)) {
            const decodedPath = await getPathFromId(library, fileId)
            try {
              const decodedStats = await fs.stat(decodedPath)
              if (decodedStats.isDirectory()) {
                parentPath = decodedPath
              } else {
                // fileId zeigt auf eine Datei → überschreibe genau diese Datei
                parentPath = pathLib.dirname(decodedPath)
                finalFileName = sanitizeFileName(pathLib.basename(decodedPath))
              }
            } catch (error) {
              if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
              // Pfad existiert noch nicht – interpretieren als Zielordner
              parentPath = decodedPath
            }
          } else if (fileIdLooksLikePath) {
            const normalized = pruefeRelativenPfad(fileId.replace(/\\/g, '/').replace(/^\/+/, ''), LOKALER_PROVIDER)
            if (normalized.trim().length > 0) {
              // Wenn es wie ein Dateipfad aussieht (hat Slash oder Extension), behandeln wir es als "library-relative file path"
              const looksLikeFile = normalized.includes('/') || /\.[A-Za-z0-9]{1,8}$/.test(normalized)
              if (looksLikeFile) {
                parentPath = pathLib.join(library.path, pathLib.dirname(normalized))
                finalFileName = sanitizeFileName(pathLib.basename(normalized))
              } else {
                // Sonst als Ordnername unterhalb der Library
                parentPath = pathLib.join(library.path, normalized)
              }
            }
          }

          // Wenn file.name="blob" und wir noch keinen sinnvollen Namen haben, nutzen wir fileId als Namen.
          if (isBlobName && (!finalFileName || finalFileName === 'blob') && fileIdLooksLikePath) {
            const normalized = fileId.replace(/\\/g, '/')
            finalFileName = sanitizeFileName(normalized.split('/').pop() || '')
          }

          if (!finalFileName) finalFileName = 'upload.bin'

          // Zielordner und Ziel liegen in der Library, sonst Fehler (kein Ausweichen auf die Wurzel)
          await pruefeLokalenOrt(library.path, parentPath)
          const filePath = await lokalesZiel(library.path, parentPath, finalFileName);

          // ENOENT Fix: Zielordner sicher erstellen
          await fs.mkdir(parentPath, { recursive: true })

          // WICHTIG: { flag: 'w' } überschreibt eine bestehende Datei.
          const relativerOrdner = pathLib.relative(library.path, parentPath).replace(/\\/g, '/');
          const item = await schreibeMitUrheber({
            library, userEmail: await personDerSitzung(), kanal: 'app',
            datei: new File([file], finalFileName, { type: file.type }),
            ordnerId: kennungAusRelativemPfad(relativerOrdner),
            ersetzt: async () => fs.stat(filePath).then(() => true, () => false),
            schreibe: async (datei) => {
              await fs.writeFile(filePath, Buffer.from(await datei.arrayBuffer()), { flag: 'w' });
              return statsToStorageItem(library, filePath, await fs.stat(filePath));
            },
          });
          
          return NextResponse.json(item);
        } catch (error) {
          console.error('[API] Upload processing error:', error);
          throw error; // Re-throw to be caught by the outer try-catch
        }
      }

      default:
        return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
    }
  } catch (error) {
    console.error('[API] Error:', error);
    const { error: meldung, status } = fehlerAntwort(error);
    return NextResponse.json({ error: meldung }, { status });
  }
}

export async function DELETE(request: NextRequest) {
  const searchParams = request.nextUrl.searchParams;
  const fileId = normalizeFileIdParam(searchParams.get('fileId'));
  const libraryId = searchParams.get('libraryId') || '';

  vLog(`[API] DELETE fileId=${fileId}, libraryId=${libraryId}`);

  if (!fileId || fileId === 'root') {
    return NextResponse.json({ error: 'Invalid file ID' }, { status: 400 });
  }

  // SICHERHEIT: Mongo-Shadow-Twin-IDs direkt ablehnen – diese gehören nicht zum Filesystem.
  // Ohne diese Prüfung kann getPathFromId bei ungültigen IDs auf library.path zurückfallen
  // und das gesamte Bibliotheksverzeichnis rekursiv löschen.
  if (fileId.startsWith('mongo-shadow-twin:')) {
    console.warn('[API] DELETE: Mongo-Shadow-Twin-ID abgelehnt – nicht über Filesystem löschbar', { fileId: fileId.slice(0, 60) });
    return NextResponse.json({ error: 'Mongo-Shadow-Twin-IDs können nicht über den Filesystem-Provider gelöscht werden' }, { status: 400 });
  }

  const userEmail = await getUserEmail();

  if (!userEmail) {
    return NextResponse.json({ error: 'Nicht authentifiziert', errorCode: 'NO_USER_EMAIL' }, { status: 401 });
  }

  const library = await getLibrary(libraryId, userEmail);
  if (library instanceof NextResponse) return library;
  if (!library) {
    return handleLibraryNotFound(libraryId, userEmail);
  }
  const verweigert = await mitgestaltenRechtAntwort(userEmail, libraryId, 'Dateien ändern');
  if (verweigert) return verweigert;

  try {
    const absolutePath = await getPathFromId(library, fileId);

    // SICHERHEIT: Löschen des Library-Root-Verzeichnisses IMMER verhindern.
    // Das ist die letzte Verteidigungslinie, falls getPathFromId trotz aller Prüfungen library.path zurückgibt.
    const normalizedAbsolute = pathLib.normalize(absolutePath).replace(/\\/g, '/');
    const normalizedLibRoot = pathLib.normalize(library.path).replace(/\\/g, '/');
    if (normalizedAbsolute === normalizedLibRoot || normalizedAbsolute === normalizedLibRoot + '/') {
      console.error('[API] DELETE: KRITISCH – Versuch, das Library-Root-Verzeichnis zu löschen!', { absolutePath, libraryPath: library.path, fileId: fileId.slice(0, 60) });
      return NextResponse.json({ error: 'Das Löschen des Library-Root-Verzeichnisses ist nicht erlaubt' }, { status: 403 });
    }

    const stats = await fs.stat(absolutePath);
    
    // Prüfe ob es sich um ein Buch handelt (PDF-Datei) und lösche Azure-Bilder
    if (!stats.isDirectory()) {
      // Prüfe MIME-Type (PDF-Dateien)
      const isPdf = absolutePath.toLowerCase().endsWith('.pdf')
      if (isPdf) {
        // Prüfe ob Azure Storage konfiguriert ist
        const { resolveMediaConfig } = await import('@/lib/media/create-media-store')
        const azureConfig = resolveMediaConfig()
        if (azureConfig) {
          const { AzureStorageService } = await import('@/lib/services/azure-storage-service')
          const azureStorage = new AzureStorageService()
          if (azureStorage.isConfigured()) {
            try {
              await azureStorage.deleteImagesForOwner(
                azureConfig.containerName,
                libraryId,
                'books',
                fileId
              )
              vLog(`[API] Azure-Bilder für Buch gelöscht: fileId=${fileId}`)
            } catch (azureError) {
              // Fehler beim Löschen der Azure-Bilder: Loggen, aber nicht abbrechen
              console.warn('[API] Fehler beim Löschen der Azure-Bilder', {
                fileId,
                libraryId,
                error: azureError instanceof Error ? azureError.message : String(azureError),
              })
            }
          }
        }
      }
    }
    
    if (stats.isDirectory()) {
      await fs.rm(absolutePath, { recursive: true });
    } else {
      await fs.unlink(absolutePath);
    }
    await meldeAusDerApp(libraryId, { aktion: 'geloescht', sourceId: fileId, typ: stats.isDirectory() ? 'ordner' : 'datei' });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('[API] Error:', error);
    const { error: meldung, status } = fehlerAntwort(error);
    return NextResponse.json({ error: meldung }, { status });
  }
}

export async function PATCH(request: NextRequest) {
  const searchParams = request.nextUrl.searchParams;
  const action = searchParams.get('action');
  const fileId = normalizeFileIdParam(searchParams.get('fileId'));
  const newParentId = searchParams.get('newParentId');
  const libraryId = searchParams.get('libraryId') || '';

  vLog(`[API] PATCH fileId=${fileId}, newParentId=${newParentId}, libraryId=${libraryId}`);

  // Validierung erfolgt abhängig von der Aktion
  if (!fileId || fileId === 'root') {
    return NextResponse.json({ error: 'Invalid file ID' }, { status: 400 });
  }

  const userEmail = await getUserEmail();

  if (!userEmail) {
    return NextResponse.json({ error: 'Nicht authentifiziert', errorCode: 'NO_USER_EMAIL' }, { status: 401 });
  }

  const library = await getLibrary(libraryId, userEmail);
  if (library instanceof NextResponse) return library;
  if (!library) {
    return handleLibraryNotFound(libraryId, userEmail);
  }
  const verweigert = await mitgestaltenRechtAntwort(userEmail, libraryId, 'Dateien ändern');
  if (verweigert) return verweigert;

  try {
    // Aktion: Umbenennen
    if (action === 'rename') {
      const body = await request.json().catch(() => ({}));
      const newName = (body as { name?: string }).name;
      if (!newName || typeof newName !== 'string') {
        return NextResponse.json({ error: 'Invalid new name' }, { status: 400 });
      }

      const sourcePath = await getPathFromId(library, fileId);
      const parentPath = pathLib.dirname(sourcePath);
      const targetPath = await lokalesZiel(library.path, parentPath, newName);

      // Prüfe auf bestehende Datei/Ordner mit gleichem Namen
      try {
        await fs.stat(targetPath);
        return NextResponse.json({ error: `Eine Datei mit dem Namen "${newName}" existiert bereits` }, { status: 409 });
      } catch {
        // ENOENT ist erwartbar (Ziel existiert nicht) → fortfahren
      }

      await fs.rename(sourcePath, targetPath);

      const stats = await fs.stat(targetPath);
      const item = await statsToStorageItem(library, targetPath, stats);
      await meldeAusDerApp(libraryId, { aktion: 'verschoben', sourceId: item.id, vorherigeSourceId: fileId });
      return NextResponse.json(item);
    }

    // Aktion: Verschieben (Fallback, wenn action != 'rename')
    if (!newParentId) {
      return NextResponse.json({ error: 'Invalid parent ID' }, { status: 400 });
    }

    const sourcePath = await getPathFromId(library, fileId);
    const targetParentPath = await getPathFromId(library, newParentId);
    const fileName = pathLib.basename(sourcePath);
    const targetPath = await lokalesZiel(library.path, targetParentPath, fileName);

    await fs.rename(sourcePath, targetPath);
    await meldeAusDerApp(libraryId, {
      aktion: 'verschoben', vorherigeSourceId: fileId,
      sourceId: kennungAusRelativemPfad(pathLib.relative(library.path, targetPath).replace(/\\/g, '/')),
    });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('[API] Error:', error);
    const { error: meldung, status } = fehlerAntwort(error);
    return NextResponse.json({ error: meldung }, { status });
  }
}

async function handleGetPath(library: LibraryType, fileId: string): Promise<Response> {
  try {
    vLog('[API] GET path fileId=', fileId);
    const absolutePath = await getPathFromId(library, fileId);
    
    // Konvertiere absoluten Pfad zu relativem Pfad
    const relativePath = pathLib.relative(library.path, absolutePath)
      .replace(/\\/g, '/') // Normalisiere zu Forward Slashes
      .replace(/^\/+|\/+$/g, ''); // Entferne führende/nachfolgende Slashes
    
    const displayPath = relativePath || '/';
    
    return new Response(displayPath);
  } catch (error) {
    console.error('[API] Error getting path:', error);
    const status = grenzStatus(error);
    if (status !== null) return new Response((error as Error).message, { status });
    return new Response('Failed to get path', { status: 500 });
  }
} 