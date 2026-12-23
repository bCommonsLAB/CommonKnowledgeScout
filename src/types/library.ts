/**
 * @fileoverview Library Type Definitions
 * 
 * @description
 * Contains all TypeScript types and interfaces related to library configuration and management.
 * Defines library structure, storage configuration, chat configuration, and public publishing
 * settings. Used throughout the application for type-safe library operations.
 * 
 * @module library
 * 
 * @exports
 * - StorageProviderType: Supported storage provider types
 * - LibraryChatConfig: Chat/RAG configuration per library
 * - StorageConfig: Storage provider configuration
 * - Library: Complete library type with all configurations
 * - PublicLibraryConfig: Public publishing configuration
 * 
 * @usedIn
 * - src/lib/services/library-service.ts: Library service uses these types
 * - src/atoms/library-atom.ts: Library state atoms use these types
 * - src/lib/storage/storage-factory.ts: Storage factory uses library types
 * - src/components/library: Library components use these types
 * - src/app/api/libraries: Library API routes use these types
 * 
 * @dependencies
 * - @ks/contracts: Steckbrief (ClientLibrary, LibraryProfile) und dessen Bausteine
 * - Keine React-Abhaengigkeit: Diese Datei muss serverseitig ladbar bleiben
 */

// Der Steckbrief einer Library liegt seit Welle M4d in @ks/contracts — kurz
// (LibraryProfile) und voll (ClientLibrary). Hier bleibt, was nur der Server
// kennt: StorageConfig mit den echten Zugangsdaten und der Library-Typ darum.
import type {
  StorageProviderType,
  TranslationsConfig,
  CaptureWizardsConfig,
  LibraryChatConfig,
  SiteTheme,
  LocalizedTexts,
  LocalizedField,
} from '@ks/contracts';

// Re-Export als G2-Fassade, damit die bestehenden Importeure von
// '@/types/library' unveraendert bleiben.
export type {
  StorageProviderType,
  TranslationsConfig,
  CaptureWizardRef,
  CaptureWizardsConfig,
  GalleryGraphConfig,
  LibraryChatConfig,
  ClientLibrary,
  LibraryProfile,
} from '@ks/contracts';

/**
 * Ein einzelner Favoriten-Eintrag (Ordner-Lesezeichen innerhalb einer Library).
 * Wird direkt im Library-Dokument in MongoDB gespeichert.
 */
export interface FavoriteEntry {
  /** Storage-ID des favorisierten Ordners */
  id: string;
  /** Anzeigename des Ordners */
  name: string;
  /** Pfad-Labels fuer die Breadcrumb-Anzeige (z.B. ["root", "Projekte", "2026"]) */
  path?: string[];
  /** ISO-Zeitstempel des Hinzufuegens */
  addedAt: string;
}

/**
 * Configuration options for storage providers.
 * Contains provider-specific settings and authentication details.
 */
export interface StorageConfig {
  /**
   * Speicher-Zugangsdaten (OAuth-App, Nextcloud-Zugang, OneDrive-Tokens)
   * liegen seit Teil A des Plans speicher-verbindungen-und-library-anlage
   * NICHT mehr hier, sondern verschluesselt an der Speicher-Verbindung der
   * Person (`Library.storageConnectionId`, `src/types/storage-connection.ts`).
   * Alt-Felder (`clientId`, `clientSecret`, `tenantId`, `nextcloud`, Tokens)
   * entfernt `scripts/migrate-storage-connections.ts`.
   */

