# Prüfung Z1: Trägt die Verbindung nur über die Web-Instanz?

Stand 06.12.2026. Prüfung zum offenen Punkt **Z1** des Entwurfs
[`zielbild-betriebsarten`](../plans/geplant/zielbild-betriebsarten.plan.md)
(PR #576). Nur gelesen und ausgewertet, kein Produktcode geändert.

## Antwort in drei Sätzen

**Ja, mit Bedingungen.** Die Desktop-App kann im Büro-Mode allein über die
Web-Instanz arbeiten, aber nicht, indem die Oberfläche die vorhandenen Routen
der Web-Instanz aufruft: 84 von 186 Routen, die eine geöffnete Library
braucht, fassen Dateien an oder rufen ein Sprachmodell, die meisten davon
**im selben Aufruf** wie die Datenbank. Tragfähig ist eine dritte Umsetzung
„über die Web-Instanz“ hinter den Repos: Die App führt alle Routen selbst aus
und schickt nur die Datenbank-Aufrufe an die Web-Instanz; die Schnittstelle
umfasst dann knapp 300 Repo-Funktionen und braucht vorher eine Wahl der
Datenhaltung **je Library** statt je Installation.

## 1. Wie gezählt wurde

- **Grundmenge:** 263 Dateien `src/app/api/**/route.ts`. Ohne Bereiche, die
  nur die Web-Instanz betreibt (`admin`, `integration-tests`, `event-job`,
  `sessions`, `diva-texture`, `public`, Konto, OneDrive-Anmeldung, `mcp`,
  Einladungs-Annahme, Diagnose) bleiben **186 Routen**.
- **Verfahren:** Importe jeder Route bis zum Ende verfolgt (Skript, nicht im
  Repo). Merkmale: Speicher (`src/lib/storage/server-provider.ts`,
  `storage-factory.ts`, Provider), Fach-Datenbank (`src/lib/repositories/**`,
  `src/lib/db/**`, `mongodb-service.ts`), Sprachmodell oder Secretary
  (`chat/common/llm.ts`, `chat/rag-embeddings.ts`, `secretary/client.ts`,
  `external-jobs/secretary-request.ts`).
- **Nicht mitgezählt** als Fach-Datenbank: Einstellungen und Rechte lesen
  (`LibraryService`, `src/lib/chat/loader.ts`), das braucht jede Route. Der Weg
  vom Loader zum Speicher läuft nur bei einer einmaligen Umstellung alter
  Einstellungen (`src/lib/chat/loader.ts:213`).
- **Grenze:** „erreichbar“ ist nicht „in jedem Aufruf benutzt“; die Zahlen
  sind eine obere Schranke, Einzelfälle von Hand nachgesehen. Pakete `@ks/*`
  sind nicht verfolgt (laut Paketgrenze ohne Datenbank und Speicher).

## 2. Bestandsaufnahme

| Gruppe | Bedeutung | Routen |
|---|---|---:|
| (a) | nur Datenbank (einschließlich Rechte, Einstellungen, Auftrag anlegen) | 95 |
| (b) | nur Dateien | 1 |
| (c) | Dateien **und** Datenbank im selben Aufruf | 62 |
| (d) | Sprachmodell oder Secretary (davon 12 zusätzlich mit Dateien) | 22 |
| (e) | weder noch (Hilfe-Texte, Upload-Puffer, Video-Adressen) | 6 |
| | **Summe** | **186** |

**(a) Nur Datenbank, 95 Routen:** Galerie und Suche (`chat/[libraryId]/docs`,
`facets`, `doc-meta`, `teppich`), Antworten und Verlauf (`queries/**`,
`chats/**`), Sterne und Notizen, Mitglieder und Einladungen, Auftragsliste.
Dazu Routen, die nur einen **Auftrag anlegen**, etwa `secretary/process-pdf`
(`src/app/api/secretary/process-pdf/route.ts:141`) oder `pipeline/process`;
die Arbeit macht später der Worker.

**(b) Nur Dateien, 1 Route:** `storage/filesystem` liest den Ordner mit
Node-`fs` (`src/app/api/storage/filesystem/route.ts:32`). Über sie holt die
Oberfläche bei Speicher `local` Dateiliste und Vorschau
(`src/lib/storage/storage-factory.ts:95` ff.).

**(c) Dateien und Datenbank, 62 Routen:**

| Bereich | Routen (unter `src/app/api/`) | Was mit der Datei passiert |
|---|---|---|
| Einstellungen und Veröffentlichung (10) | `libraries`, `libraries/[id]`, `libraries/[id]/public`, `libraries/[id]/text-fassungen`, `libraries/[id]/website-image`, `libraries/import`, `library/[libraryId]/shadow-twin-mode`, `chat/[libraryId]/docs/publish`, `docs/publish-bulk`, `docs/delete` | Datenbank zuerst, danach Library-Datei, Verzeichnis oder Medien nachgezogen (`library-datei-nachziehen.ts`, `verzeichnis-nachziehen.ts`, `medien-nachziehen.ts`) |
| Speicher und Dateiliste (7) | `storage`, `storage/nextcloud`, `storage/streaming-url`, `settings/storage-test`, `libraries/[id]/tokens`, `library/[libraryId]/sibling-files`, `library/[libraryId]/aggregated-media` | Liste, Abspiel-Adresse, Verbindungstest |
| Twins (14) | `library/[libraryId]/shadow-twins/` `[sourceId]`, `binary-fragments`, `content`, `curation`, `delete-by-language`, `freshness`, `move-family`, `reconcile`, `reconstruct`, `resolve-binary-url`, `upload-binary`, `upload-cover-image`, `upload-media`, `upsert` | Twin-Datei lesen oder schreiben, Twin-Index in der Datenbank mitführen |
| Artefakte und Zusammenstellungen (11) | `library/[libraryId]/artifacts/batch-resolve`, `artifacts/folder-discovery`, `artifacts/resolve`, `composite-multi`, `composite-transcript`, `composite-transformations`, `markdown/split-pages`, `pdf/split-pages-to-images`, `item-annotations`, `metadata/template/run`, `secretary/process-text/job` | Quellen und Ergebnisse im Ordner suchen, zerlegen, ablegen |
| Transkript und Übersetzung (2) | `library/[libraryId]/transcript-correction`, `doc-translations` | Korrektur und Übersetzung in Twin und Index |
| Erfassung (6) | `library/[libraryId]/creation/write-bundle`, `web-source`, `web/[...path]`, `submissions`, `submissions/[id]/analyze`, `media/[...path]` | Ergebnis in den Ordner schreiben; die letzten drei nutzen die Inbox in der Cloud, nicht den Ordner |
| Vorlagen (3) | `templates`, `templates/export`, `templates/import` | Vorlagen-Datei ist maßgeblich, `templates` ihr Index |
| Werkbank (6) | `library/[libraryId]/agent-view/` `bericht`, `kuration`, `scan`, `sitzungen`, `stand`, `themen` | Berichte und Bestandsabgleich im Ordner |
| Veranstaltungen (3) | `library/[libraryId]/events/finalize`, `events/storage-context`, `events/testimonials/[testimonialId]` | Ablage im Ordner |

**(d) Sprachmodell oder Secretary, 22 Routen.** Mit Dateien (12):
`chat/[libraryId]`, `chat/[libraryId]/stream`, `index-status-extended`,
`ingest`, `ingest-markdown`, `upsert-file`, `external/jobs/[jobId]` (Rückruf),
`external/jobs/[jobId]/start`, `events/publish-final`,
`transcript-correction/suggest`, `secretary/realtime-session`,
`submissions/[id]/promote`. Bei `chat/[libraryId]/stream` führt der Weg zum
Speicher nur über einen Import in `src/lib/secretary/client.ts`; ob die Route
Dateien liest, ist **ungeprüft** (vermutlich nicht). Ohne Dateien (10): die
übrigen `secretary/**`-Routen, `chat/[libraryId]/adhoc`,
`stream-ingest/complete`.

**Allein kann die Web-Instanz eine Büro-Library also bedienen** für Galerie,
Suche, Fragen, Sterne, Mitglieder und Auftragsliste (Gruppe a, Inbox).
**Nicht** für Archiv mit Vorschau, Twins, Erschließen, Vorlagen und das
Speichern von Einstellungen mit Library-Datei.

## 3. Die schwierigen Stellen

### 3.1 Gruppe (c): Datei und Datenbank in einem Schritt

Diese Routen lesen eine Datei, rechnen daraus etwas und schreiben Datei
**und** Index, mit mehreren Repo-Aufrufen dazwischen. Teilen lassen sie sich
nicht; der Helfer müsste sie **ganz** ausführen und nur die Datenbank-Aufrufe
an die Web-Instanz schicken.

Betroffene Repos (in wie vielen der 84 Routen aus c und d erreichbar):
`storage-connections-repo` 74 (über `getServerProvider`), `shadow-twin-repo`
41, Index (`vector-repo`, `vector-search-filter`, `chunk-publication-status`)
je 20, Sterne und Notizen je 20, Auftragsliste
(`external-jobs-fair-share-queries` 14, `-wartung-repo` 8,
`worker-herzschlag-repo` 8), `erschliessung-verbrauch-repo` 13,
`shadow-twin-index-vermerk` und `index-dokumente-repo` je 10, Vorlagen 7.

### 3.2 Job-Worker (`src/lib/external-jobs/**`)

So läuft ein Auftrag heute:

1. Der Worker startet mit dem Server (`src/instrumentation.ts:26`) und holt
   sich einen Auftrag aus der Datenbank, atomar über `claimNextQueuedJob`
   (`src/lib/external-jobs-repository.ts:716`), gefiltert nach Pool
   (`JOBS_WORKER_POOL_ID`, `src/lib/env.ts:111`).
2. Er ruft die eigene Route `/api/external/jobs/[jobId]/start` auf
   (`src/lib/external-jobs-worker.ts:252`). Sie liest die Quelle, ruft den
   Secretary und führt die Phasen aus (34 Repo-Module erreichbar).
3. Der Secretary meldet sich per Rückruf an `/api/external/jobs/[jobId]`
   (26 Repo-Module). Ist die App nicht erreichbar, holt sie das Ergebnis selbst
   (SSE) und reicht es an die eigene Rückruf-Route weiter
   (`src/lib/external-jobs/offline-callback.ts`).

- **Lokal beim Helfer:** Worker, Start- und Rückruf-Route (alle drei fassen
  Dateien an); Rückruf über den Offline-Weg, weil der Secretary den Rechner im
  Büro nicht erreicht. Live-Meldungen (`external/jobs/stream`, Ereignisbus im
  Prozess) sieht dann nur die App, die den Auftrag bearbeitet.
- **An die Web-Instanz:** Auftrag holen (atomar), Herzschlag, Fortschritt und
  Protokoll (42 Methoden im Job-Repo), Twin-Index, Index mit Vektoren (2048
  Zahlen je Abschnitt), Transkript-Abschnitte, Verbrauch. Datenmenge beim
  Index-Aufbau über Terabytes: **nicht gemessen**.
- **Pool:** heute eine Umgebungsvariable je Installation. Für „Auftrag nur an
  Rechner mit passendem Modell“ (Zielbild §4) fehlt eine Fähigkeit am Auftrag.
- **Secretary-Schlüssel:** Der Worker nimmt ihn aus Umgebung oder
  Library-Einstellungen (`src/lib/external-jobs/secretary-url.ts:139`); im
  Büro-Mode soll er bei der Web-Instanz bleiben. Vorbild: kurzlebige Tickets
  (`src/lib/secretary/realtime-ticket.ts`), bisher nur fürs Live-Diktat. Ob
  der Secretary Tickets für Aufträge annimmt, ist **ungeprüft**; sonst liefen
  große Audio- und Videodateien über die Web-Instanz.

### 3.3 Formen, die sich nicht über eine Verbindung schicken lassen

| Stelle | Form | Folge |
|---|---|---|
| `doc-meta-repo.ts` (4 Funktionen), `vector-repo.ts` (6) | `filter: Record<string, unknown>` mit MongoDB-Operatoren, gebaut in `src/lib/chat/` | Lässt sich als JSON schicken, aber die Web-Instanz würde fremde Abfragen ausführen. Muss vor einer Fern-Umsetzung zu einer eigenen Filter-Beschreibung werden (Entscheid in P6, Plan `library-lebenszyklus` §11.3). |
| `getCollectionNameForLibrary`, `libraryKey` | Sammlungsname als Schlüssel | Gehört zur Datenbank der Web-Instanz, nicht zur App; P6 entscheidet. |
| `getDocMetaCollection`, `getShadowTwinCollection`, `getCollectionOnly`, `getLibrariesCollection`, `getSubmissionsCollection` | gibt eine MongoDB-Sammlung heraus | Nur von Wartungs-Werkzeugen benutzt (`storage-remap/**`, `thumbnail-repair-service`, `library-aufschluesseln`, `db/queries-repo`). `db/queries-repo` gehört zu einer Desktop-Domäne und muss umgestellt werden. |
| `bestand-zaehlen.ts:39` | gibt eine Aggregations-Pipeline heraus | MongoDB-Form an der Grenze; nur Server-Betrieb. |
| `StorageProvider` | `Blob`, `File` an `getBinary` und `uploadFile` | Betrifft nur den Helfer selbst, nicht die Datenbank-Verbindung. |

Rückruf-Funktionen, Cursor oder Sitzungsobjekte in Repo-Schnittstellen: keine
gefunden (Suche in `src/lib/repositories/*.ts`).

## 4. Speicher

- **Heute:** Eine Library hat einen Typ und einen Pfad (`src/types/library.ts:465`).
  Bei Typ `local` baut der Server einen `FileSystemProvider(library.path)`
  (`src/lib/storage/storage-factory.ts:793`), die Oberfläche geht über
  `/api/storage/filesystem`. Beides liest den Datenträger **des Rechners, auf
  dem der Server läuft**.
- **Büro-Library an der Web-Instanz:** Der Pfad zeigt auf ein Laufwerk, das es
  dort nicht gibt. Der Provider meldet laut „Storage path … does not exist“
  (`src/lib/storage/filesystem-provider.ts:281`). Das ist richtig (kein stiller
  Ersatz), aber es bricht:
  - Vorschau, Dateiliste, Twins öffnen an der Web-Instanz (Gruppe c).
  - Originale in der öffentlichen Galerie (`storage/streaming-url`,
    `shadow-twins/resolve-binary-url`); Titelbilder in der Cloud-Ablage gehen.
  - Die Brücke: 45 Dateien unter `src/lib/mcp/` holen den Speicher über
    `requireProvider` (`src/lib/mcp/tool-shared.ts:59`).
  - Einstellungen, an der Web-Instanz gespeichert: Die Library-Datei wird
    nicht geschrieben; `libraryDateiNachSpeichern` meldet das nur als Warnung
    (`src/lib/library/library-datei-nachziehen.ts:46`). Der Helfer müsste den
    Abstand nachziehen (`pruefeLibraryDatei`).
- **Ein Pfad für alle Rechner trägt nicht:** `library.path` liegt in der
  gemeinsamen Datenbank, das NAS ist aber je Rechner anders eingebunden
  (Laufwerksbuchstabe, Netzpfad, Mac). Der Pfad gehört an den Rechner. Ob die
  Datei-Kennungen dabei gleich bleiben, ist Z2.
- **Typ `local` heißt „beim Server“.** Es fehlt die Aussage „Dateien nur bei
  den Helfern“, damit die Web-Instanz Dateifunktionen gar nicht erst anbietet.

## 5. Anmeldung (nur eingeordnet)

- **Heute:** `KS_AUTH_MODE` ist `clerk` oder `lokal`, **je Installation**
  (`src/lib/auth/mode.ts`). Alle Routen außer `/api/mcp/*`, Besucher-Routen
  und Prüfläufen verlangen eine Clerk-Sitzung (`src/middleware.ts:245–275`).
  Die heutige Desktop-App läuft im Modus `clerk` mit eigener Datenbank-Adresse
  auf dem Gerät (`electron/main.js:88`, `electron/desktop-config.js:41`). Das
  ist Form (a) aus E4 und nicht gewollt.
- **Vorbild Brücke:** Konto-Schlüssel sind signiert, je Gerät benannt, einzeln
  widerrufbar; gespeichert wird nur ihr Prüfwert
  (`src/lib/mcp/account-key-service.ts`). Die Desktop-Erweiterung legt einen
  Schlüssel an und baut ihn in einem Schritt ein, ohne dass die Person ihn
  sieht (damals `src/app/api/account/mcp-extension/route.ts`, seit 31.12.2026 `mcp-plugin`).
- **Einordnung:** einmal im Fenster der Web-Instanz anmelden (Clerk), dann
  bekommt das Gerät einen eigenen Schlüssel mit neuem Umfang (heute `voll`,
  `belege`, `src/lib/mcp/key-umfang.ts:21`) im Schlüsselbund des
  Betriebssystems. Offene Kante wie bei der Brücke (ADR 0008): Der Schlüssel
  trägt alle Rechte seines Kontos.
- **Lokale und verbundene Libraries in einer App** passen nicht zu einem
  Anmelde-Modus je Installation. Das betrifft O4.

## 6. Drei Wege im Vergleich

| | (i) Oberfläche ruft die Web-Instanz direkt | (ii) dritte Umsetzung hinter den Repos | (iii) MCP-Brücke als Schnittstelle |
|---|---|---|---|
| **Gedanke** | Datenbank-Dinge über die Routen der Web-Instanz, Dateien und Modelle über den lokalen Prozess | Die App führt alle Routen selbst aus; die Repos schicken ihre Aufrufe an die Web-Instanz | Der Helfer spricht über die Werkzeuge der Brücke mit der Web-Instanz |
| **Schon da** | 95 Routen der Gruppe (a); Freigabe für fremde Herkunft bei Lese-Routen (Embed) | Naht geschlossen (`mongo-naht.test.ts`), Wahlstelle `src/lib/db/umsetzung.ts`, Schnittstellen-Muster `*-speicher.ts` (3 Domänen), Vertrags-Tests für beide Treiber | Anmeldung je Gerät, Widerruf, Protokoll; 116 Werkzeuge |
| **Fehlt** | Gruppe (c) und (d) lassen sich nicht teilen: die Routen bräuchten im lokalen Prozess wieder die Datenbank, also doch (ii). Dazu 265 `fetch('/api/…')`-Stellen in 124 Dateien, die je Aufruf den richtigen Empfänger wählen müssten; die Oberfläche wüsste dann, wo Daten liegen (gegen `storage-abstraction`) | Wahl **je Library**; Schnittstellen für die Domänen ab P2; eine Fern-Route an der Web-Instanz, die je Aufruf Rechte prüft; Filter-Form statt MongoDB-Filter; Worker mit Pool je Rechner und Secretary-Tickets; Pfad je Rechner | Die Werkzeuge laufen **auf der Web-Instanz** und holen dort den Speicher (Abschnitt 4): genau das, was im Büro-Mode fehlt. Sie arbeiten auf Ebene „Anwendungsfall“, nicht „Repo“, verlangen Begründung und Bestätigung und haben eine Grenze von 60 Sekunden |
| **Umfang** | 1–2 Wellen für die Lese-Seite, danach Stillstand bei Archiv und Erschließen | knapp 290 Funktionen (Index 86, Jobs 52, Twins 37, Libraries 37, Chats/Antworten 29, Sterne/Notizen/Assistent 24, Vorlagen/Modelle/Verbrauch 21; dazu Mitglieder 33 als Rechteprüfung an der Web-Instanz); 5–6 Wellen nach P6 | nicht sinnvoll als Ganzes; die Anmeldung als Baustein in (ii): eine Welle |
| **Größtes Risiko** | trägt nur das Stöbern; zwei Wege für dieselbe Oberfläche | Viele kleine Aufrufe je Arbeitsschritt (Antwortzeit, nicht gemessen) und eine breite Schreib-Schnittstelle, die jede Zeile auf Rechte prüfen muss | falsche Richtung; doppelte Logik |

**Empfehlung: Weg (ii), mit der Anmeldung aus (iii).** Er hält die Oberfläche
unverändert (sie spricht wie heute mit dem eigenen Prozess), setzt an der
Stelle an, die der Entwurf schon nennt (`umsetzung.ts`), und nutzt die
Vertrags-Tests aus P1–P6 als Prüfung der dritten Umsetzung. Mögliche Folge
von Wellen, alle **nach P6**:

| Welle | Inhalt |
|---|---|
| H0 | Datenort je Library (lokale Datenbank oder Web-Instanz); Wahl in `umsetzung.ts` je Library; Speichertyp „Dateien bei den Helfern“; Pfad je Rechner |
| H1 | Gerät verbinden: Anmeldung im Fenster, Geräte-Schlüssel, Fern-Route an der Web-Instanz mit Rechteprüfung je Aufruf |
| H2 | Lesende Domänen über die Web-Instanz (Index, Twin-Index, Vorlagen, Modelle, Chats, Sterne); Galerie und Fragen im Büro-Mode |
| H3 | Schreibende Domänen (Twins, Index mit Vektoren, Verbrauch, Library-Datei nachziehen) |
| H4 | Aufträge: holen, Herzschlag, Protokoll über die Web-Instanz; Pool je Rechner; Secretary über Tickets oder über die Web-Instanz |
| H5 | Messung: Antwortzeiten der Oberfläche, Index-Aufbau auf einem großen Bestand; danach bündeln, wo es hakt |

## 7. Leitplanken für P2–P6 (ergänzt §11 des Entwurfs)

1. **Keine MongoDB-Form an der Repo-Grenze:** Die zehn Funktionen mit
   `filter: Record<string, unknown>` (`doc-meta-repo.ts`, `vector-repo.ts`)
   bekommen in P6 eine eigene Filter-Beschreibung, nicht nur eine
   SQL-Übersetzung.
2. **Wahl je Library offenhalten:** heute ein Schalter je Installation
   (`KS_DB_MODE`, `src/lib/db/umsetzung.ts:17`); später muss eine Wahl je
   Library ohne Umbau der Repos gehen.
3. **Kein neuer Sammlungs-Ausgang** (`get…Collection`); `db/queries-repo` nutzt
   `getCollectionOnly` und sollte in P3 davon wegkommen.

## 8. Ungeprüft

- Antwortzeiten, wenn jeder Repo-Aufruf übers Netz geht; Repo-Aufrufe je Route.
- Datenmenge und Dauer beim Index-Aufbau mit Vektoren über die Web-Instanz.
- Ob `chat/[libraryId]/stream` Dateien liest; ob der Secretary Tickets für
  Aufträge annimmt.
- Ob Clerk-Sitzungen aus einem App-Fenster für Aufrufe des lokalen Prozesses
  taugen (bekannte Falle: kurzlebige Sitzungs-Token).
- Gleiche Datei-Kennungen auf dem NAS je Rechner (Z2).

## 9. Fragen an den Owner

1. **Weg (ii) als Richtung?** Die Desktop-App führt alle Routen selbst aus
   und schickt nur Datenbank-Aufrufe an die Web-Instanz. Oder soll die
   Web-Instanz Dateien doch selbst erreichen dürfen (etwa über eine
   Nextcloud vor dem NAS)? Dann entfiele der Helfer für Dateien weitgehend.
2. **Secretary im Büro-Mode:** Darf der Helfer große Dateien direkt an den
   Secretary schicken (Ticket von der Web-Instanz), oder muss alles über die
   Web-Instanz laufen?
3. **Öffentliche Galerie einer Büro-Library:** Reicht es, dass Besucher nur
   Text und Bilder aus der Cloud-Ablage sehen, aber keine Originale?
4. **Geräte-Schlüssel:** Ist ein Schlüssel mit allen Rechten des Kontos für
   die erste Fassung tragbar, oder sollen Geräte-Schlüssel von Anfang an nur
   für bestimmte Libraries gelten?
5. **Reihenfolge:** H0–H5 erst nach P6, oder H0 (Datenort je Library) schon
   in O3/O4 mitnehmen, damit O4 nicht als „Moduswechsel mit Neustart“ gebaut
   wird?

### Antworten (Owner, 07.12.2026)

- **Zu 1: Weg (ii).** Die App führt alle Routen selbst aus und schickt nur
  die Datenbank-Aufrufe an die Web-Instanz. E4 ist damit in der dritten Form
  (c) entschieden.
- **Zu 4: eigener Geräte-Schlüssel je Gerät,** einzeln widerrufbar, getrennt
  vom MCP-Konto-Schlüssel (kein neuer Umfang an `key-umfang.ts`, sondern
  ein eigener Mechanismus). Er darf, was die Person darf, nicht mehr; die
  Web-Instanz prüft die Rechte bei jedem Aufruf neu. Die Beschränkung auf
  einzelne Libraries kommt später. Gebaut in O4: `src/lib/geraete/**`,
  Tabelle `geraete_schluessel`, Fern-Route `POST /api/geraete/fern`; die
  MCP-Werkzeuge nehmen den Geräte-Schlüssel nicht an.
- **Zu 5: H0 und H1 in O4.** O4 heißt „Mit einer Web-Instanz verbinden“,
  ohne Neustart und ohne Moduswechsel; gebaut am 07.12.2026 (Datenort je
  Library als Gerüst, Geräte-Schlüssel, Verbinden, Liste der Libraries der
  Web-Instanz). Lesen über die Web-Instanz folgt mit H2.
- **Zu 2 und 3:** offen.
