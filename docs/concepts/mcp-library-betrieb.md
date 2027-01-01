# Library-Betrieb über die MCP-Brücke

Stand 08.10.2026, Werkzeugsatz **2.45.0** (2.42.0 Welle B, 2.43.0 Welle E, 2.44.0 Welle G aus dem Veranstaltungs-Plan, 2.45.0 Library-Anlage, siehe unten; das Drehbuch ist der Skill `veranstaltung-aufbereiten`). Gebaut nach
[`docs/plans/geplant/bruecke-library-betrieb.plan.md`](../plans/geplant/bruecke-library-betrieb.plan.md)
(Wellen A, C, D, F). Die Brücke war bis 2.37.0 eine Archiv-Brücke: sie
pflegte Twins, Berichte und Website-Seiten. Seit 2.41.0 kann sie eine Library
auch **betreiben**: Bestand sehen, Läufe bilanzieren, Index nachziehen,
Konfiguration setzen, Antworten messen. Jedes Werkzeug ruft dieselbe
Funktion wie das UI (ADR 0007), keine zweite Logik.

## Die Werkzeuge je Use Case

| Use Case | Werkzeug | Liest/Schreibt | Dieselbe Funktion wie |
|---|---|---|---|
| **4 Bestand prüfen** | `dokumente_auflisten` | liest | Galerie-Route (`api/chat/[libraryId]/docs`): Typ-Scope, Facettenfilter, Suche (`docs-suchfilter.ts`), Galerie-Sortierung |
| | `bestand_pruefen` | liest | Regeln in `bestand-pruefung.ts`: doppelte Kennung (`kennungsfeld`), Werte außerhalb des Facetten-Wörterbuchs, fehlende Pflichtfelder des Typs (Registry), Twin-/test-Ordner (Quellordner des Twins) |
| **5 Läufe bilanzieren** | `batch_bilanz` | liest | `ExternalJobsRepository`, Fehlerdetails aus dem Job-Trace (`job-fehler-details.ts`), Deutung (`fehler-deutung.ts`) |
| | `batch_neustart` | schreibt | Neustart-Knopf im Job-Monitor (`start-batch`): `requeueForRestart` + Worker-Tick |
| **3 Index nachziehen** | `index_aktualisieren` | schreibt | Pipeline-Route, nur Phase 3: `enqueue-ingest-job.ts`, Start-Route-Pfad `runIngestOnly`; Zaun `batch-zaun.ts` wie der Batch-Dialog |
| | `index_entfernen` | schreibt | `depubliziereQuelle` (Stapel) |
| | `verwaisten_twin_loeschen` | löscht | `loescheVerwaistenTwin` (eine sourceId, Quelle fehlt im Speicher) |
| | `dokument_felder_setzen` | schreibt | zusätzlich `patchChunkFelder`: Chunks tragen dieselben Felder wie das Meta-Dokument |
| **1 Konfigurieren** | `konfiguration_lesen` | liest | `config.chat` je Bereich; Veröffentlichung wie `veroeffentlichung_lesen`; seit 2.108.0 Bereich `modelle` (Transformation `secretaryService.llmModel`, Chat `chat.models.chat`, Stand zur KS-Liste aus `llm-models/modell-verwendung.ts`) |
| | `konfiguration_setzen` | schreibt | `chat-config-validation.ts` — dasselbe Zod-Schema wie das Settings-Formular, inkl. Platzhalter-Querprüfung; nutzt auch die PATCH-Route. Seit 2.108.0 `modelle` (Owner 03.12.2026, `konfiguration-modelle.ts`): nur IDs aktiver Modelle der KS-Liste, `""` entfernt das Feld; übrige Felder von `secretaryService` (auch `apiKey`) und `chat.models` (Embeddings, Temperatur) bleiben; nur Owner. Seit 2.109.0 Fassungen je Oberflächensprache (ADR 0014): `chat.localized`, `localized` an Facetten, Wörterbuch-Werten und `bezeichnungen` |
| | `bibliothek_texte_uebersetzen` | schreibt, Sprachmodell | seit 2.109.0 (ADR 0014): übersetzt alle Besucher-Texte einer Library in die Oberflächensprachen und speichert sie als Fassungen; vorhandene bleiben ohne `ueberschreiben`, `probelauf` listet nur; ein Speichern am Ende nach derselben Prüfung wie Formular und Brücke; nur Owner |
| **2 Messen** | `frage_stellen` | schreibt Query-Log | Stream-Route: `bruecke-frage.ts` (Filter, Retriever-Entscheidung, Regeln, Nachprüfung, Cache-Hash) |
| | `golden_set_fahren` | schreibt (Job) | `golden-set/lauf.ts` — derselbe Kern wie `scripts/golden-set-run.ts`; Phase `phase-golden-set.ts` |
| | `frage_log_lesen` | liest | `getQueryLogById` |
| **2a Antworten verwalten** | `fragen_log` | liest | Verwaltungssicht wie der Reiter „Fragen & Antworten": `queries-verwaltung.ts` (Hash-Gruppen), `cache-aktualitaet.ts` (Hash gegen heutige Regeln, Facetten, Dokumentzahl) |
| | `antworten_verwerfen` | schreibt | `verwerfeAntworten`: setzt `cacheInvalidatedAt`, löscht nichts; dieselbe Route wie der Knopf (`queries/invalidate`) |
| **2b Verbrauch messen** | `verbrauch_messwerte_lesen` | liest | `secretary/metrics.ts` ruft `GET /api/metrics` des Secretary; Grundlage sind die Kennungen aus `secretary/korrelation.ts` (Library, Job, Quelldatei) an jedem Aufruf der Erschließung. Speichert nichts, schätzt nichts |
| **2c Verbrauch lesen** | `erschliessung_verbrauch_lesen` | liest | `repositories/erschliessung-verbrauch-repo.ts`: was KnowledgeScout je Job und Schritt aus dem Block `usage` des Secretary abgelegt hat (`verbrauch/erschliessung-erfassen.ts`). Aufrufe ohne Block stehen als „ohne Angabe“ da. Seit 2.100.0 zeigt es hochgerechnete Einträge mit dem Block `hochrechnung` und nennt `summen` getrennt (gemessen, hochgerechnet, gemessener Anteil). Seit 2.103.0 nennt es die Energie in Wh als obere Grenze (`verbrauch/energie.ts`): `summe.energieWh`, in `summen` `gemessenEnergieWh`, `hochgerechnetEnergieWh`, `zusammenUngefaehrEnergieWh`, `energieUnvollstaendig` |
| **2d Altbestand nachtragen** | `verbrauch_nachtragen` | schreibt (nur Owner, `vorschau` ist Vorgabe) | Modus `messwerte`: `verbrauch/nachtrag-messwerte-lauf.ts` blättert durch `GET /api/metrics` und legt Einträge mit Job-Kennung als `gemessen` ab (Schritt aus dem Prozessor, `nachtrag-messwerte.ts`). Modus `hochrechnen`: `verbrauch/hochrechnung-lauf.ts` bildet Preise je Einheit aus den gemessenen Läufen aller Libraries (`einheitspreise.ts`), zählt den Bestand ohne Dateiinhalte (`repositories/bestand-zaehlen.ts`) und schreibt Posten mit `herkunft: hochgerechnet` (`erschliessung-hochrechnung-repo.ts`). Ein neuer Lauf ersetzt die Schätzung des vorigen, nie Gemessenes; laufende Jobs werden nie geschätzt. Seit 2.103.0 trägt jeder Posten `energieWh` (Seiten und Sekunden aus der Menge, sonst Energie je Einheit aus derselben Stichprobe wie der Preis), die Antwort `schaetzungEnergieWh`. Seit 2.107.0 wird die Dauer einer Aufnahme ohne gespeicherte Dauer aus der Länge des Transkripts geschätzt (`verbrauch/aufnahmedauer.ts`: Zeichen mal `sekundenJeZeichen` der Stichprobe); der Posten trägt `mengeAus: "transkriptlaenge"`, die Antwort `bestand.dauerAusTranskript` und `sekundenJeZeichen`; geht es nicht, bleibt die Aufnahme je Dokument mit Grund in `rueckfall` |

## Regeln, die alle Werkzeuge einhalten

- **Schreibende Werkzeuge nur nach Bestätigung**, mit `begruendung` im
  Aktions-Protokoll (`protokoll.ts`).
- **Stapelgrenze 30** (sourceIds), Ordner-Stapel bis 200; **Fehler je Zeile**
  statt Abbruch.
- **Kein stiller Default**: `bestand_pruefen` nennt Regeln, die nicht laufen
  konnten (kein `kennungsfeld`, kein Wörterbuch, Pfad nicht auflösbar);
  `konfiguration_setzen` weist Infrastruktur-Schlüssel (Embeddings, Vektor-Store,
  Modelle) laut ab; `batch_bilanz` wirft bei unbekanntem Job-Status.
- **Zaun** (Owner 08.10.): Twin-Ordner `_…` und `test/` betritt ein Stapel nie —
  Batch-Dialog „Verzeichnis verarbeiten" und `index_aktualisieren` nutzen
  dieselbe Funktion, unabhängig von der Filesystem-Persistierung.