  /** Secretary Service Konfiguration */
  secretaryService?: {
    // === Verbindungskonfiguration ===
    /**
     * Benutzerdefinierte Verbindung aktiv: Wenn true, werden apiUrl/apiKey/useDirectConnection
     * aus dieser Config verwendet. Wenn false, gelten die ENV-Defaults – die gespeicherten
     * Werte bleiben erhalten, damit der Anwender zwischen Standard und Benutzerdefiniert
     * wechseln kann, ohne Eingaben zu verlieren.
     */
    useCustomConfig?: boolean;

    /** API-URL des Secretary Service */
    apiUrl: string;
    
    /** API-Key für die Authentifizierung */
    apiKey: string;

    // === Phase 1: Transkription ===
    /** Standard-Extraktionsmethode für PDF → Text (Default: mistral_ocr) */
    pdfExtractionMethod?: 'mistral_ocr' | 'native' | 'ocr' | 'both' | 'preview' | 'preview_and_native' | 'llm' | 'llm_and_ocr';

    // === Phase 2: Transformation ===
    /** Standard-Template für strukturierte Ausgabe (ohne .md) */
    template?: string;
    /** Standard-LLM-Modell für Template-Transformation */
    llmModel?: string;
    /** Standard-Zielsprache für Transformation */
    targetLanguage?: 'de' | 'en';
    /** Automatisch Cover-Bild bei Transformation generieren */
    generateCoverImage?: boolean;
    /** Standard-Prompt für Cover-Bild-Generierung. Variablen: {{title}}, {{summary}} */
    coverImagePrompt?: string;

    // === Verbindungsmodus ===
    /**
     * Desktop-Modus: Ergebnisse werden aktiv abgeholt (SSE/Sync) statt per Webhook zugestellt.
     * Nur relevant, wenn useCustomConfig=true und apiUrl gesetzt ist.
     * Bei fehlender apiUrl gilt die automatische Erkennung (Electron).
     */
    useDirectConnection?: boolean;
  };

  /**
   * Azure Blob Storage für Ingestion (Medien nach Azure, Phase 3).
   * UI: Einstellungen → Story → „Binary Storage“.
   * useCustomConfig + connectionString + containerName → MongoDB-Werte.
   * Sonst Fallback auf AZURE_STORAGE_* aus der Prozess-Umgebung.
   */
  ingestionStorage?: {
    useCustomConfig?: boolean;
    connectionString?: string;
    containerName?: string;
  };

  /** Chat-/RAG-Konfiguration pro Library (öffentlich sichere Inhalte) */
  chat?: LibraryChatConfig;

  /**
   * Transformation: DIVA-Liefersystem-Daten auswerten.
   * Wenn true, erscheint im Archiv-File-Preview ein zusaetzlicher Tab
   * "DIVA-Info", sobald eine Sidecar-Datei (optionvalues.json) im
   * Grosseltern-Ordner des Texturverzeichnisses liegt UND ein Match fuer
   * die Textur existiert. Default: false.
   */
  analyzeDivaTextureInfo?: boolean;

  /**
   * Ausschluss-Muster fuer Storage-Scans (Welle 0b). Library-relative Globs:
   * ohne `/` = jeder Pfad-Abschnitt (`temp`, `*.tmp`), mit `/` = Pfad ab
   * Wurzel (`alt/archiv/**`). Uebersprungenes wird im Report gezaehlt.
   */
  scanExcludeGlobs?: string[];

  /**
   * E1 (Pilot-Wunschliste): Bekannte Namen/Organisationen der Library —
   * die Extraktion gleicht authors/participants/tags dagegen ab
   * (Hoerfehler wie „Eichner“ statt Aichner). KEIN Secret.
   */
  extractionKnownNames?: string[];

  /**
   * Moegliche Sprachen der Audio-Aufnahmen dieser Library (ISO 639-1, z. B.
   * `['de', 'it']`). Geht als `languages` an die Transkription; ohne Angabe
   * entscheidet das Modell je Stueck selbst und uebersetzt gemischte Rede
   * (Prueffall 09.10.2026). Pro Datei im Transkriptions-Dialog
   * uebersteuerbar (`audioLanguages`). KEIN Secret.
   */
  transcriptionLanguages?: string[];

  /**
   * P6 (Plan „Von Menschen gepruefte Veranstaltung"): Voreinstellung der
   * Option „Anhaenge als Text in die Suche" im Dialog „Aufbereiten &
   * Publizieren". true/fehlt = der Ingest haengt die Transkripte der
   * verbundenen Quellen an den eingebetteten Text (Standard seit Owner-
   * Entscheidung 05.10.2026); false = nur der Body der Transformation.
   * Pro Lauf uebersteuerbar (`parameters.appendixInSearch`). KEIN Secret.
   */
  ingestSourceAppendix?: boolean;

