/**
 * @fileoverview Library Service - MongoDB-based Library Management Service
 * 
 * @description
 * Service for managing libraries in MongoDB. Handles CRUD operations for libraries,
 * user library associations, and library configuration. Uses singleton pattern for
 * consistent service access across the application.
 * 
 * @module library
 * 
 * @exports
 * - LibraryService: Main library service class
 * - UserLibraries: Interface for user library associations
 * 
 * @usedIn
 * - src/app/api/libraries: Library API routes use service
 * - src/lib/storage/server-provider.ts: Server provider uses service
 * - src/components/settings/library-form.tsx: Settings form uses service
 * - src/contexts/storage-context.tsx: Storage context uses service
 * 
 * @dependencies
 * - @/lib/repositories/libraries-repo, libraries-suche-repo: Zugriff auf die Sammlung libraries
 * - @/types/library: Library type definitions
 */

import 'server-only'
import { Library, ClientLibrary, FavoriteEntry } from '@/types/library';
import { shouldShowOnHomepage } from '@/lib/public-publishing';
import { normalizeEmail } from '@/lib/auth/user-email';
import { brauchtMongoForm } from '@/lib/db/umsetzung';
import {
  findOwnerEmailByLibraryId,
  findUserEntriesByEmail,
  findUserEntryByEmail,
  insertUserEntry,
  setLibraryFavorites,
  updateUserEntry,
} from '@/lib/repositories/libraries-repo';
import {
  findAllPublicLibraries,
  findLibraryById,
  findLibraryByPublishingSlug,
  findPublicLibraryById,
  findPublicLibraryBySlug,
  findSlugOccupancy,
  isPublicSlugTaken,
} from '@/lib/repositories/libraries-suche-repo';
import { geteilterZugang } from '@/lib/repositories/library-geteilter-zugang';
import { WebInstanzFehler } from '@/lib/verbindung/fern-lesen';
import { SpeicherortFehler } from '@/lib/library-access/speicherort-fehler';
import { pruefeSpeicherort } from '@/lib/library/speicherort-pruefen';
import { FremdeLibraryFehler } from '@/lib/library-access/fremde-library-fehler';

export type { UserLibraries } from '@/lib/repositories/libraries-repo';

/**
 * Erkennt Maskierungs-Sentinels, die toClientLibraries()/maskApiKey()
 * an den Client liefern ('********', '••••…', 'abc….................xyz').
 * Exportiert fuer Char-Tests (D5-Fix, 2026-06-12).
 */
export function isMaskedSecret(value: unknown): boolean {
  if (typeof value !== 'string' || value === '') return false;
  return (
    value === '********' ||
    value.includes('••••') ||
    value.includes('....................')
  );
}

/**
 * D5-Fix: Beim Speichern duerfen maskierte Secrets den Bestand nicht
 * ueberschreiben. Clients senden die Maske unveraendert zurueck, wenn
 * der User das Feld nicht angefasst hat — hier wird sie durch den
 * gespeicherten Wert ersetzt (bzw. entfernt, wenn kein Bestand existiert).
 */
export function preserveMaskedSecrets(incoming: Library, existing: Library | undefined): Library {
  const result = { ...incoming, config: { ...(incoming.config ?? {}) } } as Library;
  const cfg = result.config as Record<string, unknown>;
  const prev = (existing?.config ?? {}) as Record<string, unknown>;

  const restore = (
    obj: Record<string, unknown>,
    prevObj: Record<string, unknown> | undefined,
    key: string
  ) => {
    if (!isMaskedSecret(obj[key])) return;
    const prevVal = prevObj?.[key];
    if (typeof prevVal === 'string' && prevVal !== '') {
      obj[key] = prevVal;
    } else {
      delete obj[key];
    }
  };

  // Speicher-Zugangsdaten (clientSecret, nextcloud.appPassword, Tokens) liegen
  // seit Teil A an der Speicher-Verbindung, nicht mehr in der Library-Config.
  // Verschachtelte Secret-Traeger (Kopie, damit das Original unberuehrt bleibt)
  const nestedSecretPaths: Array<[string, string]> = [
    ['secretaryService', 'apiKey'],
    ['ingestionStorage', 'connectionString'],
    ['publicPublishing', 'apiKey'],
  ];
  for (const [parent, key] of nestedSecretPaths) {
    const child = cfg[parent];
    if (child && typeof child === 'object') {
      cfg[parent] = { ...(child as Record<string, unknown>) };
      restore(
        cfg[parent] as Record<string, unknown>,
        prev[parent] as Record<string, unknown> | undefined,
        key
      );
    }
  }

  // Besucher-Passwort: Der Client kennt den Pruefwert nicht und schickt ihn nie mit.
  // Wer die Library aus Client-Daten speichert, darf ihn (und den Schutz) nicht verlieren.
  const pub = cfg.publicPublishing as Record<string, unknown> | undefined;
  const prevPub = prev.publicPublishing as Record<string, unknown> | undefined;
  if (pub && typeof pub === 'object') {
    delete pub.passwordSet;
    if (pub.passwordProtected === undefined && prevPub?.passwordProtected === true) pub.passwordProtected = true;
    if (pub.passwordProtected === true && !pub.passwordHash && prevPub?.passwordHash) pub.passwordHash = prevPub.passwordHash;
  }

  return result;
}

