> Harte technische Invarianten fuer das Modul `chat` (RAG-Konsum, Retriever, Ingestion-Service)
>
> **Gilt für:** `src/lib/chat/**/*.ts`, `tests/unit/chat/**/*.ts`

# Contracts: `chat`

Diese Regel definiert **harte technische Invarianten** auf Code-Ebene
fuer das Modul `src/lib/chat/`. Sie ergaenzt
[`contracts-story-pipeline.mdc`](contracts-story-pipeline.md)
um Wrapper-/Helper-spezifische Vertraege.

## Quellen der Wahrheit

- Pure Helper:
  - `common/budget.ts` — Token/Char-Budget-Helpers
  - `common/normalize-suggested-questions.ts`
  - `common/retriever-decider.ts`
  - `common/toc-parser.ts`
  - `common/filters.ts`
  - `facets.ts` (deprecated, nutzt `dynamic-facets`)
  - `dynamic-facets.ts`
  - `facet-werte.ts` — Bedeutungs-Wörterbuch je Facettenwert (`werte`) und
    `ingestKontext`; EINE Zod-Quelle für `config.ts` und das Settings-Formular.
    Wörterbuch nur für `string`/`string[]`, doppelte Werte sind ein Fehler
    (Plan `story-status-modalitaet`, m1)
  - `antwortregeln.ts` — Antwortregeln pro Library mit Platzhaltern
    `{{facette:…}}`/`{{legende:…}}` auf `gallery.facets`; Platzhalter sind
    Vertrag (unbekannt = Zod-Fehler beim Speichern, Exception zur Laufzeit).
    Der aufgelöste Text ist Teil des Cache-Hashes (§5) — Regel- oder
    Wörterbuch-Änderung darf keine alten Antworten liefern (m2)
    Regeln in der User-Message (10.11.2026, entschaerft 01.12.2026): Hat die
    Library Regeln, sind sie die EINZIGE Formatvorgabe. Die Stil-/
    Laengenvorgabe (`styleInstruction`) und die Zeile „Markdown mit
    Ueberschriften, Listen" werden dann NICHT gesendet; an ihrer Stelle steht
    `ANTWORTREGELN_VORRANG` („Aufbau, Form und Laenge folgen den Library
    Rules"). Die Regeln stehen WOERTLICH noch einmal am Ende der
    User-Message, nach Quellen und Ausgabeformat
    (`ANTWORTREGELN_WIEDERHOLUNG`) — das war bei langen Quellen noetig.
    Grundsatz: einen Widerspruch nicht senden, statt ihn mit „bindend,
    ersetzt die Vorgabe oben" zu ueberstimmen. Ohne Regeln bleiben Stil- und
    Markdown-Zeile. Das Beispiel des Ausgabeformats ist gueltiges JSON mit
    Platzhaltern in spitzen Klammern — es traegt keine Ueberschrift und keine
    Sprache vor (vorher `## Titel take question into account`). Die
    Gender-Anweisung verlangt EINE inklusive Form je Antwort statt vier zur
    Auswahl. Nichts davon ist Teil des Cache-Hashes: Antworten von vorher
    bleiben Treffer, bis sie verworfen werden (§5). Test:
    `tests/unit/chat/antwortregeln.test.ts`.
    **Grundregel „Standpunkte"** (Owner 26.12.2026, `common/standpunkte.ts`):
    OHNE Library-Regeln stellt die Antwort die Standpunkte der Quellen
    nebeneinander, zeigt Gemeinsames und Unterschiede, loest Widersprueche
    nicht auf und zieht kein Gesamtfazit — die Synthese entsteht beim Leser.
    Sie erfindet keine Gegensaetze; reine Sachfragen beantwortet sie direkt.
    Sie nennt, wer etwas vertritt, laesst Aussagen so stark wie in der Quelle,
    gibt Zahlen mit ihrer Herkunft an und endet mit dem, was offen bleibt.
    `styleInstruction` verlangt deshalb keine Zusammenfassung vorweg. MIT
    Regeln entfaellt die Grundregel (eine Vorgabe, kein Widerspruch); fuer die
    Themenuebersicht gilt sie nicht. Ebenfalls nicht im Cache-Hash. Test:
    `tests/unit/chat/standpunkte.test.ts`.
    Benannte Regelsaetze (`antwortregelnVarianten`, `?rules=<name>` einer
    Website-Sektion): siehe `website-landingpage.md`.
    **Art der Antwort** (Owner 01.12.2026): Ein Eintrag in
    `antwortregelnVarianten` ist reiner Text ODER `{ text, label?,
    description? }` (`packages/contracts/src/antwort-arten.ts`; alte
    Eintraege als reiner Text gelten unveraendert). `label` ist die
    Bezeichnung fuer Besucher, `description` ein Satz Erklaerung — einsprachig
    je Library. Regeln:
    - Nur ein Regelsatz MIT `label` steht Besuchern zur Wahl
      (`antwortArtenAus`). Ohne `label` wird KEIN Name geraten (nicht der
      Schluessel, kein Platzhalter); der Regelsatz bleibt ueber `rules=<name>`
      nutzbar.
    - Die Antwort OHNE Regelsatz (`antwortregeln`, kein `rules`) heisst fuer
      Besucher ueberall gleich „Standpunkte" (Owner 26.12.2026, vorher
      „Zusammenfassung"; Uebersetzung
      `chat.perspectivePage.answerKindOverview`, Erklaerung
      `answerKindOverviewTooltip`); Libraries vergeben dafuer keinen eigenen
      Namen. Sie steht in jeder Auswahl an erster Stelle und ist in der
      Fragen-Sektion der Website vorausgewaehlt (`website-landingpage.md`).
    - Der Text eines Eintrags wird nur ueber `regelsatzText` gelesen
      (`waehleAntwortregeln`, Pruefung, Formular, Bruecke) — nie direkt als
      String.
    - Die Frage-Route bleibt die einzige Stelle, die einen Namen in Text
      aufloest: `?rules=<name>` → Regeltext, unbekannter Name = HTTP 400 vor
      dem Stream, kein Rueckfall auf `antwortregeln`. Der Client schickt nur
      den Namen; der aufgeloeste Text steht im Cache-Hash (§5) — ein Wechsel
      der Art trifft deshalb nie die gespeicherte Antwort der anderen Art.
    - An den Browser gehen fuer die Auswahl nur Name, Bezeichnung und
      Erklaerung (`antwortArten` in `GET /api/chat/<id>/config`), nicht der
      Regeltext.
    - `label`/`description` sind reine Darstellung: nicht im Prompt, nicht im
      Cache-Hash. Laengen (60/240 Zeichen) und „keine Erklaerung ohne
      Bezeichnung" prueft `pruefeRegelsatzBezeichnung` fuer Server-Schema,
      Formular und Bruecke gleich.
    - Die Form steht im Zod-Schema (`config.ts`): Fehlt sie dort, verwirft
      Zod Bezeichnung und Erklaerung beim Speichern still.
    Tests: `tests/unit/chat/antwort-arten.test.ts`,
    `tests/unit/mcp/konfiguration-varianten.test.ts`.
  - `facet-sortierung.ts` — Reihenfolge der Filterwerte je Facette: `sort`
    (`alpha` | `count`), `sortDirection` (`asc` | `desc`; ohne Angabe Werte
    aufsteigend, Häufigkeit absteigend), `max`; Typ `number` vergleicht als
    Zahl. Die Felder stehen im Server-Schema (`config.ts`) — fehlen sie dort,
    verwirft Zod sie und die Facetten-Route sortiert wieder nur aufsteigend
    (Befund 10.11.2026). Nicht Teil des Cache-Hashes (reine Darstellung).
  - `quellen-kontext.ts` — Quellen-Header je Textstelle: Facettenwerte als
    `Label: Wertlabel — Bedeutung` aus dem Wörterbuch; ohne Eintrag Label +
    Rohwert, ohne Definition metaKey + Rohwert (kein Raten). Labels und
    Wörterbuch gehen als `facettenKontext` in den Cache-Hash (m3)
  - `nachpruefung.ts` — deterministische Nachprüfung der Antwort gegen die
    Facettenwerte der zitierten Dokumente: Verteilung als Fußnote unter der
    Antwort, Verbotslisten-Treffer als Befund im Query-Log
    (`nachpruefung`). Der Antworttext wird NIE umgeschrieben (m4)
  - `publication-filter.ts`
  - `utils/cache-key-utils.ts`, `utils/cache-hash-builder.ts`
  - `vector-stats.ts`