- **60-Sekunden-Grenze der Brücke**: alles mit mehr als einem Modellaufruf
  läuft als Job (`golden_set_fahren`); `frage_stellen` ist eine Frage und
  bleibt synchron.
- **Modell aus der Library**, nicht aus dem Aufruf (Owner-Entscheid
  28.08.2026): `chat.models.chat`, ohne dieses das Standard-Modell der App;
  die Antwort nennt `modellHerkunft`. Ein abgeschaltetes Library-Modell ist
  ein Fehler mit den wählbaren Modellen (seit 2.112.2, vorher immer das
  Standard-Modell).

## Der Ablauf nach dem Live-Test 07./08.10.

1. `bestand_pruefen` mit `kennungsfeld` (z. B. `massnahme_nr`) → Doppelgänger
   und Twin-/test-Einträge → `index_entfernen` mit den sourceIds.
2. `konfiguration_lesen` (facetten, antwortregeln) → Wörterbuch ergänzen,
   Regeln setzen → `konfiguration_setzen`; die Platzhalter-Prüfung weist
   Tippfehler ab, bevor der Chat sie sieht.
3. `golden_set_fahren` mit `baseline: true` (Vorher-Wert), dann ohne
   (Nachher-Wert); Bericht neben der Set-Datei, Einzelfragen über
   `frage_log_lesen`.
4. Nach neuer Facette: `index_aktualisieren` (ordner + rekursiv), dann
   `batch_bilanz`; Fehlergruppen gezielt mit `batch_neustart` (jobIds).

## Was absichtlich fehlt

- Rechte und Scopes des Konto-Schlüssels (offene Kante aus ADR 0008): die
  neuen Werkzeuge schreiben mit den vollen Rechten des Besitzers.
  **Seit 2.131.0 (BR1)** prüft die Brücke die Rechte der Person je Werkzeug,
  siehe Nachtrag unten; **seit 2.139.0 (BR2)** trägt der Schlüssel
  Aufgabenbereiche (Nachtrag unten), seit BR3 in „Mein Zugang“ wählbar;
  **seit 2.141.0 (BR6)** hat die Stufe `einrichten` auch die Prozessbegleitung
  (Nachtrag unten).
- Automatische Bereinigung: `bestand_pruefen` meldet, der Mensch entscheidet.
- Veröffentlichung setzen über `konfiguration_setzen`: bleibt bei
  `veroeffentlichung_setzen` (eigene Validierung, eigene Außenwirkung).
- Ein Live-Nachweis gegen eine echte Library — der Code ist mit Unit-Tests
  belegt, der Lauf über die Brücke steht aus (siehe Plan, Stand 08.10.).

## Nachtrag Welle B (2.42.0): zwei Wege der Audio-Erschliessung

Owner 08.10.: Beim Analysieren von Audio soll unterscheidbar sein, ob mit
Sprechererkennung gearbeitet wird oder ganz ohne, und im zweiten Fall das
Transkript danach von Hand geprüft wird. `quelle_erschliessen` nimmt dafür
`sprecherErkennung` (true, false, weglassen = Library-Voreinstellung), `kontext`
und `begriffe` (P3a) und nennt je Audio-Quelle den Weg, seine Herkunft
(aufruf, library, standard) und den nächsten Schritt; `wege` zählt den Stapel.
Beide Wege enden im Reiter „Korrektur" der KS-Oberfläche: einmal Sprecher und
Namen bestätigen, einmal Hörfehler von Hand prüfen. `job_status` zeigt den
Audio-Kontext am Job.

**Nachtrag 30.11.2026 (2.99.0):** Den Weg mit Sprechererkennung gibt es nicht
mehr; der Secretary hat die Route dafür entfernt. Der Parameter
`sprecherErkennung` ist aus `quelle_erschliessen`, `webseite_erschliessen` und
`playlist_erschliessen` gestrichen (ein Aufruf damit ist ein Schemafehler),
`wege` sowie `weg` und `herkunft` in `transkription` entfallen. Audio läuft
immer als Standard-Transkription mit `kontext` und `begriffe`; Sprecher
werden im Reiter „Korrektur" zugeordnet. Transkripte mit Sprechern bleiben
unverändert. P6 (`folienAlsTabelle`, `anhangInSuche`) gilt in
`quelle_erschliessen` und `transformation_starten`; nur explizite Booleans
landen im Job (`transform-optionen.ts`), fehlende Werte entscheidet sichtbar
die Library-Voreinstellung.

## Nachtrag Welle E (2.43.0): Einheiten bilden, Abhängige finden

