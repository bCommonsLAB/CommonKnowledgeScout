/**
 * @fileoverview Chat-/Galerie-Konfiguration einer Library
 *
 * @description
 * `LibraryChatConfig` beschreibt, wie Chat und Galerie einer Library sich
 * verhalten — UI-Parameter, Feature-Flags, Modell-Overrides und die
 * Galerie-Facetten. Sie ist Teil beider Steckbriefe: der kurze liefert sie
 * oeffentlich mit, der volle traegt sie unter `config.chat`.
 *
 * @module contracts/library-chat
 */

import type {
  TargetLanguage,
  Character,
  SocialContext,
  AccessPerspective,
} from './chat-vocabulary'
import type { DetailViewType } from './detail-view-type'
import type { AntwortregelnEintrag } from './antwort-arten'
import type { LocalizedField, LocalizedTexts } from './localized-texts'

/**
 * Generische Graph-Modus-Konfiguration pro Library
 * (Zielbild §8: `config.chat.gallery.graph`).
 *
 * Macht den Beziehungs-/Metadaten-Graphen GENERISCH: Knoten-Encodings
 * (Größe/Farbe/Deckkraft) und Kantenquellen sind reine Feldnamen-Verweise auf
 * `DocCardMeta`-Schlüssel — der Graph kennt keine Klima-Felder. Die Klima-
 * Belegung (co2_einsparung_kt=Größe, dominant_perspektive=Farbe,
 * durchsetzbarkeit=Deckkraft) ist nur die Konfiguration EINER Library.
 *
 * Flach im Sinne der Frontmatter-Regel ist hier NICHT gefordert: Dies ist
 * Library-Config (MongoDB, downstream), kein Template-Frontmatter.
 */
export interface GalleryGraphConfig {
  /** Graph-Modus als dritter ViewMode (`grid|table|graph`) aktivieren. */
  enabled?: boolean;
  /** Vorausgewählte Kantenquelle. */
  defaultEdgeSource?: 'relations' | 'sharedMeta' | 'similarity';
  /** Numerischer meta-Key → Knotengröße (z.B. `co2_einsparung_kt`). */
  sizeField?: string;
  /** `0..1` meta-Key → Knoten-Deckkraft (z.B. `durchsetzbarkeit`). */
  opacityField?: string;
  /** Kategorischer meta-Key → Knoten-Farbe (z.B. `dominant_perspektive`). */
  colorField?: string;
  /** Wert → Farbe (Hex/CSS) für `colorField`. */
  colorMap?: Record<string, string>;
  /** Anzeige-Begrenzung: max. Kanten pro Knoten (Hairball-Schutz). */
  maxEdgesPerNode?: number;
  /** Anzeige-Begrenzung: max. Kanten gesamt. */
  maxEdgesTotal?: number;
  /** Mindest-Gewicht, ab dem eine Kante gezeigt wird (`0..1`). */
  minWeight?: number;
  /** Umschaltbare Kantenquellen (Zielbild §5). */
  edgeSources?: {
    /** Quelle A — berechnete Beziehungen (LLM), ab Welle 4. */
    relations?: { enabled?: boolean; relationType?: string; relationPrompt?: string };
    /** Quelle B — gemeinsame Metadaten (Obsidian-Stil), ab Welle 2. */
    sharedMeta?: {
      enabled?: boolean;
      /** Meta-Felder, über die sich Dokumente verbinden (z.B. `category`, `tags`). */
      fields?: string[];
      /** `hub` = bipartite Tag-Hubs, `projection` = Dokument↔Dokument. */
      mode?: 'hub' | 'projection';
      /** Projektion: Mindestanzahl geteilter Werte für eine Kante. */
      minShared?: number;
    };
    /** Quelle C — Embedding-Ähnlichkeit, ab Welle 3. */
    similarity?: { enabled?: boolean; topK?: number };
  };
}

/**
 * Chat/RAG-spezifische Konfiguration pro Library.
 * UI-Parameter, Feature-Flags und optionale Modell-/Store-Overrides.
 * Der Vektor-Index leitet sich standardmäßig aus dem Library-Namen ab,
 * sofern kein expliziter Override gesetzt ist.
 */
export interface LibraryChatConfig {
  /** Platzhalter im Eingabefeld */
  placeholder?: string;