/**
 * Service zur Verwaltung der Bibliotheken in MongoDB
 */
export class LibraryService {
  private static instance: LibraryService;

  private constructor() {}

  public static getInstance(): LibraryService {
    if (!LibraryService.instance) {
      LibraryService.instance = new LibraryService();
    }
    return LibraryService.instance;
  }

  /**
   * Bibliotheken für einen Benutzer abrufen
   * @param email E-Mail-Adresse des Benutzers
   */
  async getUserLibraries(email: string): Promise<Library[]> {
    try {
      const normalizedEmail = normalizeEmail(email);
      if (!normalizedEmail) return [];

      // Alle Einträge mit der E-Mail-Adresse; das Repo sucht für alte
      // Datensätze auch case-insensitiv.
      const userEntries = await findUserEntriesByEmail(normalizedEmail);
      
      if (!userEntries || userEntries.length === 0) {
        console.log(`Keine Einträge für Benutzer ${normalizedEmail} gefunden.`);
        return [];
      }
      
      // Neu: Einträge nach lastUpdated (DESC) sortieren, damit jüngste Werte bevorzugt werden
      const sortedEntries = [...userEntries].sort((a, b) => {
        const ta = a.lastUpdated ? new Date(a.lastUpdated).getTime() : 0;
        const tb = b.lastUpdated ? new Date(b.lastUpdated).getTime() : 0;
        return tb - ta;
      });

      // Alle Bibliotheken aus allen gefundenen (sortierten) Einträgen sammeln
      const allLibraries: Library[] = [];
      sortedEntries.forEach(entry => {
        if (entry.libraries && Array.isArray(entry.libraries)) {
          allLibraries.push(...entry.libraries);
        }
      });
      
      // Deduplizierung basierend auf ID (nur die erste gefundene Instanz jeder ID behalten)
      const uniqueLibraries: Library[] = [];
      const seenIds = new Set<string>();
      
      for (const lib of allLibraries) {
        if (!seenIds.has(lib.id)) {
          seenIds.add(lib.id);
          uniqueLibraries.push(lib);
        } else {
          console.log(`Duplikat gefunden und übersprungen: Bibliothek mit ID ${lib.id} (${lib.label})`);
        }
      }
      
      return uniqueLibraries;
    } catch (error) {
      console.error('Fehler beim Abrufen der Bibliotheken:', error);
      throw error;
    }
  }

  /**
   * Bibliothek für einen Benutzer abrufen.
   * Prüft zuerst eigene Libraries, dann Co-Creator-/Reader-Berechtigung.
   * Dadurch funktioniert der Zugriff für eingeladene Mitglieder automatisch
   * in allen API-Routen, die diese Methode verwenden (~30+ Routen).
   *
   * WICHTIG: Keine Abhängigkeit zu library-members-repo oder library-access-repo,
   * da diese Module LibraryService importieren – das würde eine zirkuläre
   * Abhängigkeit erzeugen. Stattdessen werden die Collections direkt abgefragt.
   *
   * @param email E-Mail-Adresse des Benutzers
   * @param libraryId ID der Bibliothek
   */
  async getLibrary(email: string, libraryId: string): Promise<Library | null> {
    try {
      // 1) Eigene Libraries prüfen (schneller Pfad, kein zusätzlicher DB-Call)
      const libraries = await this.getUserLibraries(email);
      const own = libraries.find(lib => lib.id === libraryId && lib.isEnabled);
      if (own) return own;

      // 2) Fallback: Library owner-unabhängig laden und Berechtigung prüfen.
      // Ermöglicht eingeladenen Mitgliedern den Zugriff auf Libraries anderer Benutzer.
      const shared = await this.getLibraryById(libraryId);
      if (!shared || !shared.isEnabled) return null;

      const normalizedEmail = normalizeEmail(email);
      const hasAccess = await this.hasSharedAccess(libraryId, normalizedEmail);
      if (!hasAccess) return null;

      return shared;
    } catch (error) {
      console.error('Fehler beim Abrufen der Bibliothek:', error);
      throw error;
    }
  }

