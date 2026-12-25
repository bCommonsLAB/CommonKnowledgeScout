/**
 * @fileoverview Libraries API Route - Library Management Endpoints
 * 
 * @description
 * API route handler for library management operations. Provides CRUD operations for libraries
 * including getting user libraries, creating new libraries, and updating existing libraries.
 * Handles authentication and user email extraction for library ownership.
 * 
 * @module library
 * 
 * @exports
 * - GET: Get all libraries for the current user
 * - POST: Create or update a library
 * 
 * @usedIn
 * - Next.js framework: Route handler for /api/libraries
 * - src/components/settings/library-form.tsx: Settings form calls this API
 * - src/contexts/storage-context.tsx: Storage context loads libraries from this API
 * 
 * @dependencies
 * - @/lib/auth/server: Authentication utilities
 * - @/lib/services/library-service: Library service for CRUD operations
 * - @/types/library: Library type definitions
 */

import { NextRequest, NextResponse } from 'next/server';
import { LibraryService } from '@/lib/services/library-service';
import { auth, currentUser } from '@/lib/auth/server';
import { getAuthCapabilities } from '@/lib/auth/capabilities';
import { Library } from '@/types/library';
import { darfEinrichten } from '@/lib/repositories/library-prozessbegleitung';
import { libraryDateiNachSpeichern } from '@/lib/library/library-datei-nachziehen'
import { geoeffneteVerbundeneLibraries } from '@/lib/verbindung/verbundene-library-oeffnen'

/**
 * Desktop-App (Welle H2): geoeffnete Libraries der verbundenen Web-Instanz,
 * gekennzeichnet ueber `faehigkeiten`. Ist die gespeicherte Verbindung
 * beschaedigt, bleibt die Liste bei den eigenen Libraries; der Fehler steht
 * im Protokoll und unter Einstellungen → Verbindung (Stoerung, Trennen).
 */
async function verbundeneFuerListe() {
  if (!getAuthCapabilities().webInstanzVerbinden) return [];
  try {
    return await geoeffneteVerbundeneLibraries();
  } catch (error) {
    console.error('[API] Verbundene Bibliotheken nicht lesbar:', error instanceof Error ? error.message : error);
    return [];
  }
}

/**
 * Hilfsfunktion zum Abrufen der Benutzer-E-Mail-Adresse
 * Verwendet den Test-E-Mail-Parameter, falls vorhanden, sonst die authentifizierte E-Mail
 */
async function getUserEmail(request: NextRequest): Promise<{ email: string | null; isAuthenticated: boolean }> {
  // Prüfen, ob ein Test-E-Mail-Parameter verwendet wird
  const searchParams = request.nextUrl.searchParams;
  const testEmail = searchParams.get('email');
  
  if (testEmail) {
    return { email: testEmail, isAuthenticated: true };
  }
  
  // Benutzer-Authentifizierung prüfen
  const { userId } = await auth();
  if (!userId) {
    return { email: null, isAuthenticated: false };
  }
  
  // Benutzer-E-Mail abrufen
  const user = await currentUser();
  if (!user?.emailAddresses?.length) {
    return { email: null, isAuthenticated: true };
  }
  
  return { 
    email: user.emailAddresses[0].emailAddress, 
    isAuthenticated: true 
  };
}

/**
 * GET /api/libraries
 * Ruft alle Bibliotheken für den aktuellen Benutzer ab
 */