- Service-Layer:
  - `ingestion-service.ts` (1.435 Z. — Hauptlast, Folge-PR fuer Split)
  - `orchestrator.ts` (521 Z.)
  - `loader.ts` (418 Z.)
  - `config.ts`, `dynamic-facets.ts`, `vector-search-index.ts`,
    `rag-embeddings.ts`, `retriever-context.ts`
- Retrievers:
  - `retrievers/chunks.ts`, `retrievers/chunk-summary.ts`,
    `retrievers/summaries-mongo.ts`, `retrievers/metadata-extractor.ts`
- Konstanten / Prompts:
  - `constants.ts` (888 Z.), `common/prompt.ts` (982 Z.) — beide ueber
    DoD-Schwelle, Folge-PR fuer Split

## §1 Determinismus

Pure Helper sind **strikt seiteneffekt-frei**:

- `getBaseBudget`, `reduceBudgets`, `canAccumulate`,
  `estimateTokensFromText`, `canAccumulateTokens` deterministisch (aus
  `common/budget.ts`).
- `composeDocSummaryText`, `extractTopLevelFacetsFromMeta`
  (aus `facets.ts`).
- `decideRetrieverStrategy` (aus `common/retriever-decider.ts`).
- `normalizeSuggestedQuestions` (aus
  `common/normalize-suggested-questions.ts`).