  /**
   * Prüft ob ein Benutzer geteilten Zugriff auf eine Library hat.
   * Prüft Co-Creator-Mitgliedschaften (library_members) und
   * genehmigte Zugriffsanfragen (library_access_requests).
   *
   * Fähigkeit statt Datenbank-Abfrage (Plan library-lebenszyklus §11.3): Kann
   * es zu der Library keinen geteilten Zugang geben (heute: SQL-Datenhaltung
   * ohne Mitglieder), ist die Antwort ausdrücklich „kein Zugriff“.
   *
   * Über `library-geteilter-zugang.ts` statt library-members-repo/library-access-repo,
   * um zirkuläre Abhängigkeiten zu vermeiden (beide importieren LibraryService).
   */
  private async hasSharedAccess(libraryId: string, normalizedEmail: string): Promise<boolean> {
    const zugang = await geteilterZugang(libraryId);
    if (!zugang.moeglich(libraryId)) return false;
    return zugang.hatZugang(libraryId, normalizedEmail);
  }

  /**
   * Prüft ob ein Benutzer der Owner einer Library ist.
   * Im Gegensatz zu getLibrary() berücksichtigt diese Methode KEINE
   * Co-Creator-/Reader-Berechtigungen. Wird für Routen verwendet,
   * die nur dem Owner zugänglich sein sollen (z.B. Mitglieder-Verwaltung,
   * Token-Management, Einstellungen).
   *
   * @param email E-Mail-Adresse des Benutzers
   * @param libraryId ID der Bibliothek
   */
  async isOwner(email: string, libraryId: string): Promise<boolean> {
    const libraries = await this.getUserLibraries(email);
    return libraries.some(lib => lib.id === libraryId);
  }

  /**
   * Bibliotheken für einen Benutzer aktualisieren oder erstellen
   * @param email E-Mail-Adresse des Benutzers
   * @param libraries Liste der Bibliotheken
   * @param userName Benutzername (optional)
   */
  async updateUserLibraries(email: string, libraries: Library[], userName?: string): Promise<boolean> {
    try {
      const normalizedEmail = normalizeEmail(email);
      if (!normalizedEmail) return false;

      // Prüfen, ob bereits ein Eintrag existiert
      // Wichtig: wir suchen auch case-insensitiv, um existierende Daten nicht "zu verlieren".
      const existingEntry = await findUserEntryByEmail(normalizedEmail);
      
      if (existingEntry) {
        // Update auf dem tatsächlich gefundenen Key, um keine Duplikate zu erzeugen.
        return await updateUserEntry(existingEntry.email, {
          libraries,
          name: userName || existingEntry.name || 'Unbekannter Benutzer',
          lastUpdated: new Date()
        });
      } else {
        return await insertUserEntry({
          email: normalizedEmail,
          name: userName || 'Unbekannter Benutzer',
          libraries,
          lastUpdated: new Date()
        });
      }
    } catch (error) {
      console.error('Fehler beim Aktualisieren der Bibliotheken:', error);
      return false;
    }
  }