export async function GET(request: NextRequest) {
  const { email, isAuthenticated } = await getUserEmail(request);
  
  // Authentifizierungsprüfung überspringen, wenn Test-E-Mail verwendet wird
  if (!email && !isAuthenticated) {
    return NextResponse.json({ 
      error: 'Nicht authentifiziert' 
    }, { status: 401 });
  }
  
  if (!email) {
    return NextResponse.json({ 
      error: 'Keine E-Mail-Adresse gefunden. Bitte melden Sie sich an.' 
    }, { status: 401 });
  }
  
  try {
    const libraryService = LibraryService.getInstance();
    
    // Eigene Libraries laden (accessRole: 'owner')
    const libraries = await libraryService.getUserLibraries(email);
    const clientLibraries = libraryService.toClientLibraries(libraries).map(lib => ({
      ...lib,
      accessRole: 'owner' as const,
    }));
    
    // Ohne mehrere Nutzer (Desktop, Welle O3) gibt es keine geteilten Libraries;
    // Mitglieder und Zugriffsanfragen liegen dort in keiner Datenbank.
    if (!getAuthCapabilities().multipleUsers) {
      return NextResponse.json([...clientLibraries, ...(await verbundeneFuerListe())]);
    }

    // Geteilte Libraries laden (Co-Creator + Reader ueber Access Requests)
    const sharedLibraries = await libraryService.getSharedLibrariesForUser(email);
    // Bei geteilten Libraries `path` durch user-spezifischen
    // `localPathOverride` ersetzen, damit die UI bei `local`-Libraries den
    // korrekten Pfad des Co-Creators zeigt (siehe Variante A in
    // docs/per-user-storage-path-analyse.md).
    const sharedWithOverrides = await libraryService.toClientLibrariesWithMemberOverrides(
      sharedLibraries,
      email,
    );
    const sharedClientLibraries = await Promise.all(sharedWithOverrides.map(async (lib, idx) => {
      const accessRole = sharedLibraries[idx].accessRole;
      // BR6: Zusatz Prozessbegleitung vom Server, ueber dieselbe Pruefung wie Routen und Bruecke.
      const prozessbegleitung = accessRole === 'co-creator' && (await darfEinrichten(lib.id, email));
      return {
        ...lib,
        isShared: true,
        accessRole,
        ...(prozessbegleitung ? { prozessbegleitung: true } : {}),
        slug: lib.config?.publicPublishing?.slugName || undefined,
      };
    }));
    
    return NextResponse.json([...clientLibraries, ...sharedClientLibraries]);
  } catch (error) {
    console.error('[API] Fehler beim Abrufen der Bibliotheken:', error);
    
    // Benutzerfreundliche Fehlermeldungen
    let userMessage = 'Ein unerwarteter Fehler ist aufgetreten';
    
    if (error instanceof Error) {
      // Spezielle Behandlung für Datenbankfehler
      if (error.message.includes('authentication failed') || error.message.includes('bad auth')) {
        userMessage = 'Die Verbindung zur Datenbank konnte nicht hergestellt werden. Bitte wenden Sie sich an den Administrator.';
      } else if (error.message.includes('MONGODB_URI') || error.message.includes('MONGODB_DATABASE_NAME')) {
        userMessage = 'Die Datenbankkonfiguration ist unvollständig. Bitte prüfen Sie die Umgebungsvariablen.';
      } else if (error.message.includes('Datenbankverbindung fehlgeschlagen')) {
        userMessage = 'Die Datenbank ist momentan nicht erreichbar. Bitte versuchen Sie es später erneut.';
      } else {
        // Für andere Fehler verwende eine generische Nachricht
        userMessage = `Es ist ein Fehler aufgetreten: ${error.message}`;
      }
    }
    
    return NextResponse.json({ 
      error: userMessage,
      // Füge technische Details nur in der Entwicklungsumgebung hinzu
      ...(process.env.NODE_ENV === 'development' && { 
        details: error instanceof Error ? error.message : 'Unbekannter Fehler' 
      })
    }, { status: 500 });
  }
}

/**
 * POST /api/libraries
 * Erstellt oder aktualisiert eine Bibliothek
 */