  /** Maximale Eingabelänge */
  maxChars?: number;

  /** Hinweistext bei Überschreitung der Eingabelänge */
  maxCharsWarningMessage?: string;

  /** Footer-Text unterhalb des Chats */
  footerText?: string;

  /** Fassungen von placeholder, maxCharsWarningMessage, footerText je Oberflächensprache (ADR 0014) */
  localized?: LocalizedTexts<LocalizedField<'chat'>>;

  /**
   * Antwortregeln der Library (Markdown): wie das Modell über die Inhalte
   * sprechen darf. Platzhalter `{{facette:<metaKey>}}` (Label) und
   * `{{legende:<metaKey>}}` (Wert → Label → Bedeutung aus `werte`) binden den
   * Text an `gallery.facets`; unbekannte Platzhalter sind ein Fehler.
   * Quelle: `src/lib/chat/antwortregeln.ts`.
   */
  antwortregeln?: string;

  /**
   * Benannte Regelsätze (Owner 09.11.2026): Name → Markdown-Text mit denselben
   * Platzhaltern. Eine Website-Story-Sektion wählt per Marker `rules=<name>`;
   * ohne Marker gilt `antwortregeln`. Name: klein, a-z, 0-9, `-`, `_`.
   * Eintrag (01.12.2026): reiner Text ODER `{ text, label?, description? }` —
   * nur mit `label` steht der Regelsatz Besuchern als „Art der Antwort" zur
   * Wahl (`antwort-arten.ts`).
   */
  antwortregelnVarianten?: Record<string, AntwortregelnEintrag>;

  /** Link im Footer (z. B. Firmen-/Projektlink) */
  companyLink?: string;

  /** Modell-Overrides; Standardwerte über ENV konfigurierbar */
  models?: {
    chat?: string;
    embeddings?: string;
    temperature?: number;
  };

  /** Embedding-Provider-Konfiguration (Secretary Service RAG API) */
  embeddings?: {
    /** Anbieter des Modells fuer den Kopf der Embedding-Dateien (ADR 0015, E19); fehlt er, gilt die Tabelle bekannter Modelle. */
    embeddingProvider?: string;
    /** Embedding-Modell (z.B. 'voyage-3-large', 'text-embedding-3-large') */
    embeddingModel?: string;
    /** Chunk-Größe in Zeichen (Standard: 1000) */
    chunkSize?: number;
    /** Chunk-Overlap in Zeichen (Standard: 200) */
    chunkOverlap?: number;
    /** Embedding-Dimension (Standard: 2048 für voyage-3-large, 3072 für text-embedding-3-large) */
    dimensions?: number;
  };

  /** Vektor-Store-Overrides; Index = Libraryname, außer es wird überschrieben */
  vectorStore?: {
    /** MongoDB Collection-Name (wird automatisch gesetzt bei Migration) */
    collectionName?: string;
  };

  /** Zielsprache für Chat-Antworten */
  targetLanguage?: TargetLanguage;

  /** Charakter/Profil für die Antwort-Perspektive (Array mit max. 3 Werten, kann leer sein) */
  character?: Character[];

  /** Zugangsperspektive (Array mit max. 3 Werten, kann leer sein) */
  accessPerspective?: AccessPerspective[];

  /** Sozialer Kontext/Sprachebene */
  socialContext?: SocialContext;

  /** Gendergerechte Formulierung aktivieren/deaktivieren */
  genderInclusive?: boolean;

  /** Benutzer-Präferenzen für Chat-Einstellungen (werden beim Start gespeichert) */
  userPreferences?: {
    targetLanguage?: TargetLanguage;
    /** Charakter/Profil für die Antwort-Perspektive (Array mit max. 3 Werten, kann leer sein) */
    character?: Character[];
    /** Zugangsperspektive (Array mit max. 3 Werten, kann leer sein) */
    accessPerspective?: AccessPerspective[];
    socialContext?: SocialContext;
    genderInclusive?: boolean;
  };