  /**
   * Einzelne Bibliothek aktualisieren oder neu anlegen.
   * Wirft `FremdeLibraryFehler`, wenn die Kennung schon einem anderen Konto gehört,
   * und `SpeicherortFehler`, wenn das Konto den Speicherort nicht setzen darf.
   * @param email E-Mail-Adresse des Benutzers
   * @param updatedLibrary Aktualisierte Bibliothek
   */
  async updateLibrary(email: string, updatedLibrary: Library): Promise<boolean> {
    try {
      console.log('[LibraryService] === UPDATE LIBRARY START ===');
      // D5-Fix: Secret-Werte gehoeren nicht ins Log (vorher stand hier
      // clientSecretValue im Klartext).
      console.log('[LibraryService] Aktualisiere Library:', updatedLibrary.id);

      const libraries = await this.getUserLibraries(email);
      const index = libraries.findIndex(lib => lib.id === updatedLibrary.id);

      // D5-Fix: Maskierte Secrets durch Bestandswerte ersetzen
      const existing = index === -1 ? undefined : libraries[index];
      const sanitizedLibrary = preserveMaskedSecrets(updatedLibrary, existing);

      if (index === -1) {
        // Ein Eintrag im Konto macht zum Owner: nur eine wirklich neue Kennung hinzufügen.
        // Direkt über das Repo, damit ein Datenbankfehler nicht als „gehört niemandem“ gilt.
        const besitzer = await findOwnerEmailByLibraryId(updatedLibrary.id);
        if (besitzer && normalizeEmail(besitzer) !== normalizeEmail(email)) {
          throw new FremdeLibraryFehler(updatedLibrary.id);
        }
      }
      await pruefeSpeicherort(email, sanitizedLibrary, existing);
      // Gast-Library (ADR 0017): Der Gastgeber erfährt, wenn Fremde etwas sehen können. Erst beim Aufruf laden (Zyklus).
      if (brauchtMongoForm()) await (await import('@/lib/gast-library/meldungen')).merkeWennOeffentlich(email, sanitizedLibrary, existing);
      if (index === -1) {
        libraries.push(sanitizedLibrary);
      } else {
        // Sonst aktualisieren
        libraries[index] = sanitizedLibrary;
      }
      
      console.log('[LibraryService] Rufe updateUserLibraries auf...');
      const result = await this.updateUserLibraries(email, libraries);
      console.log('[LibraryService] Update-Ergebnis:', result);
      
      // Nach dem Speichern: Verifiziere dass die Daten korrekt gespeichert wurden
      const verifyLibraries = await this.getUserLibraries(email);
      const verifyLibrary = verifyLibraries.find(lib => lib.id === updatedLibrary.id);
      console.log('[LibraryService] Verifizierung nach Speichern:', {
        found: !!verifyLibrary,
        hasPublicPublishing: !!verifyLibrary?.config?.publicPublishing,
        isPublic: verifyLibrary?.config?.publicPublishing?.isPublic,
        slugName: verifyLibrary?.config?.publicPublishing?.slugName
      });
      
      console.log('[LibraryService] === UPDATE LIBRARY END ===');
      
      return result;
    } catch (error) {
      if (error instanceof FremdeLibraryFehler || error instanceof SpeicherortFehler) throw error;
      console.error('Fehler beim Aktualisieren der Bibliothek:', error);
      return false;
    }
  }

  /**
   * Bibliothek löschen
   * @param email E-Mail-Adresse des Benutzers
   * @param libraryId ID der Bibliothek
   */
  async deleteLibrary(email: string, libraryId: string): Promise<boolean> {
    try {
      const libraries = await this.getUserLibraries(email);
      const filteredLibraries = libraries.filter(lib => lib.id !== libraryId);
      
      if (filteredLibraries.length === libraries.length) {
        // Keine Änderung, Bibliothek existiert nicht
        return false;
      }
      
      // Zuerst der Stand der Freigaben: Er nennt Personen und darf die Library nicht ueberleben.
      const { loescheZugriffsstand } = await import('@/lib/repositories/library-zugriffsstand-repo');
      await loescheZugriffsstand(libraryId);
      const geloescht = await this.updateUserLibraries(email, filteredLibraries);
      const { beendeGastBeimLoeschen } = await import('@/lib/gast-library/loeschen');
      if (geloescht) for (const lib of libraries) if (lib.id === libraryId) await beendeGastBeimLoeschen(lib);
      return geloescht;
    } catch (error) {
      console.error('Fehler beim Löschen der Bibliothek:', error);
      return false;
    }
  }

  // ---------------------------------------------------------------------------
  // Favoriten (Ordner-Lesezeichen pro Library)
  // ---------------------------------------------------------------------------

  /**
   * Favoriten einer Library laden.
   * @returns Array von FavoriteEntry (leer, falls keine vorhanden)
   */
  async getLibraryFavorites(email: string, libraryId: string): Promise<FavoriteEntry[]> {
    const libs = await this.getUserLibraries(email);
    const lib = libs.find(l => l.id === libraryId);
    return lib?.favorites ?? [];
  }

  /**
   * Favoriten einer Library gezielt aktualisieren (atomares MongoDB-Update).
   * Verwendet den positional Operator, um nur das favorites-Feld der betroffenen
   * Library zu setzen — ohne das gesamte Dokument neu zu schreiben.
   */
  async updateLibraryFavorites(
    email: string,
    libraryId: string,
    favorites: FavoriteEntry[],
  ): Promise<boolean> {
    try {
      const normalizedEmail = normalizeEmail(email);
      if (!normalizedEmail) return false;

      // Gezieltes Update auf das passende Array-Element
      return await setLibraryFavorites(normalizedEmail, libraryId, favorites);
    } catch (error) {
      console.error('[LibraryService] Fehler beim Aktualisieren der Favoriten:', error);
      return false;
    }
  }