  /**
   * Mindest-Freigabe der Dateien dieser Library (Entscheid E16, Welle F1):
   * `oeffentlich` (Vorgabe, auch wenn das Feld fehlt) oder `intern`. Je Datei
   * geht es nur strenger; der Server prueft das beim Start eines Auftrags.
   * Regeln: `src/lib/freigabe/freigabe.ts`. Steht in `library.json`. KEIN Secret.
   */
  mindestFreigabe?: 'oeffentlich' | 'intern';

  /**
   * Welle Q2 (Konzept v6 §2, O-Q1): Vorgabe, ob das Original nach der
   * Verarbeitung lokal bleibt (`keep`) oder nur verarbeitet wird
   * (`process_only`). Fehlt das Feld, gilt `keep` (dokumentierte Vorgabe).
   * Je Datei abweichend ueber `original_storage` im Frontmatter. Regeln:
   * `src/lib/originale/originale.ts`. Steht in `library.json`. KEIN Secret.
   */
  originalStorage?: 'keep' | 'process_only';

  /**
   * Welle Q2: Vorgabe, was die Seite vom Original zeigt — `link` (Link zum
   * Original), `copy` (unsere Kopie im Web-Speicher) oder `none`. Fehlt das
   * Feld, gilt `copy`. Eine Kopie entsteht nur bei Freigabe `oeffentlich`.
   * Je Datei abweichend ueber `original_display`. KEIN Secret.
   */
  originalDisplay?: 'link' | 'copy' | 'none';

  /**
   * Agentensicht (Welle 1): Archiv-Konventionen sind ARCHIV-Wissen, nicht
   * Plattform-Wissen — deshalb pro Library konfigurierbar statt hartkodiert
   * (Projektauftrag F2). Fehlt das Feld, gelten die dokumentierten Defaults:
   * Vorhaben erkennt die Sicht dann ausschliesslich an der Selbstdeklaration
   * (`_INDEX.md` mit `bearbeitungsstand`), `_INDEX.md`-Pflicht ist inaktiv und
   * `bericht_veraltet` ist aktiv. KEIN Secret.
   */
  agentView?: {
    /** Agentensicht sichtbar/nutzbar (Menuepunkt + Seite). Default: false. */
    enabled?: boolean;
    /** Regex fuer Vorhabensordner (z. B. `^\\d{2}\\.\\d{2} `). Leer = nur Selbstdeklaration. */
    vorhabenFolderPattern?: string;
    /** Bis zu dieser Ordnertiefe ist `_INDEX.md` Pflicht; fehlt = Regel inaktiv. */
    indexRequiredMaxDepth?: number;
    /** `bericht_veraltet` pruefen (Default: true). */
    berichtFreshness?: boolean;
    /**
     * A7b: Ab wie vielen vollen Wochen Rueckstand meldet der Scan
     * `postfach_veraltet`? Grundlage ist `postfach_bis` im `BERICHT.md`
     * (Korrespondenz-Methode, Format `JJJJ-KWnn`). Fehlt das Feld, ist die
     * Regel INAKTIV — Libraries ohne Postfach-Auswertung sollen davon nichts
     * merken. Kein Secret.
     */
    postfachMaxRueckstandWochen?: number;
    /**
     * Wunschliste 5, C1: Ab wie vielen Tagen meldet der Scan `repo_veraltet`?
     * Grundlage ist `repo_stand_am` im `BERICHT.md` (Tag der letzten Pruefung
     * der Aussagen gegen das in `repo:` genannte Repo, Format `JJJJ-MM-TT`).
     * Fehlt das Feld, ist die Regel INAKTIV. Kein Secret.
     */
    repoMaxRueckstandTage?: number;
    /**
     * Wunschliste 6, A1: Ab wie vielen Bytes meldet der Scan `bericht_zu_lang`?
     * Je `rolle` des Berichts; `null`/fehlt = Regel fuer diese Rolle aus (ein
     * Plattformbericht ist legitim laenger). Kein Secret.
     */
    berichtMaxBytes?: { anwendung?: number | null; plattform?: number | null };
    /** Wunschliste 6, A2: Hoechstzahl Zeilen unter „## Status" (`status_zu_lang`); fehlt = Regel aus. */
    statusMaxZeilen?: number;
    /** Wunschliste 6, A3: ab wie vielen Tagen gilt ein offener Punkt mit Datum als ueberholt (`bericht_ueberholt`); fehlt = Regel aus. */
    ueberholtNachTagen?: number;
    /**
     * Lokaler Wurzelpfad des Archivs (F3): rendert im Auftrags-Generator
     * absolute Pfade fuer die Cowork-Session. Leer = archiv-relative Pfade.
     * KS kennt nur Provider-Pfade — dieser Wert ist reine Anzeige-Hilfe.
     */
    localRootPath?: string;
    /**
     * A6: kuratiertes Themen-Vokabular der Werkbank — hier organisiert und
     * normalisiert der Mensch seine Themen; der Themen-Editor bietet sie im
     * Dropdown an. Je Vorhaben wohnen die zugewiesenen Themen im `_INDEX.md`.
     */
    themen?: string[];
  };