export async function POST(request: NextRequest) {
  const { email, isAuthenticated } = await getUserEmail(request);
  
  if (!email) {
    return NextResponse.json({ 
      error: !isAuthenticated ? 'Nicht authentifiziert' : 'Keine E-Mail-Adresse gefunden. Bitte melden Sie sich an.' 
    }, { status: 401 });
  }
  
  try {
    const libraryData = await request.json() as Library;
    
    // Prüfe ob Library bereits existiert (anhand ID)
    const libraryService = LibraryService.getInstance();

    // BR6 (Befund 20.12.2026): Gespeichert wird im Dokument der aufrufenden
    // Person. Gehoert die Library-ID einer anderen Person, entstuende so eine
    // Kopie im eigenen Konto — und die Person galt danach als Owner
    // (`isOwner` prueft das eigene Dokument). Darum: fremde ID → 403.
    // Co-Creators und Prozessbegleitung aendern Einstellungen ueber
    // PATCH /api/libraries/[id], das in das Dokument des Owners schreibt.
    const istEigene = (await libraryService.getUserLibraries(email)).some((lib) => lib.id === libraryData.id);
    if (!istEigene && (await libraryService.getLibraryById(libraryData.id))) {
      return NextResponse.json(
        { error: 'Diese Library gehört einer anderen Person — Name, Speicher und Verbindung ändert nur der Owner.', code: 'stufe_owner' },
        { status: 403 },
      );
    }
    const existingLibrary = await libraryService.getLibrary(email, libraryData.id);
    
    // Neue Libraries bekommen die vollstaendige Shadow-Twin-Config:
    // Mongo ist primaerer Store, Dateisystem nur Backup-Spiegel + Lese-Fallback.
    if (!existingLibrary && !libraryData.config?.shadowTwin?.mode) {
      libraryData.config = {
        ...libraryData.config,
        shadowTwin: {
          ...libraryData.config?.shadowTwin,
          mode: 'v2',
          primaryStore: 'mongo',
          persistToFilesystem: libraryData.config?.shadowTwin?.persistToFilesystem ?? true,
          allowFilesystemFallback: libraryData.config?.shadowTwin?.allowFilesystemFallback ?? true,
        },
      };
    }
    
    // Speicher-Verbindung (Teil A) gehoert nicht zur Config: ein Formular, das
    // sie nicht mitschickt (Grundlagen, Verarbeitung), darf die Bindung nicht
    // loesen. Geaendert wird sie nur ueber PATCH /api/libraries/[id].
    if (existingLibrary?.storageConnectionId && libraryData.storageConnectionId === undefined) {
      libraryData.storageConnectionId = existingLibrary.storageConnectionId;
    }
    // Dasselbe fuer die Transkript-Ablage: Die Client-Sicht traegt sie nicht auf
    // oberster Ebene, das Speichern hat sie sonst entfernt (Befund 26.12.2026).
    if (existingLibrary?.transcription && libraryData.transcription === undefined) {
      libraryData.transcription = existingLibrary.transcription;
    }

    // Bei Updates: Existierende Config-Felder bewahren, die nicht im Request enthalten sind.
    // Verhindert, dass z.B. nextcloud-Credentials gelöscht werden, wenn das allgemeine
    // Library-Formular gespeichert wird (das keine Storage-Felder verwaltet).
    if (existingLibrary && existingLibrary.config && libraryData.config) {
      const mergedConfig = { ...existingLibrary.config };
      // Speicher-Zugangsdaten liegen seit Teil A an der Speicher-Verbindung;
      // die fruehere Sonderbehandlung von `nextcloud` entfaellt.
      for (const [key, value] of Object.entries(libraryData.config)) {
        (mergedConfig as Record<string, unknown>)[key] = value;
      }
      libraryData.config = mergedConfig;
    }
    
    const success = await libraryService.updateLibrary(email, libraryData);
    
    if (success) {
      // ADR 0015: Einstellungen ohne Geheimnisse als Datei in den Library-Ordner.
      const libraryDatei = await libraryDateiNachSpeichern(email, libraryData.id);
      return NextResponse.json({ 
        success: true,
        message: 'Bibliothek erfolgreich gespeichert',
        libraryDatei,
      });
    } else {
      return NextResponse.json({ 
        error: 'Fehler beim Aktualisieren der Bibliothek' 
      }, { status: 500 });
    }
  } catch (error) {
    console.error('[API] Fehler beim Speichern der Bibliothek:', error);
    
    // Benutzerfreundliche Fehlermeldungen
    let userMessage = 'Ein unerwarteter Fehler ist aufgetreten';
    
    if (error instanceof Error) {
      // Spezielle Behandlung für Datenbankfehler
      if (error.message.includes('authentication failed') || error.message.includes('bad auth')) {
        userMessage = 'Die Verbindung zur Datenbank konnte nicht hergestellt werden. Bitte wenden Sie sich an den Administrator.';
      } else if (error.message.includes('MONGODB_URI') || error.message.includes('MONGODB_DATABASE_NAME')) {
        userMessage = 'Die Datenbankkonfiguration ist unvollständig. Bitte prüfen Sie die Umgebungsvariablen.';
      } else if (error.message.includes('Datenbankverbindung fehlgeschlagen')) {
        userMessage = 'Die Datenbank ist momentan nicht erreichbar. Bitte versuchen Sie es später erneut.';
      } else {
        // Für andere Fehler verwende eine generische Nachricht
        userMessage = `Es ist ein Fehler aufgetreten: ${error.message}`;
      }
    }
    
    return NextResponse.json({ 
      error: userMessage,
      // Füge technische Details nur in der Entwicklungsumgebung hinzu
      ...(process.env.NODE_ENV === 'development' && { 
        details: error instanceof Error ? error.message : 'Unbekannter Fehler' 
      })
    }, { status: 500 });
  }
}