  /**
   * Aktuelle Bibliotheken in MongoDB speichern (Initial)
   */
  async saveCurrentLibraries(libraries: Library[]): Promise<boolean> {
    // Speichern für den Default-Benutzer
    return this.updateUserLibraries('default@example.com', libraries);
  }

  /**
   * Maskiert einen API-Key und zeigt die ersten 6 und die letzten 4 Zeichen
   * @param apiKey Der zu maskierende API-Key
   * @returns Maskierter API-Key (z.B. "sk-proj....................abcd")
   */
  private maskApiKey(apiKey: string): string {
    if (!apiKey || apiKey.length <= 10) {
      // Wenn der Key zu kurz ist, zeige nur die letzten 4 Zeichen
      if (apiKey && apiKey.length > 4) {
        const lastFour = apiKey.slice(-4);
        return `••••${lastFour}`;
      }
      return '••••';
    }
    
    const firstSix = apiKey.slice(0, 6);
    const lastFour = apiKey.slice(-4);
    
    return `${firstSix}....................${lastFour}`;
  }

  /**
   * Sichere Client-Bibliotheken aus vollständigen Bibliotheken erstellen
   */
  toClientLibraries(libraries: Library[]): ClientLibrary[] {
    // Debug-Logs entfernt (zu viele Logs bei jedem Library-Load)
    
    return libraries.map(lib => {
      
      // Basis-Konfiguration für alle Bibliothekstypen (nur sichere Felder)
      const baseConfig = {
        transcription: lib.transcription,
        // D5-Fix: apiKey maskiert an den Client — beim Speichern stellt
        // preserveMaskedSecrets() den Bestandswert wieder her.
        secretaryService: lib.config?.secretaryService
          ? {
              ...lib.config.secretaryService,
              apiKey: lib.config.secretaryService.apiKey
                ? this.maskApiKey(lib.config.secretaryService.apiKey)
                : undefined,
            }
          : undefined,
        // D5-Fix: Azure-ConnectionString ist ein Voll-Secret → nur Maske.
        ingestionStorage: lib.config?.ingestionStorage
          ? {
              ...lib.config.ingestionStorage,
              connectionString: lib.config.ingestionStorage.connectionString
                ? '********'
                : undefined,
            }
          : undefined,
        // Shadow-Twin-Modus ist kein Secret und muss für UI/Flows sichtbar sein
        shadowTwin: lib.config?.shadowTwin,
        // Chat-/Galerie-Settings sind sicher und werden an den Client geliefert
        // (inkl. chat.gallery.graph — generische Graph-Modus-Config, kein Secret).
        chat: lib.config?.chat,
        // Transformation: DIVA-Liefersystem-Auswertung (Feature-Flag, kein Secret)
        analyzeDivaTextureInfo: lib.config?.analyzeDivaTextureInfo === true,
        scanExcludeGlobs: Array.isArray(lib.config?.scanExcludeGlobs) ? lib.config.scanExcludeGlobs : [],
        extractionKnownNames: Array.isArray(lib.config?.extractionKnownNames) ? lib.config.extractionKnownNames : [],
        transcriptionLanguages: Array.isArray(lib.config?.transcriptionLanguages) ? lib.config.transcriptionLanguages : [],
        // P6: Voreinstellung des Ingest-Anhangs; fehlt = AN (dokumentierter Standard), kein Secret.
        ingestSourceAppendix: lib.config?.ingestSourceAppendix !== false,
        // E16/F1: Mindest-Freigabe der Dateien; fehlt = Vorgabe (Regel in src/lib/freigabe/freigabe.ts), kein Secret.
        // Durchgereicht wie gespeichert: Ein unbekannter Wert bleibt sichtbar und faellt beim Lesen auf.
        mindestFreigabe: lib.config?.mindestFreigabe,
        // Welle Q2: Vorgaben fuer Ablage und Anzeige des Originals; fehlt = keep/copy
        // (Regel in src/lib/originale/originale.ts). Wie gespeichert durchgereicht.
        originalStorage: lib.config?.originalStorage,
        originalDisplay: lib.config?.originalDisplay,
        // Agentensicht-Konventionen (Welle 1/3): reine Scan-/Anzeige-Regeln, kein Secret.
        agentView: lib.config?.agentView,
        // Plan 2 · W-C: Kuratierung der „Inhalte erfassen"-Wizards (kein Secret).
        captureWizards: lib.config?.captureWizards,
        // Stufe 4: Schwellwert fuer Auto-Uebernahme der Stoffgruppen-
        // Klassifikation. Wird im Klassifikations-Dialog gelesen, kein Secret.
        autoApplyConfidenceThreshold: lib.config?.autoApplyConfidenceThreshold,
        // DIVA-Archive-Defaults (Filter/Gruppierung/Zusatzspalten in der
        // Archiv-Dateiliste). Reine UI-Voreinstellungen, kein Secret.
        divaArchiveDefaults: lib.config?.divaArchiveDefaults,
        // Doc-Translations Refactor: Sprach-Konfiguration ist clientseitig sichtbar
        // (reine Sprach-Praeferenzen, kein Secret) und wird im LanguageSwitcher und
        // in der Galerie-Tabelle (Spalte „Sprachen") konsumiert.
        translations: lib.config?.translations,
        // Public-Publishing-Daten (ohne API-Key) sind sicher für den Client
        publicPublishing: lib.config?.publicPublishing ? {
          slugName: lib.config.publicPublishing.slugName,
          publicName: lib.config.publicPublishing.publicName,
          description: lib.config.publicPublishing.description,
          icon: lib.config.publicPublishing.icon,
          isPublic: lib.config.publicPublishing.isPublic,
          // Fehlend => true (Backwards-Compatibility)
          showOnHomepage: shouldShowOnHomepage(lib.config.publicPublishing.showOnHomepage),
          requiresAuth: lib.config.publicPublishing.requiresAuth,
          // Besucher-Passwort: nur ob, nie der Pruefwert
          passwordProtected: lib.config.publicPublishing.passwordProtected === true,
          passwordSet: Boolean(lib.config.publicPublishing.passwordHash),
          backgroundImageUrl: lib.config.publicPublishing.backgroundImageUrl,
          // Website-Logo (Phase C2, kein Secret)
          logoUrl: lib.config.publicPublishing.logoUrl,
          // Gallery-Texte übertragen
          gallery: lib.config.publicPublishing.gallery,
          // G5: Mitreden-Band (oeffentlicher Inhalt, kein Secret)
          mitreden: lib.config.publicPublishing.mitreden,
          // API-Key maskiert an den Client senden (letzte 4 Zeichen sichtbar)
          apiKey: lib.config.publicPublishing.apiKey 
            ? this.maskApiKey(lib.config.publicPublishing.apiKey)
            : undefined,
          siteEnabled: lib.config.publicPublishing.siteEnabled === true,
          // Welle S2: Design-Profil (Farben/Schriften, kein Secret)
          siteTheme: lib.config.publicPublishing.siteTheme,
          // Fokus aus Sternen (ADR 0012): fehlend => false
          starCountsPublic: lib.config.publicPublishing.starCountsPublic === true,
          // Teppich der Dokumente (T2): fehlend => false
          carpetEnabled: lib.config.publicPublishing.carpetEnabled === true,
          // BR8: Website ueber den Link (fehlend => false)
          siteLinkVisible: lib.config.publicPublishing.siteLinkVisible === true,
        } : undefined
      } as Record<string, unknown>;
      
      // Speicher-Zugangsdaten (OAuth-App, Nextcloud, Tokens) liegen seit Teil A
      // an der Speicher-Verbindung des Besitzers; der Client sieht nur die
      // Verbindungs-Id (storageConnectionId) — keine Maskierung mehr noetig.
      const config: Record<string, unknown> = { ...baseConfig };

      const result = {
        id: lib.id,
        label: lib.label,
        type: lib.type,
        path: lib.path || '',
        isEnabled: lib.isEnabled,
        ...(lib.storageConnectionId ? { storageConnectionId: lib.storageConnectionId } : {}),
        config
      };
      
      return result;
    });
  }