- `parseTocFromMarkdown` (aus `common/toc-parser.ts`).
- `publicationVisibilityFilter`, `chunkPublicationVisibilityFilter` (aus
  `publication-filter.ts`): Meta-Dokumente filtern auf
  `docMetaJson.publication.status`, Chunks auf den Spiegel
  `publicationStatus` (`$ne: 'draft'`, fehlend = sichtbar). Der Spiegel wird
  von `setDocPublication`, vom Ingest (nach `upsertVectorMeta`, Status beim
  Neu-Einlesen bewahrt) und vom Bestandsskript
  `scripts/mirror-publication-status-to-chunks.ts` geschrieben; das Feld steht
  als Token im Suchindex. Keine Id-Listen im Vektorsuch-Filter (06.11.2026).
- `buildVectorSearchCacheKey`, `buildCacheHash` deterministisch.

Service-Funktionen mit Mongo/HTTP-I/O sind NICHT pure.

## §2 Fehler-Semantik

**Kein silent fallback.** Konkrete Verpflichtungen:

- **Index-Erstellung** (`ensureFacetIndexes`, `ensureChunkIndexes`):
  Fehler werden geloggt, blockieren aber nicht die Pipeline (Indizes
  werden lazy aufgebaut). Pflicht: `console.warn` mit Begruendung.
- **Telemetry-Aufrufe** (`repo.traceAddEvent`): wie in `templates`-Modul:
  Fehler nicht werfen, aber loggen.
- **Vector Search-Aufrufe**: bei MongoDB-Token-Index-Fehlern werfen,
  weil das ein Konfig-Bug ist (siehe contracts-story-pipeline.mdc §5).
- **Ingest-Eingabe leer/zu kurz**: werfen (siehe
  contracts-story-pipeline.mdc §4 — kein "success mit 0 chunks").
- **`catch {}`** verboten — alle 9 Vorkommen werden in Welle 2.3
  Schritt 4 gefixt.

## §3 Erlaubte / verbotene Abhaengigkeiten

DARF abhaengen von:

- `src/lib/secretary/client` (fuer `embedTextRag`)
- `src/lib/repositories/vector-repo`
- `src/lib/mongodb-service`
- `src/lib/external-jobs-repository` (nur fuer `repo.traceAddEvent`)
- `src/lib/templates/template-service` (Template-Loader)
- `src/lib/logging`