  /**
   * Plan 2 · W-C (Δ2): Per-Library-Kuratierung der „Inhalte erfassen"-Wizards.
   * Fehlt das Feld, gilt das Bestandsverhalten; gesetzt → kuratierte Auswahl/
   * Reihenfolge (siehe `curateCreationTypes`). KEIN Secret.
   */
  captureWizards?: CaptureWizardsConfig;

  /**
   * Schwellwert fuer die Auto-Uebernahme der Stoffgruppen-Klassifikation
   * (Stufe 4). Wenn die Klassifikations-Konfidenz `confidence_class` einer
   * Gruppe diesen Wert erreicht, darf die UI "Alle Gruppen ueber dem Schwell-
   * wert uebernehmen" propagieren. Default: 0.9. Bereich [0, 1].
   */
  autoApplyConfidenceThreshold?: number;

  /**
   * Default-Voreinstellungen fuer das DIVA-Toolbar-Popover in der
   * Archiv-Dateiliste. Werden beim Library-Switch in die Atoms uebernommen;
   * Aenderungen im Popover sind danach per-Session, ueberschreiben aber nicht
   * automatisch die Defaults. Speichern als Standard erfolgt nur ueber das
   * Settings-Formular.
   */
  divaArchiveDefaults?: {
    /** 3-Wege-Filter: alle / nur mit DIVA-Info / nur ohne. */
    filterMode?: 'all' | 'with' | 'without';
    /** Gruppierungs-Attribut (z.B. `stoffgruppe`, `material`) oder `null` fuer keine. */
    groupByAttribute?: string | null;
    /** Zusatzspalten in der Dateiliste (z.B. `_thumbnail`, `Material`). */
    extraColumns?: string[];
  };

  /**
   * Doc-Translations-Konfiguration (Sprachen, in die publizierte Dokumente uebersetzt werden).
   * Vom globalen LanguageSwitcher konsumiert; Backend-Jobs erzeugen Uebersetzungen pro Locale.
   */
  translations?: TranslationsConfig;