  /**
   * Wie `toClientLibraries`, ersetzt aber bei `library.type === 'local'` den
   * `path` durch den user-spezifischen `localPathOverride` aus der
   * Mitgliedschaft. Wird fuer Co-Creator verwendet, damit die UI nicht den
   * (auf dem Co-Creator-Rechner falschen) Owner-Pfad anzeigt.
   *
   * Siehe docs/per-user-storage-path-analyse.md (Variante A).
   *
   * Verwendung: ausschliesslich fuer GETEILTE Libraries (Co-Creator/Reader),
   * nicht fuer eigene. Eigene Libraries verwenden weiter `toClientLibraries`,
   * weil dort `lib.path` bereits der korrekte (Owner-)Pfad ist.
   */
  async toClientLibrariesWithMemberOverrides(
    libraries: Library[],
    userEmail: string,
  ): Promise<ClientLibrary[]> {
    // Memberships gebuendelt laden, damit wir nicht pro Library einen DB-Call
    // brauchen. Lazy-Import vermeidet zirkulaere Abhaengigkeit (das Repo
    // importiert seinerseits LibraryService).
    const { listMembershipsByEmail } = await import(
      '@/lib/repositories/library-members-repo'
    );
    const memberships = await listMembershipsByEmail(userEmail);

    const overrideByLibraryId = new Map<string, string>();
    for (const m of memberships) {
      const override = m.localPathOverride?.trim();
      if (override) overrideByLibraryId.set(m.libraryId, override);
    }

    const base = this.toClientLibraries(libraries);
    return base.map((clientLib, idx) => {
      const original = libraries[idx];
      // Override greift nur bei lokalen Libraries; remote Backends (OneDrive,
      // Nextcloud, GDrive) sind user-unabhaengig und brauchen keinen Override.
      if (original.type !== 'local') return clientLib;
      const override = overrideByLibraryId.get(clientLib.id);
      if (!override) return clientLib;
      return { ...clientLib, path: override };
    });
  }