DARF **NICHT** abhaengen von:

- `src/components/**` (UI)
- `src/app/**` (Routen)
- `src/lib/external-jobs/**` (Aufrufer-Richtung)

Direkte Imports aus UI sind erlaubt fuer pure Funktionen
(`composeDocSummaryText`, `normalizeSuggestedQuestions`), aber UI-
Komponenten sollen vorzugsweise via API-Routen kommunizieren.

## §4 Skip- / Default-Semantik

- Fehlende Vector-Search-Ergebnisse: liefere leere Liste an Aufrufer,
  aber **logge** den Grund (Index fehlt? Library leer?).
- Fehlende Embedding-Konfiguration: wirft, kein Fallback auf Default-
  Modell ohne Begruendung.
- **Modell fuer Fragen von Besuchern (Owner 23.12.2026,
  `src/hooks/use-story-modell.ts`, Embed `useOeffentlichesModell`):** eigene
  Wahl der Person → `chat.models.chat` der Library → erstes Modell der
  oeffentlichen Liste (`waehleFragenModell`). Story-Atom, localStorage und
  Profil tragen nur die EIGENE Wahl; leer heisst „es gilt die Vorgabe". Wer im
  Dialog mit der Vorgabe speichert, trifft keine Wahl — sonst truege er das
  Modell einer Library in alle anderen.
- **Ausweich-Modell fuer Fragen (seit 01.12.2026,
  `src/lib/llm-models/chat-ausweich.ts`):** der einzige erlaubte Modell-Ersatz,
  und nie still. (a) Vor der Frage und VOR dem Cache-Hash ersetzt
  `waehleChatModell` ein in der Liste abgeschaltetes Modell durch die Vorgabe
  (erstes aktives Modell); Modelle ausserhalb der Liste bleiben unberuehrt.
  (b) Scheitert der Aufruf mit einer Ablehnung (4xx), prueft
  `ersatzNachAusfall`: Nur wenn die Probe des Modells scheitert UND die
  Gegenprobe der Vorgabe klappt, wird das Modell abgeschaltet
  (`updatedBy: system:modell-ausfall`, Probe gespeichert) und die Frage laeuft
  mit der Vorgabe neu; der Log-Eintrag bekommt `cacheInvalidatedAt`, weil sein
  Hash zum ausgefallenen Modell gehoert. Jeder Ersatz wird geloggt und steht als
  `ersetztFuer` am Schritt `llm_start`. Die Routen `api/chat/[libraryId]` und
  `.../adhoc` nutzen nur (a): Dort kommt das Modell oft aus der Library-Konfig
  (`config.chat.models.chat`). Test:
  `tests/unit/llm-models/chat-ausweich.test.ts`.
- `canAccumulateTokens(current, add, budget)`: deterministisch true/false.
- **Belege je Dokument (seit D7, Plan `story-dreiteilung-fragenchronik`):**
  `dokumenteNummerieren(sources)` (`common/zitatmarken.ts`) vergibt EINE
  Nummer je `fileId` in Trefferreihenfolge; Prompt (`buildContext`,
  `beschreibeDokumente`) und Orchestrator (`belegeAusGruppen`) MUESSEN
  dieselbe Funktion nutzen, sonst zeigen die Marken im Text auf falsche
  Karten. `DocReference.passages` traegt die Textstellen (`chunkIndex`,
  `page?`, `excerpt`); `page` nur, wenn der Chunk eines hat — kein
  Ersatzwert. Test: `tests/unit/chat/zitatmarken.test.ts`,
  `tests/unit/chat/prompt-zitatmarken.test.ts`.

## §5 Cache-Vertrag

- `buildVectorSearchCacheKey` ist deterministisch fuer gleiche
  Eingabe. Cache-Hits werden in Stats reflektiert.
- Stat-Helper (`vector-stats.ts`) duerfen Globals lesen, nicht
  schreiben.