  /** Gallery-Konfiguration für die Wissensgalerie */
  gallery?: {
    /** Typ der Detailansicht für verschiedene Dokumenttypen */
    detailViewType?: DetailViewType;
    /**
     * Anzeige: Generisches SDG-Profil (SDG-Rad, 17 Nachhaltigkeitsziele) in der
     * Detailansicht. Wenn true, wird das Rad gerendert, sofern die Felder
     * `sdg_1..sdg_17` (+ optional `sdg_begruendung`) in `docMetaJson` vorhanden
     * sind. Library-/Story-uebergreifend nutzbar. Default: false.
     */
    showSdgProfile?: boolean;
    /**
     * Detailansicht: Fragefeld am unteren Rand und Knopf „Im Story-Modus ansehen“.
     * `false` blendet beides dort aus; der Story-Modus der Galerie bleibt. Ohne Feld: sichtbar.
     */
    showDetailQuestions?: boolean;
    /**
     * Raster der Karten in der Grid-Ansicht: kompakt (mehr Spalten) vs. komfortabel (weniger, größere Kacheln).
     * Default in der App: comfortable, wenn nicht gesetzt.
     */
    galleryCardDensity?: 'compact' | 'comfortable';
    /**
     * Galerie-Profil (Plan galerie-buergeransicht, G1): `gefuehrt` = Bürgeransicht
     * (Filter als Lade, weniger Knöpfe, ruhige Karten), `experte` = heutige
     * Ansicht. Vorgabe ohne Feld: `experte`. Die Adresse (`?ansicht=`) schlägt
     * die Vorgabe; der Umschalter ist für alle sichtbar (Owner 19.10.2026).
     */
    standardProfil?: 'gefuehrt' | 'experte';
    /**
     * Start der Galerie ohne Adress-Parameter (G2): `fokus` = Rangliste der
     * Sterne (`starred=1&sort=stars`), `alle` = ungefilterte Liste (Vorgabe).
     */
    startAnsicht?: 'fokus' | 'alle';
    /** Gruppierungsfeld für die Galerie-Ansicht: 'none', 'year', oder ein Facetten-Key (z.B. 'category') */
    groupByField?: string;
    /**
     * Default-Sortierfeld der Galerie-Liste (innerhalb der Gruppen bzw. der
     * flachen Liste): 'upsertedAt' (Standard, zuletzt aktualisiert) oder ein
     * Facetten-Key (z.B. 'date'). Sortiert wird auf `docMetaJson.<feld>`.
     */
    defaultSortField?: string;
    /** Richtung der Default-Sortierung. Default: 'desc'. */
    defaultSortDirection?: 'asc' | 'desc';
    /** Facetten-Definitionen für Filter */
    facets?: Array<{
      metaKey: string;
      label?: string;
      /** Fassungen der Bezeichnung je Oberflächensprache (ADR 0014) */
      localized?: LocalizedTexts<LocalizedField<'facet'>>;
      type?: 'string' | 'number' | 'boolean' | 'string[]' | 'date' | 'integer-range';
      multi?: boolean;
      visible?: boolean;
      buckets?: Array<{ label: string; min: number; max: number }>;
      /**
       * Wenn true, geht die Facette als Klartext in den Metadaten-Vorspann
       * der Chunks und in den Dokument-Embedding-Text (wirkt beim Ingest).
       */
      ingestKontext?: boolean;
      /**
       * Feldpflege: Personen mit diesem Zusatz ändern das Feld in der Galerie
       * über eine Auswahlliste, je nach Wert mit eigenen neuen Einträgen.
       * Quelle: `src/lib/chat/facet-pflege.ts`.
       */
      pflege?: 'auswahl' | 'auswahl-und-neu';
      /**
       * Bedeutungs-Wörterbuch je Wert (nur Typ string/string[]): Label für
       * UI und Prompt, Bedeutung als Retriever-Kontext, Verbotsliste für
       * die Nachprüfung. Quelle: `src/lib/chat/facet-werte.ts`.
       */
      werte?: Array<{
        wert: string;
        label: string;
        bedeutung?: string;
        verboten?: string[];
        /** Fassungen von label und bedeutung je Oberflächensprache (ADR 0014); `wert` bleibt gleich */
        localized?: LocalizedTexts<LocalizedField<'facetValue'>>;
      }>;
    }>;
    /**
     * Generische Graph-Modus-Konfiguration (Zielbild §8). Liegt unter
     * `chat.gallery`, damit sie neben `detailViewType`/`facets` editierbar ist.
     */
    graph?: GalleryGraphConfig;
  };

  }