  /** Shadow-Twin-Modus pro Library */
  shadowTwin?: {
    /** Modus: 'legacy' (alte Heuristik) oder 'v2' (neue Namenskonventionen) */
    mode?: 'legacy' | 'v2';
    /**
     * @deprecated Wird seit Welle 2 (Legacy-Ausbau) NICHT mehr gelesen —
     * Mongo ist immer primaerer Store. Das Feld bleibt nur fuer
     * DB-/Rollback-Kompatibilitaet im Typ und wird weiterhin mit 'mongo'
     * geschrieben.
     */
    primaryStore?: 'filesystem' | 'mongo';
    /**
     * @deprecated Schaltet seit ADR 0015 nichts mehr: Twins liegen IMMER auch
     * als Datei im Library-Ordner (`getShadowTwinConfig` liefert `true`).
     * Ein gespeichertes `false` markiert nur noch Bestand, dessen Twins noch
     * nicht ins Verzeichnis geschrieben sind (`twinBestandExportOffen`).
     */
    persistToFilesystem?: boolean;
    /** Nach Migration Shadow-Twins aus dem Filesystem entfernen */
    cleanupFilesystemOnMigrate?: boolean;
    /** Legacy-Fallback lesen, falls Mongo-Eintrag fehlt */
    allowFilesystemFallback?: boolean;
  };

  /** Creation-Flow-Konfiguration pro Library */
  creation?: {
    /** Liste der verfügbaren Creation-Typen in dieser Library */
    types?: Array<{
      /** Eindeutige ID des Creation-Typs (z.B. 'event', 'testimonial', 'job') */
      id: string;
      /** Anzeigename für die UI */
      label: string;
      /** Beschreibung für die UI */
      description: string;
      /** Template-ID (Name ohne .md) */
      templateId: string;
      /** Icon-Name (z.B. 'calendar', 'quote', 'briefcase') */
      icon?: string;
    }>;
  };

  /**
   * Wunschliste 8, Plan Abschnitt 6 (G1): Adress-Slug der Library fuer
   * Verweise `[[@<slug>/<pfad>]]` ueber Library-Grenzen. Gesetzt nur ueber
   * `adresse_setzen` (instanzweit eindeutig geprueft); `frueher` sind alte
   * Slugs, unter denen bestehende Adressen weiter treffen. Fehlt das Feld,
   * gilt der veroeffentlichte Slug, sonst ein aus dem Namen abgeleiteter
   * (`lib/library-adresse/slug.ts`). Das Formular kennt das Feld nicht; der
   * Server fuehrt `config` beim Speichern mit dem Bestand zusammen, es bleibt
   * also erhalten. KEIN Secret.
   */
  adresse?: {
    slug?: string;
    frueher?: string[];
  };