- `createCacheHash` baut aus einer festen Feldliste. Darstellungsfelder
  der Antwort — seit D5 (Plan `story-dreiteilung-fragenchronik`) der
  Kurztitel `shortTitle` — gehoeren NICHT hinein und nicht in den
  Query-Log-Vergleich; sonst entwerten sich alle Zwischenspeicher. Test:
  `tests/unit/chat/cache-key-utils.test.ts`.
- **Suchen mit dem Hash, mit dem gespeichert wird** (Befund 24.11.2026): Die
  Stream-Route rechnet den Hash EINMAL (`cacheHashForLog`, mit `uiLocale` fuer
  `targetLanguage: 'global'`) und reicht ihn an
  `findQueryByQuestionAndContext({ cacheHash })`. Die Suche rechnete frueher
  ohne `uiLocale` neu und fand bei automatischer Antwortsprache nie einen
  Treffer — jede Frage und jede Themenuebersicht der Startseite wurde neu
  berechnet. Test: `tests/unit/chat/cache-suche-sprache.test.ts`.
- **Alles, wonach die Suche filtert, steht im Hash** (22.12.2026): Die Auswahl aus
  der Adresse liest `facettenAusAdresse` — Facetten, `shortTitle` und `fileId`
  (Frage an EIN Dokument). `fileId` filterte frueher nur die Suche; dieselbe
  Frage an ein zweites Dokument haette die Antwort des ersten bekommen. Fragen
  mit `fileId` zaehlen nicht zu den meistgestellten Fragen der Startseite.
  Test: `tests/unit/chat/facetten-aus-adresse.test.ts`.
- **Der Antwort-Cache IST das Fragen-Log** (Collection `queries`). Es gibt
  keinen zweiten Speicher; `findQueryByQuestionAndContext` liefert den
  juengsten Eintrag mit gleichem `cacheHash` in der Library, der eine
  Antwort oder Themenuebersicht traegt.
- **Verwerfen statt loeschen.** Eine gespeicherte Antwort wird nie geloescht,
  um den Cache zu leeren: `cacheInvalidatedAt` (Datum) am Eintrag nimmt ihn
  aus der Treffer-Suche (`cacheTrefferFilter` in
  `src/lib/db/query-cache-regel.ts`); Chronik, Sitzungen und populaere
  Fragen lesen ihn unveraendert. Verwerfen trifft ALLE Eintraege mit
  demselben Hash (jeder Cache-Treffer legt seit D12b ein eigenes Log an),
  sonst kaeme die Antwort ueber einen Zwilling zurueck
  (`verwerfeAntworten` in `queries-verwaltung.ts`). Loeschen bleibt dem
  eigenen Eintrag im Story-Modus vorbehalten (DELETE `queries/[queryId]`).
  Wege: Reiter „Fragen & Antworten" (Settings, Owner/Moderator), Routen
  GET `queries/admin` und POST `queries/invalidate`, Bruecke `fragen_log`
  und `antworten_verwerfen`. Tests:
  `tests/unit/chat/query-cache-regel.test.ts`,
  `tests/unit/api/queries-admin-route.test.ts`.
- **Aktualitaet eines Eintrags** („aktuell"/„veraltet") heisst: der Hash
  aus seinen `cacheParams` mit den HEUTIGEN Werten fuer Antwortregeln,
  Facetten-Kontext und Dokumentzahl neu gerechnet ist gleich dem
  gespeicherten (`cache-aktualitaet.ts`). „veraltet" ist kein Fehler: der
  Eintrag bleibt Chronik, trifft aber keine neue Frage mehr. Test:
  `tests/unit/chat/cache-aktualitaet.test.ts`.

### Prompt-Info (Owner 01.12.2026)

- **Was sie ist:** eine konzeptionelle Information fuer Menschen, die nicht
  wissen, wie die Anwendung arbeitet — wie eine Frage an das Sprachmodell
  FORMULIERT ist. Eine REKONSTRUKTION, kein Beleg des damals Gesendeten:
  `rekonstruierePrompt` (`src/lib/chat/prompt-rekonstruktion.ts`) baut sie
  aus den Einstellungen, die an der Antwort stehen (`cacheParams`: Frage,
  Laenge, Sprache, Perspektive, der damals gueltige aufgeloeste Regeltext).