/**
 * DELETE /api/libraries
 * Löscht eine Bibliothek
 */
export async function DELETE(request: NextRequest) {
  const searchParams = request.nextUrl.searchParams;
  const libraryId = searchParams.get('libraryId');
  
  if (!libraryId) {
    return NextResponse.json({ 
      error: 'Library-ID fehlt' 
    }, { status: 400 });
  }
  
  const { email, isAuthenticated } = await getUserEmail(request);
  
  if (!email) {
    return NextResponse.json({ 
      error: !isAuthenticated ? 'Nicht authentifiziert' : 'Keine E-Mail-Adresse gefunden. Bitte melden Sie sich an.' 
    }, { status: 401 });
  }
  
  try {
    const libraryService = LibraryService.getInstance();
    const success = await libraryService.deleteLibrary(email, libraryId);
    
    if (success) {
      return NextResponse.json({ 
        success: true,
        message: 'Bibliothek erfolgreich gelöscht'
      });
    } else {
      return NextResponse.json({ 
        error: 'Bibliothek nicht gefunden oder konnte nicht gelöscht werden' 
      }, { status: 404 });
    }
  } catch (error) {
    console.error('[API] Fehler beim Löschen der Bibliothek:', error);
    
    // Benutzerfreundliche Fehlermeldungen
    let userMessage = 'Ein unerwarteter Fehler ist aufgetreten';
    
    if (error instanceof Error) {
      // Spezielle Behandlung für Datenbankfehler
      if (error.message.includes('authentication failed') || error.message.includes('bad auth')) {
        userMessage = 'Die Verbindung zur Datenbank konnte nicht hergestellt werden. Bitte wenden Sie sich an den Administrator.';
      } else if (error.message.includes('MONGODB_URI') || error.message.includes('MONGODB_DATABASE_NAME')) {
        userMessage = 'Die Datenbankkonfiguration ist unvollständig. Bitte prüfen Sie die Umgebungsvariablen.';
      } else if (error.message.includes('Datenbankverbindung fehlgeschlagen')) {
        userMessage = 'Die Datenbank ist momentan nicht erreichbar. Bitte versuchen Sie es später erneut.';
      } else {
        // Für andere Fehler verwende eine generische Nachricht
        userMessage = `Es ist ein Fehler aufgetreten: ${error.message}`;
      }
    }
    
    return NextResponse.json({ 
      error: userMessage,
      // Füge technische Details nur in der Entwicklungsumgebung hinzu
      ...(process.env.NODE_ENV === 'development' && { 
        details: error instanceof Error ? error.message : 'Unbekannter Fehler' 
      })
    }, { status: 500 });
  }
} 