  /** Öffentliche Veröffentlichungseinstellungen */
  publicPublishing?: {
    /** Eindeutiger Slug für URL (z.B. "sfscon-talks") */
    slugName: string;
    /** Öffentlicher Name für die Anzeige (z.B. "SFSCon Talks") */
    publicName: string;
    /** Beschreibung für öffentliche Teaser */
    description: string;
    /** Fassungen von publicName und description je Oberflächensprache (ADR 0014) */
    localized?: LocalizedTexts<LocalizedField<'publicPublishing'>>;
    /** Icon-Name aus Lucide oder URL für öffentliche Ansicht */
    icon?: string;
    /** OpenAI API-Key für anonyme Anfragen (serverseitig, nie an Client gesendet) */
    apiKey?: string;
    /** Flag für öffentliche Verfügbarkeit */
    isPublic: boolean;
    /**
     * Flag: Auf der Homepage listen.
     * Wenn `false`, bleibt die Library über ihren Slug erreichbar, wird aber nicht in der Homepage-Liste angezeigt.
     *
     * WICHTIG (Backwards-Compatibility):
     * Wenn das Feld fehlt, behandeln wir es als `true`, damit bestehende Libraries weiterhin gelistet werden.
     */
    showOnHomepage?: boolean;
    /** Zugriff nur nach Freigabe/Einladung erforderlich */
    requiresAuth?: boolean;
    /**
     * Besucher-Passwort: Fremde sehen die oeffentliche Library erst nach Eingabe
     * des Passworts. Schliesst `showOnHomepage` und `requiresAuth` aus.
     * An ohne `passwordHash` heisst gesperrt (z. B. aus `library.json` aufgebaut).
     */
    passwordProtected?: boolean;
    /** scrypt-Pruefwert des Besucher-Passworts. GEHEIMNIS: nie an Client, Export oder Bruecke. */
    passwordHash?: string;
    /** URL für Hintergrundbild auf der Homepage */
    backgroundImageUrl?: string;
    /**
     * Logo-URL der Website-Landingpage (Phase C2). Wird in der TopNav im
     * Site-Kontext (Explore-Slug/Domain-Root) links angezeigt. Muss anonym
     * ladbar sein (oeffentliche Blob-URL, keine auth-gegatete Route).
     */
    logoUrl?: string;
    /** Gallery-spezifische Texte für die öffentliche Ansicht */
    gallery?: {
      /** Große Überschrift für die Gallery-Ansicht */
      headline?: string;
      /** Untertitel unter der Überschrift */
      subtitle?: string;
      /** Beschreibungstext unter der Überschrift */
      description?: string;
      /** Beschreibungstext für das Filter-Panel */
      filterDescription?: string;
      /** Name des Galerie-Menüpunkts in der öffentlichen TopNav (leer = „Inhalte") */
      menuLabel?: string;
      /** Text des „mehr Inhalte"-Links auf der Website-Landingpage (leer = Standard) */
      moreLinkLabel?: string;
      /**
       * Bezeichnung EINES Eintrags dieser Library in der Website-Story-Sektion
       * (Owner 09.11.2026), z. B. „Vortrag" / „Talk" — für Plakette, Knopf,
       * Spaltentitel, Verweis und Blatt-Titel statt des technischen „Quelle".
       * Einsprachig je Library (kein i18n); leer = heutige Texte.
       */
      itemLabel?: string;
      /** Mehrzahl zu `itemLabel`, z. B. „Vorträge" / „Talks"; leer = heutige Texte. */
      itemLabelPlural?: string;
      /** Fassungen je Oberflächensprache (ADR 0014); fehlt eine, gilt der Text oben. */
      localized?: LocalizedTexts<LocalizedField<'gallery'>>;
    };
    /** Story-Modus-spezifische Texte für die öffentliche Ansicht */
    story?: {
      /** Überschrift im Story-Tab */
      headline?: string;
      /** Untertitel unter der Überschrift */
      subtitle?: string;
      /** Absatz unter der Headline */
      intro?: string;
      /** Titel „Themenübersicht" */
      topicsTitle?: string;
      /** Erklärungstext zur Themenübersicht */
      topicsIntro?: string;
      /** Fassungen je Oberflächensprache (ADR 0014) */
      localized?: LocalizedTexts<LocalizedField<'story'>>;
    };
    /**
     * Mitreden-Band im geführten Galerie-Profil (Plan galerie-buergeransicht, G5):
     * Überschrift, Zeile, Knopftext, Ziel (`/…` oder `https://…`). Ohne
     * headline oder href zeigt die Galerie kein Band.
     */
    mitreden?: {
      headline?: string;
      text?: string;
      buttonLabel?: string;
      href?: string;
      /** Fassungen je Oberflächensprache (ADR 0014); `href` bleibt einsprachig */
      localized?: LocalizedTexts<LocalizedField<'mitreden'>>;
    };
    /**
     * Website-Landingpage am Slug: Wenn `true`, zeigt `/explore/<slug>` die aus
     * Live-Dokumenten (`detailViewType: website`, Menue nach `menu_order`)
     * gerenderte Landingpage statt der Galerie. Ersetzt das fruehere
     * `web/`-Snapshot-Publishing (kein Azure-Snapshot mehr).
     */
    siteEnabled?: boolean;
    /**
     * Welle S2: Design-Profil der Website-Landingpage — Farben je Flaeche,
     * Akzent, Schriften (`SiteTheme` in `@ks/contracts`). Fehlt es, rendert
     * die Seite mit der Vorlage „Oldies for Future" (Steckbrief 10). Geprueft
     * in `packages/module-website/src/site-theme.ts`, gesetzt ueber Formular und Bruecke.
     */
    siteTheme?: SiteTheme;
    /**
     * Fokus aus Sternen (ADR 0012): Ist der Schalter `true`, liefern die
     * Lese-Routen die ZAHL der Sterne (`favoriteCount`) auch anonym — nie die
     * Namen der Bewertenden; `sort=stars` und `starred=<k>` werden damit
     * oeffentlich. Vorgabe `false`: ohne den Schalter aendert sich fuer keine
     * Library etwas. Bewerten bleibt Mitgliedern vorbehalten.
     */
    starCountsPublic?: boolean;
    /**
     * Teppich der Dokumente hinter der Fragen-Sektion der Website (Plan
     * `teppich-der-dokumente`, T2). Mit `true` zeichnet die Sektion jedes
     * Dokument als Punkt an seinem festen Platz (Felder `teppich_*`, Auftrag
     * `doc-teppich`). Vorgabe `false`: ohne den Schalter aendert sich nichts.
     */
    carpetEnabled?: boolean;
    /**
     * Website eines Wir-Raums ueber den Link (Welle BR8, Owner-Entscheid
     * 21.12.2026): Mit `true` sieht, wer die Adresse `/explore/<slug>` kennt,
     * die Seiten der Website (`detailViewType: website`) auch ohne Konto —
     * nicht gelistet, `noindex`. Galerie, Dokumente, Detailansichten und
     * Fragen an den Bestand bleiben den Teilnehmenden vorbehalten. Wirkt nur
     * bei nicht oeffentlicher Library mit `siteEnabled`. Vorgabe `false`.
     * Schaltet nur der Owner (Gastgeben: bestimmt, wer zuschaut).
     */
    siteLinkVisible?: boolean;
  };
}