Owner 08.10.: Die Abhängigkeit Sammeldatei → Quellen steht im Twin-Dokument
(`compositeSources`), geschrieben vom Transformations-Job beim Auflösen der
`_source_files` (Loader, beide Pfade). Damit ist „welche Sammeldateien
enthalten diese Quelle?" eine indizierte Mongo-Abfrage statt ein Vollscan.
`sammeldatei_anlegen` geht den Weg des Knopfs „Sammel-Transkript"
(`buildCompositeReference`), prüft Existenz und Transkript jeder Quelle und
überschreibt nichts; `sammeldatei_pruefen` nutzt den Nur-Prüfen-Modus des
Resolvers; `abhaengige_dokumente` liefert je Sammeldatei Vorlage, Sprache und
den Befund überholt (Transformation älter als `revised_at` der Quelle,
dieselbe Regel wie der Badge im Reiter „Korrektur"). Beide Korrektur-Wege
(Reiter, Route, `transkript_korrigieren`) und die Arbeitsliste von
`korrekturen_lesen` nennen die abhängigen Sammeldateien. Sammeldateien, die
vor Welle E zuletzt transformiert wurden, tragen das Feld erst nach dem
nächsten Lauf; für den Prüffall einmal `transformation_starten` erzwingen.

## Nachtrag Wellen G und H (2.44.0): Artefakte lesen, Drehbuch

`artefakt_lesen` liefert Transkript oder Transformation einer Quelle aus
MongoDB ohne Spiegel, Body ohne Frontmatter, auf `maxZeichen` gekürzt, mit
Übersicht der vorhandenen Artefakte. Damit kann ein Agent die Zuordnung der
Einheiten aus den Transkriptanfängen vorschlagen. Der Skill
`veranstaltung-aufbereiten` (`.claude/skills/`) ist das Drehbuch über alle
Werkzeuge: sieben Stationen plus Nachziehen, drei Rückfragen an den Menschen
und der Haltepunkt in Station 4, an dem der Mensch das Transkript im Reiter
„Korrektur" prüft.

## Nachtrag 2.55.0: Rückfragen statt halb eingerichteter Libraries (C3)

`bibliothek_anlegen` prüft den Entwurf gegen den Entscheidungskatalog
(`src/lib/library-setup/`, eine Quelle für App-Wizard, Brücke und Settings).
Fehlen Pflicht- oder empfohlene Entscheidungen, legt es **nichts** an und
antwortet mit `angelegt: false`, `einrichtung` („n von m") und
`offeneEntscheidungen` (Schlüssel, Gewicht, Frage, Optionen, Vorgabe,
Antwortweg). Der Agent fragt den Menschen und ruft erneut auf — mit
`entscheidungen` (`{ facetten: "standard", graph: false, … }`) und/oder
`ueberspringen` (nur empfohlene; dann gilt die Vorgabe). `vorlageVon`
beantwortet, was die Vorlage trägt. MCP-Elicitation bleibt eine spätere
Verschönerung (Owner-Entscheid E7).

| Werkzeug | Liest/Schreibt | Dieselbe Funktion wie |
|---|---|---|
| `bibliothek_pruefen` | liest | Einrichtungs-Anzeige der Settings: `pruefeEinrichtung` für eine bestehende Library, dieselbe Fragenliste wie die Rückfragen |

## Nachtrag 2.54.0: Speicher-Verbindungen (Plan speicher-verbindungen-und-library-anlage, A3)

Zugangsdaten gehören seit Teil A der Person: eine Verbindung (Nextcloud,
OneDrive) liegt verschlüsselt am Konto, die Library zeigt mit
`storageConnectionId` darauf. Die Brücke kann Verbindungen sehen, testen und
zuweisen, aber **nicht anlegen** — dafür braucht es ein Geheimnis
(App-Passwort, Client-Secret, Microsoft-Anmeldung), und Geheimnisse gehen nie
über die Brücke. Anlegen bleibt die Konto-Seite `/settings/account/storage-connections`.

| Werkzeug | Liest/Schreibt | Dieselbe Funktion wie |
|---|---|---|
| `speicher_verbindungen_auflisten` | liest | Liste der Konto-Seite: Id, Bezeichnung, Typ, letzter Test, Nextcloud-URL/-Benutzer, Geheimnis hinterlegt ja/nein, OneDrive angemeldet, Libraries darauf (`speicher-verbindung-wahl.ts`) |
| `speicher_verbindung_testen` | speichert nur das Testergebnis | Knopf „Testen" der Konto-Seite (`testStorageConnection`) |
| `speicher_verbindung_zuweisen` | schreibt (nur Owner) | Archive · 1 Quelle → Verbindung wählen; Typ muss passen, optional neues Verzeichnis, Antwort vorher/nachher |

Eine Verbindung nennt der Agent per Id oder Bezeichnung; mehrdeutige oder
unbekannte Angaben scheitern mit der Liste der vorhandenen Verbindungen.

## Nachtrag 2.45.0: Library anlegen, Vorlagen und Quellen übernehmen

Ziel: den Flow „Veranstaltung erfassen" von null an über die Brücke fahren,
Geheimnisse bleiben in der Oberfläche.

| Werkzeug | Liest/Schreibt | Dieselbe Funktion wie |
|---|---|---|
| `bibliothek_anlegen` | schreibt | Anlege-Dialog + Speicher-Schritt (`LibraryService.updateLibrary`, Shadow-Twin v2/Mongo); seit 2.54.0 nennt der Agent die Speicher-Verbindung (`speicherVerbindung`, Id oder Bezeichnung; der Typ folgt aus ihr) plus `verzeichnis`, ohne Verbindung bleibt eine nextcloud-/onedrive-Library „ausstehend" bis `speicher_verbindung_zuweisen`; `vorlageVon` wie der Klon im Anlege-Dialog (eigener Vektor-Index), aber ohne Zugangsdaten, Secretary-Verbindung, Veröffentlichung, Binary-Storage, Agentensicht (`bibliothek-anlegen.ts`) |
| `speicher_pruefen` | liest | Knopf „Verbindung prüfen" ohne Testordner: `validateConfiguration` + Wurzel listen; nennt die Speicher-Verbindung (Id, Bezeichnung, letzter Test, ob ein Geheimnis hinterlegt bzw. OneDrive angemeldet ist), nie Werte |
| `vorlage_uebernehmen` | schreibt | Klon-Kopie der Vorlagen bzw. Import-Knopf; `saveTemplateToMongoDB`/`updateTemplateInMongoDB` hinter dem Konsistenz-Contract |
| `kopieren` | schreibt | Provider-Interface (lesen + hochladen); Twin-Ordner nie, `nurQuellen` mit dem Batch-Zaun |

Antwort auf die offene Frage aus dem Brückentest: **Vorlagen leben je
Library in MongoDB.** Eine Datei in `templates/` wirkt erst nach dem Import;
`vorlagen_auflisten` nennt deshalb je Vorlage den Stand der gleichnamigen
Datei (`neuerAlsMongo`) und Dateien ohne Vorlage (`nurAlsDatei`).

Geändert an bestehenden Werkzeugen: `index_aktualisieren` nimmt per Vorgabe
nur Publiziertes (`nurPublizierte`, Befund T9) und optional eine `vorlage`,
Zeilen tragen den Pfad; `dokumente_auflisten`/`bestand_pruefen` nehmen
`ordner`; `frage_stellen` nimmt die Perspektive der Stream-Adresse, und
Query-Log und Cache-Suche tragen dieselben Werte — vorher schrieb der Log
keine Perspektive, die Suche fragte mit ihr, und ein zweiter Aufruf traf nie.

Kein Fehler, sondern Regel: In einer gemischten Library zeigt die Galerie
ohne Typwahl nur die gemeinsamen Facetten („Typ als Leitfilter",
`facet-scope.ts`). Eine Facette, die nur `session` kennt (z. B. `event`),
erscheint in `dokumente_auflisten` erst mit `detailViewType: "session"`.
Ebenso ist `"undefined"` bei `character`, `accessPerspective` und
`socialContext` ein gültiger Wert („keine Vorgabe"), kein Lesefehler.

## Nachtrag Welle I (2.46.0): Ingest als bewusster Schritt, Text-Feed ehrlich

Owner 11.10.: Der Live-Prüffall der Veranstaltung zeigte, dass
`transformation_starten` IMMER mit ingestierte — die Seite stand in der
Galerie, bevor der Mensch die Transformation gesehen hatte. Seither ist
Ingest nie automatisch: `transformation_starten`, `quelle_erschliessen` (nur
mit Vorlage) und `sammeldatei_anlegen` (mit `transformieren`) nehmen
`ingest`; Weglassen heißt `false`, und die Antwort nennt Wert, Herkunft
(`aufruf` | `vorgabe`) und den nächsten Schritt (`ingest-entscheidung.ts`).
Die Transformation liegt am Twin, der Mensch prüft in der KS-Oberfläche,
`index_aktualisieren` mit den geprüften `sourceIds` (beim ersten Eintrag
`nurPublizierte: false`) bringt die Seite in die Galerie. Die Job-Bauer
(`enqueue-secretary-job`, `enqueue-markdown-job`, `enqueue-document-job`)
kennen keinen Default mehr; `ingest: true` ohne Vorlage ist ein Fehler.
`job_status` zeigt `ingest_rag` dann als übersprungen mit dem Grund
„abgeschaltet (ingest: false)" — der gewollte Zwischenstand, kein Befund.
Kein Sonderfall für `test/`: wer `ingest: true` sagt, hat es so gewollt; der
Zaun bleibt bei den Sammel-Werkzeugen.

Text-Feed (`text-feed.ts`, `text-feed-transport.ts`): Der Template-auf-Text-
Job (Transkript aus MongoDB) wird ab Anlage als `running` mit Schritten
angelegt, damit der Worker ihn während des Feeds nicht claimt. Der Feed läuft
über `node:http` mit einer Zeitgrenze von `EXTERNAL_TEMPLATE_TIMEOUT_MS` plus
zehn Minuten Ingest-Zugabe (das globale `fetch` brach still nach 300 s ab);
ihr Ablauf ist ein Trace-Ereignis `text_feed_timeout` mit Deutung, kein
Status. `failed` setzt der Feed nur noch, wenn die Callback-Route den Job nie
angefasst hat (`setFailedIfUntouched`: Status `running`, kein Schritt über
`pending` hinaus); sonst bleibt der Endstatus bei der Route und der
Feed-Fehler steht als `text_feed_fehler_nach_arbeit` im Trace. Die
Callback-Route selbst bleibt synchron. Der Zwischenzustand „Transformation
ja, Galerie-Eintrag nein" ist über `job_status` (Schritt `ingest_rag`) und
`dokumente_auflisten`/`bestand_pruefen` sichtbar; `abdeckung_lesen` kennt
nur die Archiv-Seite (Twins), nicht den Index.

## Nachtrag Welle I, zweiter Teil (2.46.1): Fehlertexte vollständig, Zaun abgeglichen

Owner 11.10.: Im Prüffall kamen Fehlermeldungen gekürzt an, die Vorschau der
Secretary-Antwort war vom `request`-Echo belegt, und `fehlerDeutung` kannte
nur die fehlende Tonspur. Seither schreibt `template-run.ts` die Meldung des
Secretary ungekürzt (begrenzt wird beim Lesen, 1500 Zeichen), die Vorschau in
`phase-template.ts` kommt ohne Echo (`antwortOhneEcho`), `job-fehler-details.ts`
liefert die jüngsten fünf Fehlerereignisse in zeitlicher Reihenfolge und
liest `error`-Objekte aus `updateStep`, Netzfehler tragen ihre Ursache
(`fetch failed (ECONNREFUSED …)`), und der Secretary-Adapter behält
`error.code`. `fehler-deutung.ts` kennt vier neue Arten: `secretary_abbruch`
(aborted, fetch failed, Zeitlimit: Secretary oder Anbieter, nicht die
Vorlage), `kein_llm_aufruf` (`TEMPLATE_TRANSFORMATION_ERROR` mit 0
LLM-Aufrufen: Secretary-Konfiguration oder Modell), `text_feed_failed` und
`abschluss_verweigert`. `job_status` deutet auch `job.error`, `batch_bilanz`
die ungekürzte Meldung samt Code. Zaun: `bestand_pruefen` nutzt
`istVomBatchAusgeschlossen` aus `batch-zaun.ts` (kennt `tests/`), und der
Ordnerweg (`index_aktualisieren`, `bestand_pruefen`) weist einen Startordner
ab, der selbst Twin- oder Testordner ist; Einzelwerkzeuge bekommen keinen Zaun.

## Nachtrag Welle K, erster Teil (2.48.0): die Brücke zeigt, was der Leser sieht

Owner 12.10.: Welle J brauchte drei Nachzüge, und jeder Befund kam aus dem
Live-Prüffall, weil kein Werkzeug das Meta-Dokument oder die Ereignisse des
Ingests zeigte (Plan §3c). Seither gilt: Eine Welle ist erst abnehmbar, wenn
ihr Prüfkriterium über die Brücke lesbar ist.

| Werkzeug | Liest/Schreibt | Dieselbe Funktion wie |
|---|---|---|
| `dokument_lesen` | liest | `getMetaByFileId` (das Meta-Dokument, das Galerie-Karte und Session-Detail lesen); Mapping in `lesersicht.ts`: Cover, Anhänge als Paare (`attachments_url`/`attachments_names`), `folien { anzahl, mitAdresse, ohneAdresse }`, Galeriebilder, `upsertedAt`, `galerieAdresse` (`/explore/<slug>?doc=<docSlug>`) oder `null` mit Grund |
| `dokumente_auflisten` (`lesersicht: true`) | liest | dieselbe Kurzform je Zeile: `cover`, `anhaenge`, `folienMitAdresse`, `folienAnzahl` |
| `job_status` (`ereignisse`, `befunde`) | liest | `job-ereignisse.ts`: feste Namensliste des Ingest-Spans (`slide_images_resolved/unresolved`, `cover_source`, `attachments_source`, `attachments_links_rewritten`, `extract_only_page_images_*`, `frontmatter_json_list_invalid`), Attribute statt ganzer Trace; `job-befunde.ts`: Klartext aus Schrittdetails und Ereignissen |
| `batch_bilanz` (`zeilen`, `mitBefund`) | liest | je Job `coverQuelle`, `folien { aufgeloest, unaufgeloest }`, `befunde` aus denselben Ereignissen |

Regeln: Der Job-Status bleibt `completed`; ein Befund ist ein Feld, keine
Statusart, und die leere Liste heißt „nichts zu melden". Formen, die nicht
passen (`slides` als JSON-Text im Meta-Dokument, unbekannte
`cover_source`-Herkunft), werden genannt, nicht als leer gezählt.
`frontmatter_json_list_invalid` schreibt der Ingest nur als Log-Phase; die
Ereignisliste nimmt Log-Phasen der Liste mit, wenn kein Trace-Ereignis
gleichen Namens steht (`quelle: log`). Ist-Zustand vor dem Bauen (Lehre aus
Welle J): `scripts/welle-k-ist-zustand-lesen.mjs` liest Index-Job und
Meta-Dokument einer Quelle aus der Prod-DB, nur lesend. Prüffall 12.10. am
Corbo-Index-Job vom 11.10. 22:18 (`2abe2a40…`, vor #376): `slide_images_resolved: 58`,
`cover_source: none` mit Grund, `attachments_source: 1`; das Meta-Dokument
trägt `coverImageUrl: ""`, 58 Folien mit Blob-Adresse, einen Anhang als Paar.
K4 bis K6 (App-Version in `bruecke_info`, Stempel `ingestedWith`/`generated_with`,
drei Zahlen in `twins_pruefen`) folgen im zweiten PR.

## Nachtrag Wunschliste 8, erster Teil (2.49.0): Libraries gehören zu Vorhaben

Owner 13.10.: Zwei Tage Arbeit in einer Library standen in keinem Bericht,
weil aus „Arbeit in Library X" kein Vorhaben ableitbar war (Plan
`docs/plans/dateien-ueber-library-grenzen.plan.md`, W8-4). Seither sagt ein
Vorhaben selbst, welche Libraries zu ihm gehören:

```yaml
libraries: [Dachverband für Soziales – Neuaufbau, 72a883a0-d0d9-45be-8c19-6685c0ad8b95]
```

| Befund | Wo | Bedeutung |
|---|---|---|
| `library_ohne_vorhaben` | Library-Ebene, Akteur Cowork, `info`; `targetId` = Library-Id | eine eigene Library des Users, die kein `BERICHT.md` unter `libraries:` nennt — Arbeit dort erfährt kein Vorhaben |
| `library_unbekannt` | Ordner-Ebene, Akteur Cowork, `info`; ein Sammelbefund je Bericht | ein Wert unter `libraries:`, der weder Id noch Name einer eigenen Library ist — genannt, nicht verschluckt |

Regeln (`libraries-regel.ts`, pur): Ids exakt, Namen getrimmt und ohne
Groß-/Kleinschreibung; die gescannte Archiv-Library zählt nicht als „ohne
Vorhaben"; nur eigene Libraries, keine geteilten. Beide Befunde entstehen nur
im Library-weiten Scan (im Teilbaum fehlen Berichte) und nur in Libraries
mit Archivpflege (`config.agentView.enabled`, derselbe Schalter wie
`stand_setzen`); die Library-Liste kommt als optionaler Port
`listeLibraries` in den Scan. `abdeckung_lesen` nennt je Vorhaben
`libraries` (roh; `null` = Report vor 2.49.0). Darauf bauen die
Skill-Änderungen im Archiv auf (`chat-abschliessen`: leeres `vorhaben:` wird
begründungspflichtig, Arbeit an einer Library ist Arbeit an dem Vorhaben,
das sie nennt).

## Nachtrag Wunschliste 8, zweiter Teil (2.49.1): Quellkennung am Twin

Owner 13.10.: Acht Dateien lagen in zwei Libraries, mit zwei Storage-Ids,
und nichts verband sie (Plan `docs/plans/dateien-ueber-library-grenzen.plan.md`,
W8-1). Seither trägt das Twin-Dokument eine Quellkennung: `sourceContentHash`
(SHA-256 über den Inhalt), `sourceSize`, `sourceHashedAt` (Contract
`shadow-twin-contracts.md` §9). Gerechnet wird sie in der Start-Route aus dem
Blob, der ohnehin zum Secretary geht, am Job gemerkt und beim Abschluss ans
Twin-Dokument geschrieben; das Job-Log nennt `quellkennung_gesetzt`,
`quellkennung_ohne_twin` oder `quellkennung_fehler`. `artefakt_lesen` zeigt
`quellkennung` (`null` = seit 2.49.1 nicht neu erschlossen). Kein
Migrationslauf; alte Bestände bekommen sie bei der nächsten Erschließung oder
über `quelle_suchen nachrechnen: true` (W8-2, folgt). Die Kennung ist
Wiedererkennung über Library-Grenzen, kein Schlüssel: Identität bleibt die
Provider-Id.

## Nachtrag Wunschliste 8, dritter Teil (2.50.0): Quelle über Library-Grenzen finden, Adressen

Owner 13.10.: `quelle_verschwunden` war eine Sackgasse; die acht Dateien des
Anlasses wurden von Hand in einer anderen Library gefunden (Plan
`docs/plans/dateien-ueber-library-grenzen.plan.md`, W8-2 und Abschnitt 6).

| Werkzeug / Feld | Liest/Schreibt | Was |
|---|---|---|
| `quelle_suchen` | liest; `nachrechnen` schreibt die Kennung | eine Quelle in allen eigenen Libraries: Eingabe `hash` \| `dateiname` (+ `groesse`) \| `vonLibraryId` + `sourceId`; Rangfolge `hash` › `name_groesse` › `name`; je Treffer `adresse` `@<slug>/<pfad>`, `imSpeicher`, `erschliessung`; `inhaltVerschieden` für gleichen Namen mit belegt anderem Inhalt |
| `quelle_verschwunden.moeglicherweiseIn` | Scan, nur MongoDB | bis fünf Orte (`libraryName`, `bibliothek` `@<slug>`, `sourceId`, `uebereinstimmung`); `[]` = gesucht, nichts gefunden; Feld fehlt = nicht gesucht |
| `bibliotheken_auflisten` | liest | `slug`, `slugHerkunft` (`gesetzt` \| `veroeffentlicht` \| `abgeleitet`), `slugKonflikt`, `frueherSlugs` |
| `adresse_setzen` | schreibt, nur Owner | Adress-Slug instanzweit eindeutig; der bisher wirksame Slug wandert nach `frueher` |
| Verweis-Audit | Scan | `[[@<slug>/<pfad>]]` wird nur gegen die bekannten Slugs geprüft (unbekannt oder unlesbar = `verweis_tot`); ohne Library-Liste ungeprüft |

Regeln: Die Suche läuft in MongoDB über `{ libraryId, sourceContentHash }`
und `{ libraryId, sourceName }`; Namen werden exakt verglichen. Pfade und
Größen holt erst `quelle_suchen` aus dem Speicher (höchstens 20 Treffer).
`nachrechnen` liest höchstens fünf Treffer bis 50 MB und die gesuchte Quelle,
wenn sie lesbar ist. **Grenze:** Eine verschwundene Quelle von vor 2.49.1
trägt weder Kennung noch Größe, und ihr Inhalt ist nicht mehr lesbar; für sie
bleibt es bei `name`, der Hinweis empfiehlt, die Transkripte beider Seiten mit
`artefakt_lesen` zu vergleichen. Ein abgeleiteter Slug ändert sich mit dem
Namen der Library; stabil wird er mit `adresse_setzen`. Das
Einstellungsformular kennt den Slug nicht; der Server führt `config` beim
Speichern mit dem Bestand zusammen, er bleibt also erhalten.

## Nachtrag 2.51.0 (13.10.2026): Webseite als Quelle

Ein Artikel im Netz mit eingebettetem Audio oder Video wird zur Sammeldatei,
nach demselben Muster wie die Vorträge einer Veranstaltung:

- `webseite_erschliessen` (Brücke) und `POST /api/library/[id]/web-source`
  (Oberfläche) rufen dieselbe Funktion (`src/lib/web-source/webseite-erschliessen.ts`).
- **Seite ohne Sprachmodell lesen** (`page-extract.ts`): Titel, Beschreibung,
  Datum, Autor, Bild aus Open Graph und JSON-LD; Absätze, Zwischenüberschriften
  und Zitate wörtlich aus dem `<article>`-Block (sonst `<main>`, sonst `<body>`),
  samt Vorspann im eigenen `<header>` des Artikels. Kurze Listenpunkte
  (Schlagwort-Listen) und doppelte Absätze fallen weg.
- **Medium über den Secretary**: `POST /api/media/resolve` löst die Seite per
  yt-dlp zur direkten Medienadresse auf (Rai News, YouTube, Vimeo, PeerTube …),
  lädt aber nichts; KnowledgeScout lädt die Datei und legt sie als
  `<Basis> - Audio.mp3` neben die Sammeldatei, das Bild als `<Basis> - Cover.jpg`.
  Drosselt die Quelle einen Abruf am Stück (yt-dlp nennt `http_chunk_size`,
  z. B. YouTube), lädt stattdessen der Secretary über `POST /api/media/download`
  in Teilbereichen; dasselbe gilt als zweiter Versuch, wenn der eigene Abruf
  scheitert. Kennt yt-dlp die Seite nicht, bleibt die von der Seite genannte Adresse,
  wenn sie direkt Audio/Video liefert. Kein Medium = Grund in der Antwort.
- **Nicht `<Basis>.mp3`**: Eine `<Basis>.md` neben `<Basis>.mp3` gilt im
  Twin-System als Transkript des Mediums (Geschwister-Regel im
  `artifact-resolver`), dann übergeht das Extract-Gate die Transkription.
- **Audio und Cover rechnet die Pipeline**: `_media_files` registriert jetzt
  auch Audio/Video als Fragment; der Ingest setzt `audio_url` aus dem
  Audio-Fragment am eigenen Twin (Trace `audio_source`) und das Cover aus
  einem Fragment `… - Cover.*`, `*.cover.*` oder `cover.*` (Trace
  `cover_source: own_fragment`), vor dem Folien-/Flyer-Weg.
- **Vorlage `artikel-de`** (Ereignis-Ansicht, Dokumentart artikel, Facetten wie
  `vortrag-session-de`): Artikel wörtlich, Zusammenfassung nur aus wörtlichen
  Sätzen, Zitate aus dem Interview-Transkript als `> **Name:** Zitat`.
- Ablauf: `webseite_erschliessen` → `job_status` (Transkript) →
  `transformation_starten` mit `artikel-de` und bewusstem `ingest`.
  Live belegt 13.10. am Rai-Beitrag: 7/7 Absätze wörtlich, Audio-Player und
  Cover in der Galerie.

## Nachtrag Wunschliste 8, vierter Teil (2.52.0): Familie an eine andere Library übergeben

Owner 13.10.: Bisher ging eine Übergabe zwangsläufig neben der Brücke, und im
Herkunfts-Archiv blieb ein Loch (Plan `docs/plans/dateien-ueber-library-grenzen.plan.md`,
W8-3). `familie_uebergeben` gibt eine Quelle samt Familie von Library A nach B
und hinterlässt in A eine Verweis-Datei.

| Schritt | Was | Bei Fehler |
|---|---|---|
| Vorbedingungen | verschiedene Libraries, Rechte (seit 2.143.0: mitgestalten in A und B, bei `verwerfen` Owner von A), Quelle keine Datei im Twin-Ordner, Ziel kein Twin-Ordner, kein gleichnamiges Ziel, keine vorhandene Verweis-Datei, höchstens 250 MB | Abbruch, nichts geschrieben |
| `import_herkunft` | Spiegel von A nach MongoDB (wie `moveFamily`) | Abbruch |
| `quelle_kopiert` | Datei A → B, Quellkennung aus demselben Blob | Abbruch |
| `twin_angelegt` | Twin-Dokument in B: Artefakte und Kennung; ohne `checkStand`, `compositeSources`, `binaryFragments` | Kopie in B wird entfernt, A unverändert |
| `segmente_kopiert`, `export_ziel`, `kennung_herkunft`, `verweis_geschrieben`, `herkunft` | Segmente nach B, Spiegel in B, Kennung in A, Verweis in A, dann behalten oder nach „zu klären" | Kette hält an, Schritt steht als `fehler`, `offen` nennt es |

Die Verweis-Datei heißt `Verweis – <Quellname>.md` und trägt flaches
Frontmatter (`type: verweis`, `uebergeben_nach_library`, `uebergeben_nach_pfad`,
`uebergeben_nach_adresse` `@<slug>/<pfad>`, `source_content_hash`,
`generated_by`, `generated_at`) und den Link `[[@<slug>/<pfad>]]`. Der Name
beginnt bewusst nicht mit dem Stamm der Quelle: Solche Markdown-Dateien gelten
als Geschwister-Artefakte und würden beim nächsten Import als Twin eingelesen.
`herkunft` ist Pflicht ohne Vorgabe. Gelöscht wird nie; Vektoren und
Seitenbilder werden nicht kopiert, danach `index_aktualisieren` in B.
`vorschau: true` zeigt den Plan. `type: verweis` gehört zu den Begleittypen
mit Pflichtstempel wie `notiz` und `verlauf`.

## Nachtrag 2.53.0 (13.10.2026): Webseite als Quelle nach dem Cowork-Test

Der erste Lauf über die Brücke (Videoseite, `medienEinbetten: false`) zeigte
drei Lücken, alle behoben:

- **Videos kommen als Tonspur.** Der Secretary zieht bei Videos und Streams
  per ffmpeg nur den Ton heraus (`/api/media/download`, `nur_audio`). Damit
  gelten `kontext` und `begriffe` auch für Videoseiten (`sprecherErkennung`
  gibt es seit 2.99.0 nicht mehr).
  Ist keine Tonspur extrahierbar, weist das Werkzeug diese Optionen ab, bevor
  es etwas schreibt.
- **Kein Rest nach einem Abbruch.** Scheitert ein Aufruf nach dem Hochladen,
  entfernt das Werkzeug die schon geschriebenen Dateien; der
  Transkriptionsjob startet erst, wenn alles liegt.
- **Datum aus dem richtigen Knoten.** Im JSON-LD-`@graph` steht die WebPage
  oft vor dem VideoObject; die Rangfolge geht jetzt nach Typ, dazu
  `video:release_date` und `<time datetime>`.

## Nachtrag 2.61.0 (21.10.2026): Playlist als Quelle, Metadaten aus yt-dlp

Plan `docs/plans/playlist-erschliessen.plan.md` (Anlass: eine Dialogreihe mit
32 Videos als YouTube-Playlist).

- **`playlist_erschliessen`, zwei Modi.** `vorschau` liest nur: die Playlist
  flach über den Secretary (`POST /api/media/playlist`, Welle S dort), je
  Eintrag Position, Titel, Dauer, Adresse, Ordnervorschlag `NN Titel`; nicht
  abrufbare Einträge stehen mit Grund in der Liste. `mitDatum` startet einen
  Lesejob für `JJJJ-MM-TT Titel`. `anlegen` schreibt nach Bestätigung: je
  gewähltem Video (bis 30, mehr ist eine Absage mit Hinweis auf zwei Aufrufe)
  ein Ordner unter der Wurzel und ein Job `web-source`/`erschliessen`, der dort
  den Kern von `webseite_erschliessen` fährt — als Phase in der Start-Route
  (ADR 0001, wie golden-set), weil ein Download bis 15 Minuten dauert. Alle
  Jobs und ihre Transkriptionen tragen dieselbe `batchId` (`batch_bilanz`,
  `batch_neustart`). Vorhandene Ordner werden nicht überschrieben (Befund je
  Zeile), kein Fehler bricht den Stapel ab. Dieselbe Service-Funktion
  (`playlist-erschliessen.ts`) dient einer späteren UI-Route (ADR 0007).
- **Metadaten-Quelle.** Meldet `media/resolve` einen Video-Extractor (youtube,
  vimeo, peertube) und den Block `metadata`, kommen Titel, Beschreibung
  (wörtlich, Absätze an Leerzeilen), Datum (`upload_date`), Kanal, Kapitel
  (Zeitmarken) und Cover (Thumbnail) aus yt-dlp; der HTML-Weg bleibt für
  Presseseiten. Die Antwort nennt `metadatenQuelle: ytdlp | seite` und
  `hinweise` (Upload-Datum ist nicht das Datum des Anlasses; Secretary ohne
  Block; Video ohne Beschreibung). Nichts wird geraten.
- **Ordnernamen vor dem Erschließen.** Die Vorschau ist die Stelle, an der der
  Mensch Auswahl und Namen bestätigt — ein Umbenennen danach setzt
  Twin-Familien auf `twin_stale`.

## Nachtrag 2.62.0 (21.10.2026): Video-Anmeldung am Konto

Owner-Entscheid nach dem Cowork-Test (YouTube-Bot-Sperre): keine Cookie-Datei
auf dem Server, keine Admin-Rechte. Jede Person hinterlegt unter
`Einstellungen → Mein Zugang` ihre im Browser exportierte `cookies.txt`
(eigenes YouTube-Konto); KnowledgeScout speichert sie verschlüsselt wie die
Speicher-Verbindungen und gibt sie bei jedem Medien-Aufrufe an den Secretary
mit (`cookies` im Body, Welle C1 dort). Die Brücke sieht nur den Status
(`video_anmeldung_lesen`): hinterlegt, Domains, gültig bis, abgelaufen. Die
Fehlerdeutung `youtube_anmeldung` zeigt auf die Konto-Einstellung, nicht auf
den Server. Plan `docs/plans/playlist-erschliessen.plan.md`, Abschnitt 8.

## Nachtrag 2.83.0 (24.11.2026): Webseiten erschließen, Welle 1

Plan `docs/plans/webseiten-erschliessen.plan.md`.

- **Der Server lädt, nicht der Agent.** `seite_lesen` (liest nur) gibt eine
  Seite wörtlich als Markdown mit Linkliste zurück, `datei_von_adresse_holen`
  legt verlinkte Dateien in einen Ordner. Beide brauchen beim Agenten weder
  Shell noch Netzzugang.
- **Schutz gegen interne Adressen.** Jeder Abruf im Auftrag von außen läuft
  über `sichererAbruf` (`src/lib/web-source/`): nur öffentliche Adressen auf
  Port 80 und 443, die Namensauflösung der Verbindung selbst geprüft, jede
  Umleitung neu geprüft. Wer ein Werkzeug baut, das eine genannte Adresse
  lädt, nimmt diesen Weg und kein `fetch`.
- **Seiten ohne Fließtext.** `webseite_erschliessen` nimmt sie mit
  `seitenModus: "struktur"` wörtlich; ohne den Modus bleibt die Absage, sie
  nennt ihn.
- **Was fehlt.** Kein JavaScript-Rendering, kein Kartieren ganzer Websites,
  Herkunft einer geholten Datei nur im Aktions-Protokoll, noch nicht am Twin.

## Nachtrag 2.84.0 (24.11.2026): Webseiten erschließen, Welle 2

Plan `docs/plans/webseiten-erschliessen.plan.md`.

- **Eine Liste erlaubter Werte, eine Quelle.** Vorlagen nennen das
  Facetten-Wörterbuch der Library per `<<werte:metaKey>>` oder
  `<<legende:metaKey>>`, statt es abzuschreiben. Der Platzhalter bindet das
  Feld: Die Pipeline verwirft Werte außerhalb des Wörterbuchs und meldet sie
  in `job_status.befunde`.
- **Vorlagen sind über die Brücke les- und schreibbar** (`vorlage_lesen`,
  `vorlage_schreiben`). Seit ADR 0015 schreibt `vorlage_schreiben` erst die
  Datei `templates/<name>.md`, dann die Datenbank; eine im Ordner geänderte
  Datei zieht `verzeichnis_schreiben` (`vorlagen: "nachziehen"`) nach.
- **Was im Ordner liegen muss, ist prüfbar.** `verzeichnis_pruefen` zeigt
  den Stand von Library-Datei, Vorlagen und Twin-Export;
  `verzeichnis_schreiben` stellt ihn her. Nichts wird gelöscht.
  Seit 2.111.0 gehören dazu je Dokument im Index die Embedding-Datei im
  Twin-Ordner (`embeddings`) und der Veröffentlichungsstand im Frontmatter
  des Twins (`veroeffentlichung`), seitenweise über `fileIds` oder
  `ab`/`anzahl`.
- **Instanzdaten reisen bewusst.** `instanzdaten_exportieren` sichert
  Mitglieder, Sterne, Kommentare, Chats, Fragen und Verbrauch einer Library
  als JSONL an ein frei gewähltes Ziel; der Ordner der Library selbst ist es
  nur auf ausdrücklichen Wunsch (ADR 0015, E16).
- **Eine neue Library ist sofort benutzbar.** `bibliothek_anlegen` legt ihr
  Verzeichnis auf der Speicher-Verbindung an; `speicher_pruefen` sagt, ob die
  Verbindung nicht antwortet oder nur das Verzeichnis fehlt.

## Nachtrag 2.85.0 und 2.86.0 (24.11.2026): Befunde aus dem ersten Piloten

Plan `docs/plans/webseiten-erschliessen.plan.md`, Wellen 2b und 2c.

- **Der Server lädt nicht alles.** Manche Websites geben ihm eine Schutzseite
  oder sperren nach wenigen Abrufen. `seite_lesen` sagt dann, was es bekommen
  hat (`leereAntwort`), und beide Werkzeuge nehmen fertiges HTML aus einem
  Browser entgegen (`html`). Wer geladen hat, ändert das Ergebnis nicht.
- **Was sich prüfen oder ausrechnen lässt, macht der Server.** Vorlagen
  binden Felder: Werte an ein Wörterbuch (`<<werte:…>>`), Listen und Texte an
  Obergrenzen (`<<max:N>>`, `<<maxWoerter:N>>`), Zählfelder an eine Rechnung
  (`=quellen`, `=zeilen`, `=quellenarten`). Jede Abweichung steht in
  `job_status.befunde`. Eine Bitte in der Vorlage ist keine Regel.
- **Das Material sagt, was es ist.** Quellblöcke tragen ihre Art; nur Audio
  und Video sind Transkripte.

## Nachtrag 2.89.0 (26.11.2026): Untertitel statt Tonspur

Anlass: eine Konferenz-Library mit mehreren hundert aufgezeichneten Videos. Je
Video die Tonspur zu laden und zu transkribieren kostet Minuten und Geld; die
Plattform hält den Wortlaut als Untertitel schon bereit.

- **Ein Schalter, zwei Wege.** `webseite_erschliessen` und
  `playlist_erschliessen` nehmen `transkript: "tonspur" | "untertitel"`. Die
  Vorgabe bleibt `tonspur`, bis der neue Weg an echten Videos abgenommen ist.
- **Welche Spur gilt, entscheidet der Secretary** (`POST /api/media/subtitles`):
  die von Hand gepflegte Spur der gewünschten Sprache, sonst die automatisch
  erzeugte Spur in der Originalsprache. Maschinell übersetzte Spuren sind
  Übersetzungen der automatischen Spur und gelten nie als Transkript.
- **Die Untertitel sind eine Quelle wie jede andere.** `<Basis> - Untertitel.txt`
  liegt im Ordner (Text mit Zeitmarken), ihr Twin trägt das Transkript. Die
  Sammeldatei löst sie auf wie eine transkribierte Tonspur, und
  `transkript_korrigieren` arbeitet darauf. Es gibt kein Medium im Ordner und
  keinen Transkriptions-Job.
- **Die Herkunft ist überall lesbar**: in der Antwort (`transkript.weg`,
  `spur`, `herkunft`), im Kopf der Datei, im Frontmatter des Transkripts
  (`transcript_origin: subtitles`, `subtitle_kind`, `subtitle_language`,
  `subtitle_fetched_at` …) und in der Sammeldatei.
- **Kein stiller Rückfall.** Trägt das Video keine brauchbare Spur, scheitert
  der Aufruf mit dem Grund und schreibt nichts. Nur `rueckfall: true` erlaubt
  die Tonspur; die Antwort nennt dann den Grund (`transkript.rueckfallGrund`).
- **Was die Antwort über die Qualität sagt.** `hinweise` nennen automatisch
  erzeugte Spuren (Namen, Fachwörter und Zahlen sind unsicherer), eine Spur,
  die vor dem Ende des Videos aufhört, und Lücken ab fünf Minuten. Ob eine
  Spur für eine Zusammenfassung reicht, bleibt eine Abnahme am Material.
- **Vorlagen.** Ein Muster in `=quellenarten(…)`, das die Tonspur am Namen
  erkennt (`"* - Audio.*"`), braucht für diesen Weg `"* - Untertitel.*"`.

## Nachtrag 2.90.0 (26.11.2026): Zitierte Quellen ganz lesen und einsehen

Zwei Befunde aus dem ersten Lauf mit Untertiteln, beide am Story-Modus.

- **Textstellen gehen ganz in den Prompt.** `buildContext` schnitt jede Stelle
  nach 800 Zeichen ab, während der Ingest Chunks von 1000 Zeichen bildet und
  der Retriever sein Zeichenbudget mit der vollen Länge rechnet. Dem Modell
  fehlte das Ende jeder Stelle, mitten im Satz. Das Budget liegt jetzt nur noch
  beim Retriever.
- **Lange Absätze bleiben Fließtext.** Der Secretary zerlegte Absätze über der
  Chunk-Größe wortweise; der Rest landete mit einem Wort je Absatz im Index.
  Betroffen sind vor allem Transkripte mit einem Absatz je Sprecher. Behoben im
  Secretary; wirksam nach dessen Ausrollen und einem neuen Ingest.
- **Was zitiert wird, soll man nachsehen können.** Die Transkripte der Quellen
  bleiben ein unsichtbarer Anhang für die Suche (Owner-Entscheid 05.10.). Für
  Transkripte aus Untertiteln gibt es jetzt den Schalter
  `attachments_subtitles: true`: Der Ingest legt das Transkript vom Twin als
  Textdokument „Untertitel von <Anbieter>" zu den Anhängen des Dokuments. Die
  Vorgabe ist aus, weil das Zeigen eines ganzen Transkripts eine
  Rechte-Entscheidung der Library ist; eine Library, die nur Zusammenfassung
  und Link zeigt, lässt den Schalter weg.

## Nachtrag 2.91.0 (26.11.2026): Seitenbilder eines PDF sind wählbar

Die Extraktion eines PDF legt je Seite ein Vorschaubild und ein Bild in hoher
Auflösung ab. Für Folien ist das der Zweck (Cover, Folien-Ansicht, geteilte
Seiten), für ein PDF aus reinem Text ist es Speicher ohne Nutzen.

- `quelle_erschliessen` nimmt `seitenbilder: "alle" | "vorschau" | "keine"`.
  Die Vorgabe bleibt `alle`; wer Text-PDFs in Masse erschließt, wählt `keine`.
- Die Wahl steht am Job in `correlation.options`, weil Start-Route und
  Secretary-Anfrage die Bild-Schalter dort lesen. Vorher standen sie bei
  Brücken-Jobs nur in `parameters` und blieben ohne Wirkung.
- Was schon im Blob-Speicher liegt, bleibt liegen; die Option wirkt auf den
  nächsten Lauf.

## Nachtrag 2.92.0 (26.11.2026): Eine einmal vergebene Adresse bleibt

Owner-Entscheid 26.11.2026. Die Galerie öffnet ein Dokument über
`docMetaJson.slug`. Der Slug stand im Frontmatter der Transformation, und das
Sprachmodell füllte ihn bei jeder Neuerzeugung neu; jeder weitergegebene Link
lief danach ins Leere.

- **Maßgeblich ist die Adresse im Index**, denn auf sie zeigen die Links.
  Template-Phase und Ingest übernehmen sie (`src/lib/ingestion/adresse-bewahren.ts`).
  Ist das Dokument noch nicht ingestiert, zählt die Adresse der bisherigen
  Transformation.
- **Der neue Vorschlag des Modells wird verworfen und genannt** (Ereignis
  `slug_preserved` in `job_status`), nicht still übergangen.
- **Bewusst ändern** geht mit `dokument_felder_setzen` am Feld `slug`; das
  schreibt Twin und Index, und der nächste Lauf behält den neuen Wert.
- Die Identität eines Dokuments bleibt die Storage-Id seiner Quelle. Die
  Adresse ist ein Name dafür, den ein Lauf nicht mehr austauscht.

## Nachtrag 2.131.0 (20.12.2026): Recht je Werkzeug (Vorhaben 5, BR1)

Befund der Analyse zu 2.130.0: Viele schreibende Werkzeuge prüften nur, ob
eine Person die Library **sehen** darf. Eine Leserin einer geteilten Library
konnte sich einen Schlüssel holen und über die Brücke löschen oder
publizieren. Grundsatz seither: **Ein Schlüssel darf nie mehr als die Person
im Browser.**

- **Eine Tabelle** `WERKZEUG_RECHTE` (`src/lib/mcp/werkzeug-rechte.ts`) nennt
  für jedes Werkzeug aus `TOOL_NAMES` eine Stufe und die vier MCP-Hinweise
  (`readOnlyHint`, `destructiveHint`, `idempotentHint`, `openWorldHint`).
  In den Werkzeug-Dateien stehen keine Annotationen mehr.
- **Die Weiche prüft zentral**, vor jedem Aufruf, an jeder Library im Aufruf
  (`libraryId`, `vonLibraryId`, `nachLibraryId`, `zielLibraryId`,
  `quellLibraryId`), nicht mehr nur bei Büro-Libraries
  (`werkzeug-rechte-pruefen.ts`, über `libraryMitRecht` aus `fern-rechte.ts`).
  `GERAETE_WERKZEUGE` sagt nur noch, was auf dem Gerät läuft.
- **Die Stufen** sind als Gespräch erklärt in
  [`rollen-im-dialog.md`](rollen-im-dialog.md): `lesen` (Zuhören),
  `mitgestalten` (Mitreden, Owner und Co-Creators gleichberechtigt),
  `einrichten` (das Gespräch begleiten, derzeit Owner), `owner` (Gastgeben),
  `person` (an keine Library gebunden).
- **Geändert** gegenüber vorher: Fragen-Log, Antworten verwerfen und
  Übersetzungen verlangen `mitgestalten` statt „Owner oder Moderator“;
  Verbrauch lesen geht für jede Person mit Zugang; `speicher_pruefen`
  verlangt `mitgestalten`; `quelle_suchen` mit `nachrechnen` verlangt
  `mitgestalten` an der gesuchten Library.
- **`bibliotheken_auflisten`** zeigt eigene und geteilte Libraries mit
  `rolle` (`owner`, `co-creator`, `reader`) und `stufen`; Slugs nur für
  eigene Libraries.
- **Riegel:** `tests/unit/mcp/werkzeug-rechte-riegel.test.ts` verlangt einen
  Eintrag je Werkzeug; Stufe `lesen` heißt „liest nur“ (Ausnahme
  `frage_stellen`, wie der Galerie-Chat); die Weiche wirft beim Registrieren
  bei fehlendem Eintrag oder eigenen Annotationen.

## Nachtrag 2.139.0 (20.12.2026): Aufgabenbereiche am Schlüssel (Vorhaben 5, BR2)

Grundsatz, zweiter Satz: **Ein Schlüssel darf weniger als die Person, wenn
sie es so einstellt.** Ein Konnektor, die Werkzeugnamen bleiben; die
Auswahl hängt am Schlüssel.

- **Sieben Bereiche** (`src/lib/mcp/werkzeug-bereiche.ts`, Owner-Entscheid E1):
  Nachschlagen, Inhalte aufnehmen, Dateien ordnen, Veröffentlichen,
  Entfernen, Library einrichten (mit Messen), Archivpflege. Je Bereich ein
  Satz „darf …“, ein Satz „schlimmstenfalls …“ und die höchste Stufe
  (`rolle`). Dieselben Texte lesen Brücke, `bruecke_info` und „Mein Zugang“.
- **Spalte `bereich`** in `WERKZEUG_RECHTE`: jedes Werkzeug genau ein Bereich.
- **Am Schlüssel** (`mcp_account_keys.bereiche`, `key-umfang.ts`): Liste der
  Bereiche; `nachschlagen` ist Pflicht. Kein Feld (alle Schlüssel vor BR2,
  Legacy-Env-Key) = alle Bereiche, wie bisher. Ein kaputtes Feld wirft.
  Setzen in BR2 nur über `POST /api/account/mcp-key` (`bereiche`).
- **Bereichs-Umschlag** (`bereichs-umschlag.ts`) um `server.registerTool`,
  außen um die Geräte-Weiche: Werkzeuge anderer Bereiche werden nicht
  registriert, also weder angezeigt noch aufrufbar. Die Stufe je Library
  prüft die Weiche unverändert (BR1). Archivpflege wirkt nur, wenn die
  Person eine Library mit Archivpflege hat (`bereichs-auswahl.ts`, je
  Person eine Minute gemerkt).
- **Handler-Cache** der Route je Tür UND wirksamer Bereichsauswahl.
- **`bruecke_info`**: `bereiche.aktiv`, `bereiche.fehlend` (mit `grund` und
  `werkzeuge`), `werkzeuge` nur noch die der aktiven Bereiche.
- **Zuschnitte** als Vorauswahl: Nur lesen, Redaktion (Vorgabe neuer
  Schlüssel, E4: Nachschlagen, Aufnehmen, Dateien ordnen, Veröffentlichen),
  Archivarbeit (Redaktion + Archivpflege), Alles. „Entfernen“ steht in
  keinem Zuschnitt außer „Alles“ und wird bei Bedarf von Hand angehakt
  (Owner 20.12.). `frage_stellen` liegt in Nachschlagen: Zuhören heißt auch
  nachfragen (Owner 20.12.).
- **Skills:** Jeder Repo-Skill, der Werkzeuge nennt, trägt oben
  `> braucht: …` mit seinen Bereichen. Riegel:
  `tests/unit/mcp/werkzeug-bereiche-riegel.test.ts` (ein Bereich je
  Werkzeug, lesender Bereich nur Lesendes, Stufe ≤ Rolle des Bereichs) und
  `tests/unit/mcp/skills-bereiche.test.ts` (unbekannte Werkzeugnamen,
  Bereiche der genannten Werkzeuge).

## Nachtrag BR3 (20.12.2026): Zuschnitte in „Mein Zugang“ (Vorhaben 5)

Werkzeugsatz 2.140.0: neu sind Oberfläche und Konto-API, dazu die
Owner-Entscheide vom 20.12. (`frage_stellen` in Nachschlagen, Archivarbeit
ohne Entfernen).

- **„Was darf ein neuer Schlüssel?“** auf der Seite „Mein Zugang“ über den
  beiden Wegen (Konnektor, Desktop-Erweiterung): je Bereich ein Kästchen mit
  „darf …“ und „schlimmstenfalls …“, aufklappbar die Werkzeuge mit ihrem
  Titel. Zuschnitte als Knöpfe; Vorgabe „Redaktion“ (E4). „Nachschlagen“ ist
  fest an, „Entfernen“ aus und zeigt eingeschaltet einen Warnsatz.
- **Katalog** `GET /api/account/mcp-key/bereiche` (`bereichs-katalog.ts`):
  Texte aus `werkzeug-bereiche.ts`, Titel aus den Werkzeugen selbst
  (eingesammelt beim Registrieren), also eine Quelle mit Brücke und
  `bruecke_info`.
- **Pflicht:** Ein neuer voller Schlüssel braucht eine Bereichsauswahl
  (`POST /api/account/mcp-key`, `POST /api/account/mcp-extension`); ohne
  Auswahl 400 statt stillem „Alles“. Bestand ohne Feld behält alle Bereiche
  und steht in der Liste als „Alles (vor den Aufgabenbereichen erzeugt)“.
- **Nachträglich ändern:** `PATCH /api/account/mcp-key/[keyId]` mit
  `{ bereiche }`, in der Liste „Bereiche ändern“. Der Schlüssel bleibt
  derselbe; Claude zeigt die neue Werkzeugliste nach dem Neuladen der
  Verbindung.

## Nachtrag 31.12.2026: „Neue Verbindung“, „Zuletzt verwendet“, Plugin statt .mcpb

- **Ein Dialog:** „Mein Zugang“ zeigt nur noch die Liste der Schlüssel. „Neue
  Verbindung“ fragt nach Weg (Konnektor, Plugin-Datei, nur Sitzungsbelege),
  Name und Rechten; erst dann entsteht der Schlüssel.
- **Zuletzt verwendet** (`mcp_account_keys.zuletztVerwendetAt`,
  `schluessel-nutzung.ts`): vermerkt beim Öffnen einer Library, je Schlüssel
  und Library höchstens einmal je Stunde, und beim Ablegen eines Belegs.
- **Plugin** `POST /api/account/mcp-plugin` (`plugin-paket.ts`) ersetzt
  `mcp-extension` samt `extensions/`: `.claude-plugin/plugin.json` und
  `.mcp.json` mit HTTP-Server und festem Header. Installierte
  .mcpb-Erweiterungen laufen weiter, bis ihr Schlüssel widerrufen wird.

## Nachtrag 2.141.0 (20.12.2026): Prozessbegleitung (Vorhaben 5, BR6)

Owner-Entscheid 20.12.2026 (Weg a): Die Prozessbegleitung ist keine eigene
Rolle, sondern ein **Zusatz an einer aktiven Co-Creator-Mitgliedschaft**
(`LibraryMember.prozessbegleitung`, Konzept
[`rollen-im-dialog`](rollen-im-dialog.md)).

- **Eine Prüfung:** `darfEinrichten(libraryId, email)` in
  `src/lib/repositories/library-prozessbegleitung.ts` = Besitz ODER aktive
  Co-Creator-Mitgliedschaft mit Zusatz. Die Weiche (`case 'einrichten'` in
  `werkzeug-rechte-pruefen.ts`), die Werkzeuge selbst (`verlangeEinrichten`)
  und die App-Routen fragen alle diese Funktion.
- **Speichern im Owner-Dokument:** `konfiguration_setzen` und
  `bibliothek_texte_uebersetzen` schreiben über `speicherEmailFuerEinrichten`
  in das Nutzer-Dokument des Owners; `updateLibrary` mit der eigenen Adresse
  würde die Library sonst ins Konto der Begleitenden kopieren.
- **Stufe `owner` unverändert:** Speicher, Zugänge, Adresse,
  Veröffentlichungs-Einstellungen, Instanzdaten, Library-Datei.
- **Verbundene Library (Gerät):** Die Fern-Route kennt kein Recht
  `library-einrichten`; auf dem Gerät richtet weiter nur ein, wem die
  Library gehört.
- **Riegel:** `tests/unit/mcp/einrichten-riegel.test.ts` — kein Werkzeug der
  Stufe `einrichten` prüft nur Besitz (`requireOwner`, `isOwner`,
  `isLibraryOwner`).

## Nachtrag 2.143.0 (21.12.2026): Übergeben als Co-Creator (Vorhaben 5, BR7)

Owner-Entscheid 21.12.2026: Ein Co-Creator darf eine Quelle samt Aufbereitung
in eine Library geben, in der er mitredet, und zwar als **Kopie**. Beispiel
aus der Schulung: Eine Teilnehmerin hat in ihrer eigenen Library (Ich-Raum)
ein Interview aufbereitet und gibt es der Gruppe in den Wir-Raum.

- **Rechte, an einer Stelle** (`src/lib/uebergabe/uebergabe-rechte.ts`):
  Ziel B braucht `mitgestalten`; Herkunft A braucht bei `herkunft: behalten`
  `mitgestalten` (Quelle lesen, Verweis-Datei schreiben), bei
  `herkunft: verwerfen` `owner` (das Original zieht nach „zu klären“).
  Kein stilles Herabstufen von verwerfen auf behalten; der Fehler nennt
  Library, fehlende Stufe und Rolle.
- **Stufe und Bereich:** `familie_uebergeben` hat in `WERKZEUG_RECHTE` die
  Stufe `mitgestalten` (die Weiche prüft sie an `vonLibraryId` und
  `nachLibraryId`) und liegt im Bereich „Dateien ordnen“ statt „Library
  einrichten“. Mit dem Zuschnitt „Redaktion“ ist es damit sichtbar.
- **Ein Weg für Brücke und App** (ADR 0007):
  `uebergibFamilieAlsPerson` in `src/lib/uebergabe/familie-uebergeben-service.ts`
  — Rechte, Ports, Protokoll. Das Protokoll steht in **beiden** Libraries
  (eine Ablehnung nur in A). Die App ruft denselben Weg über
  `POST /api/library/[libraryId]/in-library-kopieren` (fest `behalten`,
  `kanal: 'app'`); `GET` liefert die Ziele.
- **Ziele finden:** `bibliotheken_auflisten` nennt je Library `stufen`; Ziel
  ist jede Library mit `mitgestalten`. In der App listet der Dialog „Kopieren
  nach …“ im Kopf der Datei-Vorschau nur diese Libraries.
- **Grenzen:** Ist B eine geteilte Library, kennt die Person ihren Slug nicht
  (wie in `bibliotheken_auflisten`); die Verweis-Datei nennt dann Library und
  Pfad, aber keine `@`-Adresse. In Galerie und Suche von B steht die Kopie erst
  nach `index_aktualisieren` mit `nurPublizierte: false` — das ist Begleiten
  (Owner oder Prozessbegleitung von B); seit 2.145.0 auch mit `aufnehmen: true`
  bei der Übergabe (Nachtrag unten). Urheberschaft `erstellt_von` (ADR 0011)
  gibt es am Artefakt noch nicht; das Twin-Dokument in B trägt die handelnde
  Person als `userEmail`.

## Nachtrag 2.145.0 (22.12.2026): Kopie gleich aufnehmen (BR7, Prüfpunkt P3)

Owner-Entscheid 22.12.2026: Wer eine Kopie nach B gibt, darf **genau diese
Kopie** gleich in Galerie und Suche aufnehmen, auch ohne Stufe `einrichten`.
Den ganzen Index neu aufbauen darf diese Person nicht.

- **Form:** Parameter `aufnehmen` (mit `sprache`) an `familie_uebergeben`,
  kein eigenes Werkzeug. Grund: Das Recht hängt an der Übergabe selbst — die
  sourceId der Kopie entsteht im selben Aufruf, und es gibt keinen Zustand,
  der den Aufruf überdauert (kein Merker „darf aufnehmen“, der später für eine
  andere Datei missbraucht werden könnte).
- **Prüfung zentral:** `pruefeAufnahmeRecht` in
  `src/lib/uebergabe/uebergabe-rechte.ts` — die sourceId muss zur laufenden
  Übergabe gehören, und die Person braucht `mitgestalten` in B. Ausgeführt in
  `src/lib/uebergabe/kopie-aufnehmen.ts`: derselbe Ingest-Job wie
  `index_aktualisieren` (`enqueueIngestOnlyJob`), mit der Transformation der
  genannten Sprache (`waehleTransformation`, jetzt in
  `src/lib/mcp/transformation-waehlen.ts`).
- **Kein stiller Ausfall:** Antwortfeld `aufnahme` mit `gestartet`,
  `uebersprungen` (Grund) oder `fehler` (Grund). Die Kopie bleibt in jedem Fall
  bestehen. Die Sprache wird nie angenommen: Brücke und Route verlangen sie, der
  Dialog nimmt sie aus `plan.familie.sprachen` und lässt bei mehreren wählen.
- **App:** Häkchen „gleich in Galerie und Suche aufnehmen“ im Dialog
  „Kopieren nach …“, nach dem Plan.