  /**
   * Alle öffentlichen Bibliotheken abrufen
   * Verwendet MongoDB-Aggregation für optimierte Performance
   */
  async getAllPublicLibraries(): Promise<Library[]> {
    try {
      // Aggregation über alle Konten (Repo): nur öffentliche Libraries mit Slug
      const publicLibraries = await findAllPublicLibraries();
      
      console.log('[getAllPublicLibraries] Gefundene öffentliche Libraries:', publicLibraries.length);
      
      return publicLibraries;
    } catch (error) {
      console.error('[getAllPublicLibraries] Fehler beim Abrufen der öffentlichen Bibliotheken:', error);
      throw error;
    }
  }

  /**
   * Öffentliche Bibliothek nach ID abrufen
   * Verwendet MongoDB-Aggregation für optimierte Performance
   * @param libraryId ID der Bibliothek
   */
  async getPublicLibraryById(libraryId: string): Promise<Library | null> {
    try {
      console.log('[LibraryService] getPublicLibraryById aufgerufen mit ID:', libraryId);
      console.log('[LibraryService] Führe MongoDB-Aggregation aus...');
      const result = await findPublicLibraryById(libraryId);
      console.log('[LibraryService] Aggregation-Ergebnis:', result ? 1 : 0, 'Library(s) gefunden');
      
      return result;
    } catch (error) {
      console.error('[LibraryService] Fehler beim Abrufen der öffentlichen Bibliothek nach ID:', error);
      throw error;
    }
  }

  /**
   * Öffentliche Bibliothek nach Slug-Name abrufen
   * Verwendet MongoDB-Aggregation für optimierte Performance
   * @param slugName Eindeutiger Slug-Name der Bibliothek
   */
  async getPublicLibraryBySlug(slugName: string): Promise<Library | null> {
    try {
      return await findPublicLibraryBySlug(slugName);
    } catch (error) {
      console.error('Fehler beim Abrufen der öffentlichen Bibliothek nach Slug:', error);
      throw error;
    }
  }

  /**
   * Wunschliste 8 (G1): Wer traegt diesen Slug instanzweit — als gesetzten
   * Adress-Slug, als frueheren Adress-Slug oder als Veroeffentlichungs-Slug?
   * Ueber ALLE Konten, damit ein gesetzter Slug auf der Instanz eindeutig ist.
   */
  async findeAdressSlugBelegung(slug: string): Promise<Array<{ id: string; label: string }>> {
    return findSlugOccupancy(slug);
  }

  /**
   * Library nach publicPublishing.slugName abrufen (ohne isPublic-Filter).
   * Für authentifizierte Explore-Ansicht: Owner/Co-Creator können Slug testen, bevor die Library öffentlich ist.
   */
  async getLibraryByPublishingSlug(slugName: string): Promise<Library | null> {
    try {
      return await findLibraryByPublishingSlug(slugName);
    } catch (error) {
      console.error('[LibraryService] Fehler bei getLibraryByPublishingSlug:', error);
      throw error;
    }
  }