- **Bewusst kurz** (Owner 01.12.2026). Es steht da, was die Antwort
  inhaltlich praegt, in dieser Reihenfolge:
  1. die Anweisung an das Modell — die System-Message des echten
     Prompt-Baus (`buildChatMessages`): Sprache, Sprachstil, Perspektive und
     die Antwortregeln der Library,
  2. die Frage,
  3. der Hinweis, dass hier die Quellen folgen (Teil `quellen`),
  4. die Vorgabe zur Laenge (`styleInstruction`) — nur OHNE Antwortregeln;
     mit Regeln ersetzen diese die Laengenvorgabe,
  5. der Hinweis, dass technische Vorgaben folgen (Teil `technik`).
- **Nicht gezeigt** wird die Technik der Anwendung: Zitierweise,
  Ausgabeformat (JSON), Beispiel, Sprach-Wiederholung, das fruehere
  Gespraech der Sitzung, die Kurzbeschreibungen der Dokumente, der
  Filter-Hinweis und der Name des Modells. Wer hier etwas ergaenzt, fragt
  zuerst: Versteht es jemand ohne Vorwissen, und praegt es die Antwort?
- **Der gespeicherte Prompt (`prompt.prompt`) wird dafuer NICHT gelesen.**
  Er kann das Gespraech seiner Sitzung enthalten und bleibt dem Debug der
  eigenen Frage vorbehalten. Darum gibt es die Info fuer jede Antwort, auch
  aus dem Antwort-Cache, und nie wird ein fremdes Gespraech sichtbar.
- **Grenze:** Die Vorlage des Prompts ist nicht Teil des Cache-Hashes; eine
  aeltere Antwort kann mit etwas anderem Wortlaut entstanden sein.
- **Route:** `GET /api/chat/<id>/queries/<queryId>/prompt`, Zugriff wie das
  Log selbst (nur die Person, der die Frage gehoert); in der
  Middleware-Ausnahme fuer anonyme Besucher eingetragen
  (`isChatQueryPromptPath`, nur GET). Ohne `cacheParams` oder bei der
  Themenuebersicht: `{ status: 'fehlt' }` — eine Auskunft.
- **Vor der Frage** (Owner 25.12.2026, i-Symbol an der Weiche):
  `POST /api/chat/<id>/prompt-vorschau` mit Adresse und Koerper des Streams
  (`promptVorschauAdresse`). Ruft kein Sprachmodell, speichert nichts. Stream
  und Vorschau loesen die Einstellungen mit DERSELBEN Funktion auf
  (`src/lib/chat/einstellungen-aus-adresse.ts`) — keine zweite Fassung.
- Tests: `tests/unit/api/prompt-vorschau-route.test.ts`,
  `tests/unit/chat/prompt-rekonstruktion.test.ts`,
  `tests/unit/api/query-prompt-route.test.ts`,
  `tests/unit/middleware/gast-routen.test.ts`.

## §6 Test-Vertrag

- Pure Funktionen ohne Mocks testen.
- Service-Funktionen mit MongoDB- bzw. fetch-Mocks (analog
  `secretary-contracts.mdc` §7).
- `vi.mock('@/lib/secretary/client')` fuer `embedTextRag` in
  `rag-embeddings`-Tests.
- `vi.mock('@/lib/repositories/vector-repo')` fuer Retriever-Tests.

## §7 Performance-Watchpoints

- `chunks.ts` (554 Z.) und `summaries-mongo.ts` (327 Z.) sind die
  Heisen Pfade fuer RAG-Retrieval. Aenderungen MUESSEN durch Tests
  abgedeckt sein, bevor sie produktiv gehen.
- `ingestion-service.ts` (1.435 Z.) faehrt MongoDB-Bulk-Upserts —
  Reihenfolge der Operationen ist Vertrag (nicht durch Welle 2.3
  abgedeckt, Folge-PR).