/**
 * Server-side library configuration.
 * Complete library settings including sensitive data.
 */
export interface Library {
  /** Unique identifier for the library */
  id: string;
  
  /** Display name shown in the UI */
  label: string;
  
  /** Base path for local filesystem providers */
  path: string;
  
  /** Optionaler Lucide-Icon-Name (z. B. 'Globe'), aufgeloest von der aufrufenden UI */
  icon?: string;
  
  /** Type of storage provider used */
  type: StorageProviderType;
  
  /** Provider-specific configuration */
  config?: StorageConfig;

  /**
   * Speicher-Verbindung der Person, auf der die Library liegt (Plan
   * speicher-verbindungen-und-library-anlage, Teil A). A1 legt nur das Feld
   * an, damit das Loeschen einer Verbindung abhaengige Libraries erkennt;
   * gesetzt wird es ab A2 (Library zeigt auf Verbindung plus `path`).
   * Fehlt bei `type = local`.
   */
  storageConnectionId?: string;
  
  /** Whether the library is currently active */
  isEnabled: boolean;
  
  /** Transcription storage strategy:
   * - 'shadowTwin': stored alongside original file
   * - 'db': stored in database
   */
  transcription: 'shadowTwin' | 'db';

  /** Favorisierte Ordner (Lesezeichen) – in MongoDB persistiert */
  favorites?: FavoriteEntry[];
}

/**
 * UI representation of a file or folder.
 * Used in list views and file browsers.
 */
export interface FileListItem {
  /** Unique identifier */
  id: string;
  
  /** Display name */
  name: string;
  
  /** Item type */
  type: 'file' | 'folder';
  
  /** File size in bytes (undefined for folders) */
  size?: number;
  
  /** Last modification timestamp */
  modified: Date;
  
  /** Full path within the library */
  path: string;
  
  /** MIME type for files (undefined for folders) */
  mimeType?: string;

  /** Indicates if this file has a markdown transcription twin */
  hasTranscript?: boolean;
}

/**
 * File preview information.
 * Contains data needed for rendering file previews.
 */
export interface FilePreview {
  /** Unique identifier */
  id: string;
  
  /** File name */
  name: string;
  
  /** File content as string or binary blob */
  content: string | Blob;
  
  /** MIME type for rendering */
  mimeType: string;
  
  /** File size in bytes */
  size: number;
  
  /** Last modification timestamp */
  modified: Date;
  
  /** Additional metadata for preview rendering */
  metadata?: Record<string, unknown>;
} 