  /**
   * Library nach ID abrufen (owner-unabhängig).
   * Durchsucht alle User-Einträge nach einer Library mit der gegebenen ID.
   * Wird benötigt, um geteilte Libraries zu laden, die einem anderen User gehören.
   * 
   * @param libraryId ID der Bibliothek
   */
  async getLibraryById(libraryId: string): Promise<Library | null> {
    try {
      return await findLibraryById(libraryId);
    } catch (error) {
      // Verbundene Library (Welle H2): „nicht erreichbar“, „widerrufen“, „kein
      // Zugriff“ sind Antworten fuer die Person, kein „nicht gefunden“.
      if (error instanceof WebInstanzFehler) throw error;
      console.error('[LibraryService] Fehler beim Abrufen der Bibliothek nach ID:', error);
      return null;
    }
  }

  /**
   * E-Mail des Nutzers, in dessen MongoDB-Dokument die Library-ID vorkommt (Owner).
   * `updateLibrary(email, …)` schreibt nur in dieses Dokument; Co-Creator brauchen diese Adresse,
   * um Metadaten (z. B. publicPublishing nach Site-Publish) zu persistieren.
   */
  async findOwnerEmailForLibraryId(libraryId: string): Promise<string | null> {
    const id = String(libraryId || '').trim()
    if (!id) return null
    try {
      return await findOwnerEmailByLibraryId(id)
    } catch (error) {
      console.error('[LibraryService] findOwnerEmailForLibraryId:', error)
      return null
    }
  }

  /**
   * Alle Libraries laden, auf die der User ueber approved Access Requests
   * oder Co-Creator-Mitgliedschaften Zugriff hat.
   * Filtert eigene Libraries heraus (doppelte Anzeige vermeiden).
   * Gibt die Rolle (`accessRole`) pro Library zurueck.
   * 
   * @param email E-Mail-Adresse des Benutzers
   */
  async getSharedLibrariesForUser(
    email: string
  ): Promise<Array<Library & { accessRole: 'co-creator' | 'reader' }>> {
    try {
      const { getApprovedAccessRequestsByEmail } = await import(
        '@/lib/repositories/library-access-repo'
      );
      const { listMembershipsByEmail } = await import(
        '@/lib/repositories/library-members-repo'
      );
      
      // Eigene Library-IDs ermitteln, um Duplikate auszuschließen
      const ownLibraries = await this.getUserLibraries(email);
      const ownLibraryIds = new Set(ownLibraries.map(lib => lib.id));
      
      const result: Array<Library & { accessRole: 'co-creator' | 'reader' }> = [];
      const seenIds = new Set<string>();
      
      // 1) Co-Creator-Mitgliedschaften laden (hoechste Prioritaet)
      const memberships = await listMembershipsByEmail(email, 'co-creator');
      for (const membership of memberships) {
        if (ownLibraryIds.has(membership.libraryId)) continue;
        if (seenIds.has(membership.libraryId)) continue;
        
        const library = await this.getLibraryById(membership.libraryId);
        if (library && library.isEnabled) {
          result.push({ ...library, accessRole: 'co-creator' });
          seenIds.add(membership.libraryId);
        }
      }
      
      // 2) Approved Access Requests (Reader-Zugriff)
      const approvedRequests = await getApprovedAccessRequestsByEmail(email);
      for (const request of approvedRequests) {
        if (ownLibraryIds.has(request.libraryId)) continue;
        if (seenIds.has(request.libraryId)) continue;
        
        const library = await this.getLibraryById(request.libraryId);
        if (library && library.isEnabled) {
          result.push({ ...library, accessRole: 'reader' });
          seenIds.add(request.libraryId);
        }
      }
      
      return result;
    } catch (error) {
      console.error('[LibraryService] Fehler beim Abrufen geteilter Bibliotheken:', error);
      return [];
    }
  }

  /**
   * Prüft ob ein Slug-Name bereits verwendet wird
   * Verwendet MongoDB-Aggregation für optimierte Performance
   * @param slugName Der zu prüfende Slug-Name
   * @param excludeLibraryId Optional: Library-ID die ausgeschlossen werden soll (für Updates)
   */
  async isSlugNameTaken(slugName: string, excludeLibraryId?: string): Promise<boolean> {
    try {
      return await isPublicSlugTaken(slugName, excludeLibraryId);
    } catch (error) {
      console.error('Fehler beim Prüfen der Slug-Eindeutigkeit:', error);
      throw error;
    }
  }
} 