> Harte technische Invarianten fuer das Modul `shadow-twin` (Service, Store, Artifacts)
>
> **Gilt für:** `src/lib/shadow-twin/**/*.ts`, `tests/unit/shadow-twin/**/*.ts`

# Contracts: `shadow-twin`

Diese Regel ergaenzt die Architektur-Rule
[`shadow-twin-architecture.mdc`](shadow-twin-architecture.md)
um **harte technische Invarianten** auf Code-Ebene. Sie ist der Vertrag,
gegen den `tests/unit/shadow-twin/**` und kuenftige Stores/Writer
implementiert werden.

Die Architektur-Rule erklaert das **Warum** (UI darf storage-agnostisch
sein, ArtifactKey ist deterministisch, virtuelle Mongo-IDs). Diese Rule
erklaert das **Wie genau** auf Funktions- und Fehler-Ebene.

## Quellen der Wahrheit (zuerst lesen)

- Typen: `src/lib/shadow-twin/artifact-types.ts` (`ArtifactKind`, `ArtifactKey`)
- Store-Interface: `src/lib/shadow-twin/store/shadow-twin-store.ts`
- Service-Layer: `src/lib/shadow-twin/store/shadow-twin-service.ts`
- Implementierungen: `store/mongo-shadow-twin-store.ts`, `store/provider-shadow-twin-store.ts`
- Helper: `mongo-shadow-twin-id.ts`, `binary-fragment-lookup.ts`,
  `media-storage-strategy.ts`, `shadow-twin-config.ts`

## §1 ArtifactKey-Determinismus

`ArtifactKey` aus `artifact-types.ts` ist der eindeutige Vertrag fuer
Artefakte. Jede Operation (Lesen, Schreiben, Loeschen, Aufloesen) muss
denselben Key fuer dasselbe Artefakt liefern.

- **Pflicht-Felder fuer alle ArtifactKinds**: `sourceId`, `kind`,
  `targetLanguage`.
- **`templateName` ist PFLICHT fuer `kind === 'transformation'`**.
  - Aufrufer/Route/UI muss es explizit kennen und uebergeben.
  - **Kein** "pick latest/best transformation" als Standard-Fallback.
- **`templateName` ist verboten fuer `kind === 'transcript' | 'canonical' | 'raw'`**.
- Reihenfolge der Argumente in `ArtifactKey` ist Teil des Vertrags
  (`sourceId, kind, targetLanguage, templateName?`).

## §2 Fehler-Semantik

- Jede ungueltige oder unbekannte Eingabe **wirft**, statt `undefined`
  oder leere Listen zu returnieren. Insbesondere:
  - `kind === 'transformation'` ohne `templateName` → wirft.
  - Mongo-Shadow-Twin-IDs (`mongo-shadow-twin:*`) duerfen nicht an die
    Filesystem-API geleitet werden → wirft, statt zu schweigen
    (siehe `LocalStorageProvider.deleteItem` in `storage-factory.ts`).
- Stores werfen typisierte Fehler aus `src/lib/shadow-twin/errors.ts`
  oder `StorageError` (aus dem Storage-Modul).
- **Verbotene Anti-Pattern** (siehe `no-silent-fallbacks.mdc`):
  - `} catch {}` ohne Kommentar, der den bewussten Schluck dokumentiert.
  - `?? defaultValue` als Ersatz fuer eine Validierung.
  - `return undefined` statt `throw`, wenn der Aufrufer keinen sinnvollen
    Fallback hat.
- **Erlaubte gefangene Fehler** (mit Kommentar, optional Logging):
  - JSON-Parsing eines Error-Bodies (z.B. `response.json().catch(...)`).
  - Optionale Datei-Lookups, deren Fehlen den Hauptpfad nicht bricht
    (z.B. Parent-Item-Lookup beim Pfad-Aufbau).

## §3 Erlaubte / verbotene Abhaengigkeiten

`src/lib/shadow-twin/**`:

- **DARF abhaengen von**:
  - `@/types/library`, `@/lib/services/library-service`
  - `@/lib/storage/**` (Provider/Factory/Helper, **nur** Server-Kontext)
  - `@/lib/repositories/**` (MongoDB-Repos)
  - `@/lib/services/azure-storage-service`
  - `@/lib/config/azure-storage`
  - `@/lib/debug/logger` (`AuthLogger`, `FileLogger`)
  - `@/lib/markdown/**` (Frontmatter-Parser, etc.)
  - `@/lib/secretary/response-parser` (fuer Markdown-Validierung)
- **DARF NICHT abhaengen von**:
  - `src/components/**` (UI-Code)
  - `src/contexts/**` (React-Context)
  - `src/hooks/**` (React-Hooks)
  - `src/app/**`, **ausser** API-Route-Implementierungen unter
    `src/app/api/library/[libraryId]/shadow-twins/**` (Aufrufer-Richtung
    UI/Route → Service, niemals umgekehrt).

## §4 Skip- / Default-Semantik (gegen stille Fallbacks)

- `ShadowTwinService` waehlt den Store basierend auf
  `getShadowTwinConfig(library)`:
  - `primaryStore === 'mongo'` → `MongoShadowTwinStore`
  - `primaryStore === 'filesystem'` (Default) → `ProviderShadowTwinStore`
- **Fallback-Logik ist erlaubt**, wenn:
  - `allowFilesystemFallback === true` und Mongo-Lese-Operation kein
    Ergebnis liefert → optionaler Provider-Lookup.
  - Der Fallback ist **dokumentiert** im Code-Kommentar.
- **Kein Fallback** bei Schreib-Operationen: `primaryStore` ist die
  Source of Truth fuer Writes.
- Mongo-Shadow-Twin-IDs sind virtuelle IDs — siehe
  `shadow-twin-architecture.mdc` und §2: nicht an Provider weiterreichen.
- **`persistToFilesystem` ist Pflicht** (ADR 0015, Stufe 1, 05.12.2026):
  `getShadowTwinConfig(library).persistToFilesystem` ist immer `true`, es
  gibt keinen Schalter mehr. Jeder neue Twin liegt auch als Datei neben der
  Quelle. Kein Code-Pfad darf das Schreiben der Datei wegen eines
  gespeicherten `false` ueberspringen.
- **Gespeichertes `false` ist nur noch ein Marker** fuer „Bestands-Export
  offen" (`twinBestandExportOffen(library)`): Diese Library fuehrte ihre
  bisherigen Twins nur in MongoDB. Bis zum Abschluss behaelt sie die
  bisherige Anzeige (`isFilesystemBacked` ist `false`, Twin-Ordner bleiben
  sichtbar wie zuvor). Der Bestand wird ueber die Sync-Engine mit dem Preset
  `export` geschrieben (`src/lib/library/twin-bestand-export.ts`); der Marker
  faellt erst, wenn ein frischer check-Lauf ueber die GANZE Library keine
  offene Operation und keinen Fehler zeigt. Ein Vermerk ohne Pruefung ist
  verboten.
- **Alt-Reste neben der Quelle** (Befund 05.12.2026): Der Export schreibt in
  den Twin-Ordner und laesst eine gleichnamige Datei neben der Quelle liegen.
  Gueltig ist die Kopie im Twin-Ordner. `verzeichnis_pruefen` mit
  `altRestePruefen` meldet solche Reste (`src/lib/library/alt-reste.ts`);
  geloescht wird nur mit `verzeichnis_schreiben altResteAufraeumen: true` und
  nur, wenn die Kopie im Twin-Ordner der Datenbank entspricht und der Rest
  gleich oder aelter ist. Alles andere bleibt mit Grund stehen — nie still
  aufraeumen.

## §5 Helper statt direkter `library.config.shadowTwin`-Zugriffe

Aus Welle 1 etabliert: `isFilesystemBacked()` aus
`src/lib/storage/library-capability.ts`. Fuer shadow-twin-Code gilt:

- **Bevorzugt**:
  - `getShadowTwinConfig(library)` aus `shadow-twin-config.ts` — liefert
    konsistente Defaults und kapselt das Optional-Chaining.
  - `isFilesystemBacked(library)` aus `storage/library-capability.ts` —
    UI/Hook-Frage "ist die Library Filesystem-basiert?".
- **Verboten** in shadow-twin-Code:
  - Direkter `library.config?.shadowTwin?.primaryStore`-Zugriff ohne
    Helper. Service- und Store-Layer ist die einzige erlaubte Ausnahme,
    und auch dort bevorzugt via `getShadowTwinConfig`.

## §6 Store-Architektur (Strategy-Pattern)

`store/shadow-twin-store.ts` ist das **Pflicht-Interface** fuer
Implementierungen:

- `MongoShadowTwinStore` — primaere Implementierung mit MongoDB +
  Azure Blob Storage.
- `ProviderShadowTwinStore` — Filesystem-Implementierung via
  `StorageProvider` (Local, Nextcloud, OneDrive).
- Neue Stores muessen das gesamte Interface implementieren; partielle
  Implementierungen (Mock-Stores in Tests) muessen **klar** als Test-Doubles
  markiert sein.

`ShadowTwinService` ist der **einzig** zulaessige Einstiegspunkt fuer
Stores — keine Direkt-Instantiierung von `MongoShadowTwinStore` oder
`ProviderShadowTwinStore` ausserhalb des Service oder von Tests.

## §7 Code-Review-Checkliste

Wenn du im Modul `shadow-twin` Code anfasst:

- [ ] Implementiert ein neuer Store das **komplette**
      `ShadowTwinStore`-Interface aus `store/shadow-twin-store.ts`?
- [ ] Wird `ArtifactKey` nur deterministisch konstruiert
      (`templateName` Pflicht fuer `transformation`, verboten fuer andere)?
- [ ] Wirft jede unbekannte/ungueltige Eingabe (virtuelle Mongo-ID,
      fehlender `templateName` bei transformation) statt still zu defaulten?
- [ ] Faengt jeder `try/catch` einen **konkreten** Fehler ab oder enthaelt
      einen Kommentar, warum der Schluck bewusst ist?
- [ ] Importiert die Datei nichts aus `src/components/**`, `src/contexts/**`
      oder `src/hooks/**`?
- [ ] Pruefst du Library-Faehigkeiten via Helper
      (`getShadowTwinConfig`, `isFilesystemBacked`) statt via direktem
      `library.config?.shadowTwin?.*`-Zugriff?
- [ ] Werden neue Stores ueber `ShadowTwinService` erzeugt, nicht direkt
      instanziert (ausser in Tests)?
- [ ] Setzt jeder neue Schreibweg auf ein Twin-Dokument `updatedAt`? (siehe §8)

## §8 Fingerabdruck-Tor des check-Modus (`checkStand`)

Der Check der Sync-Engine ueberspringt das Lesen einer Twin-Familie, wenn sich
seit dem letzten Lauf nachweislich nichts geaendert hat. Der Nachweis liegt in
`doc.checkStand` (`sync-engine/check-stand.ts`,
`repositories/shadow-twin-check-stand.ts`) und besteht aus vier Merkmalen:
Listing-Fingerabdruck, `updatedAt` des Dokuments, `SYNC_ENGINE_VERSION` und
Pfadlaenge des Quell-Ordners. Nur wenn ALLE vier passen, wird die gespeicherte
Report-Zeile wiederverwendet.

Daraus folgen drei Pflichten:

- **Jeder Schreibweg auf ein Twin-Dokument setzt `updatedAt`.** Auch `$unset`,
  `$pull` und Patches auf Teilpfade (`artifacts.…`, `binaryFragments.…`).
  Wer es auslaesst, macht einen veralteten Plan unsichtbar wiederverwendbar —
  das ist ein stiller Fallback im Sinne von `no-silent-fallbacks.md`, nur
  langsamer sichtbar.
- **`SYNC_ENGINE_VERSION` hochzaehlen**, wenn sich aendert, WAS geplant wird:
  jede Aenderung an `sync-plan/**` oder an dem, was `collect-*` einsammelt.
  Sonst reicht ein Deployment alte Plaene weiter.
- **Das Tor gilt nur im Modus `check`.** `repair` verwendet nie wieder und
  loescht den Stand nach einer ausgefuehrten Operation. Schlaegt ein Listing
  fehl, gibt es kein Tor: voller Weg, Fehler in der Report-Zeile.

`erzwingen: true` umgeht das Tor (`runLibrarySync`, `twins_pruefen`,
`abdeckung_scannen`) — fuer den Fall, dass ausserhalb von KnowledgeScout am
Storage gearbeitet wurde. Die Zaehler `gelesen` und `wiederverwendet` im
Report machen jeden Lauf pruefbar.

## §9 Quellkennung (`sourceContentHash`, `sourceSize`, `sourceHashedAt`)

Dieselbe Datei hat in zwei Libraries zwei Storage-Ids, und nichts verbindet
sie (Wunschliste 8, 13.10.2026). Die Quellkennung ist das Merkmal, das in
beiden gleich ist: SHA-256 ueber den Inhalt der Quelldatei (hex,
Kleinbuchstaben), die Groesse in Bytes und der Zeitpunkt der Berechnung
(`shadow-twin/quellkennung.ts`, Felder am `ShadowTwinDocument`).

- **Wiedererkennung, kein Schluessel.** Identitaet innerhalb einer Library
  bleibt die Provider-Id (`bruchstellen-katalog.md` §2). Die Kennung dient
  der Suche ueber Library-Grenzen (`quelle_suchen`, W8-2) und der Verweis-
  Datei bei der Uebergabe (W8-3) — nie als `sourceId`-Ersatz.
- **Name.** `sourceContentHash`, nicht `sourceHash`: `binaryFragments[].sourceHash`
  bedeutet „Hash des Originalbilds eines Thumbnails".
- **Ein Lesen.** Gerechnet wird in der Start-Route aus dem Blob, der ohnehin
  zum Secretary geht, am Job gemerkt (`job.quellkennung`) und beim Abschluss
  ans Twin-Dokument geschrieben (`setzeQuellkennung`, kein Upsert — ein
  Twin-Dokument ohne Artefakt gibt es nicht). Fehlt das Dokument oder
  scheitert das Schreiben, steht es im Job-Log (`quellkennung_ohne_twin`,
  `quellkennung_fehler`), der Job bleibt `completed`.
- **Kein Migrationslauf.** Bestand bekommt die Kennung bei der naechsten
  Erschliessung oder ueber `quelle_suchen nachrechnen: true` (W8-2).
  Text-Feed-Jobs, Uebersetzungen und Recomputes lesen die Quelle nicht und
  setzen nichts. `leseQuellkennung` wirft bei einem halben Satz
  (Hash ohne Groesse/Zeitpunkt) statt zu raten.
- **`updatedAt`** setzt auch dieser Schreibweg (§8).

## §10 Bewusstes Löschen einer Quelle (`src/lib/quelle-loeschen/`)

Löscht eine Person eine Quelle oder einen Ordner in KnowledgeScout, geht auch
alles weg, was KnowledgeScout dazu gespeichert hat: Twin-Dokument,
Satz-Segmente, Index-Eintrag samt Vektoren, Medien (Ablage und Kopien unter
`.knowledgescout/medien/`) und der Twin-Ordner.

- **Ein Weg.** Dateiliste (`POST /api/library/[libraryId]/quellen/loeschen`)
  und Brücke (`loeschen`) rufen `loescheQuelle`. Rechte: Mitgestalten.
- **Nie in `StorageProvider.deleteItem`** und nicht in `/api/storage*`: Das
  nutzen auch Verschieben, Ersetzen und Abgleich. Verschieben, Umbenennen und
  Dateien, die außerhalb von KnowledgeScout verschwinden, löschen KEINEN Twin.
- **Erst prüfen, dann fragen.** `POST …/quellen/spuren` (`vorschau.ts`) zählt
  lesend, was es gibt; der Dialog (`loesch-dialog.tsx`) nennt, was immer mitgeht,
  und fragt nur nach weiteren Spuren. Nur Zahlen, nie Fragen, Inhalte oder
  Personen. Gäste bekommen keine Vorschau (403) und sehen den Knopf nicht.
- **Weitere Spuren** (`spuren-arten.ts`, `weitere-spuren.ts`) bleiben ohne
  Auswahl (`mitloeschen`) stehen und stehen unter `geblieben`:
  `antworten` (Fragen-Log, auch Übernahmen aus dem Antwort-Speicher),
  `folgeantworten` (im selben Chat nach einem Treffer: Der Verlauf ging in den
  Prompt), `chattitel` (aus der ersten Frage; wird „Titel entfernt“),
  `durchlaeufe` (`wizard_sessions`, über Datei- und Auftragskennungen),
  `beziehungen` (`doc_relations`), `berichte` (`overlap_reports`, Zuordnung nur
  über `korrektur_stand`/`hebel_stand` am Index), `erfassungen`
  (`wizard_submissions` samt ungeteiltem Original im Eingangskorb),
  `kommentare`, `sterne`, `protokoll` (nur `ergebnis` und `fehler`; wer, wann,
  warum und der Dateiname bleiben). Neue Sammlung mit Text oder Kennung einer
  Quelle ⇒ hier eine Art ergänzen.
- **Antworten** gehen ganz weg; ein beantworteter Eintrag lässt eine Zeile mit
  den Verbrauchszahlen zurück (`nurVerbrauch`, ohne Frage, Antwort, Quellen),
  die nur die Verbrauchsseite liest.
- `chattitel` und `folgeantworten` gehen vor den `antworten` weg: Nur über sie
  sind sie auffindbar. Was sich nie zuordnen lässt oder immer bleibt, steht in
  `BLEIBT_IMMER`; Dialog und Brücke nennen es.
- **Nicht prüfbar heißt nicht „nichts gefunden“:** Scheitert eine Prüfung, steht
  die Art unter `nichtPruefbar` und lässt sich nicht wählen. Für verbundene
  Libraries gilt das für alle Arten. In der Desktop-App gibt es `beziehungen`,
  `berichte`, `erfassungen` und `protokoll` nicht.
- **Strikt libraryId und Quell-Kennung.** Vektor-Kennungen (`<id>-3`,
  `<id>-chap-…`) zählen über `zeigtAufQuelle`, nie über einen Textanfang.
- **Reihenfolge:** Quellen vollständig sammeln, gewählte weitere Spuren
  entfernen, im Speicher löschen, dann den Rest entfernen. Scheitert einer der
  ersten drei Schritte, bleiben Quelle und Twin stehen, und die Meldung nennt,
  was schon weg ist.
- **Rest wird gemeldet.** Jeder Schritt läuft für sich; was scheitert, steht
  mit Grund in `uebrig`, in der App und in der Antwort der Brücke.
- **Geteilter Medienordner:** Die Ablage kürzt die Quell-Kennung auf 63
  Zeichen, mehrere Quellen eines tiefen Ordners können sich einen Medienordner
  teilen. Gelöscht wird dann nur, was allein die gelöschte Quelle nennt.
- **Verwaister Twin** (Quelle fehlt im Speicher): nur einzeln und bewusst über
  `verwaisten_twin_loeschen` mit Begründung. Es lehnt ab, solange die Quelle da
  ist oder der Speicher nicht eindeutig „nicht gefunden“ antwortet. Ein
  Verstoß gegen die Ordnergrenze (storage-contracts §11) heißt nie „weg“, ebenso
  wenig „nicht gefunden“ zu einer Kennung anderer Bauart oder von einem Speicher,
  der auch Vorhandenes nicht findet (`nicht-gefunden.ts`).
- **Auftrags-Historie** (`external_jobs`): Der Auftrag bleibt mit Person,
  Zeiten, Status, Schritten und Einstellungen; die Inhalte gehen
  (`external-jobs-inhalt.ts`). Die Liste dort nennt, was BLEIBT: Ein neues Feld
  am Auftrag fällt weg, bis es bewusst eingetragen ist. Begrenzt auf Library und
  Quell-Kennung, für alle Personen.
- **Wartet oder läuft ein Auftrag** zur Quelle, wird das Löschen abgelehnt,
  bevor etwas weg ist; der Auftrag schriebe den Twin sonst neu.
- **Alte Kennung:** Bei pfadbasierten Kennungen behalten Aufträge von vor einem
  Umzug die alte sourceId. Ihr Text geht über `verwaisten_twin_loeschen` mit
  dieser Kennung weg; einen Twin braucht es dafür nicht.
- **Bleibt stehen:** Sammeldateien, die aus der Quelle gebildet wurden; die
  Antwort nennt sie unter `hinweise`, die Vorschau mit Ort.
- **Reste gelöschter Dateien** (`reste.ts`, Route `quellen/reste`, Seite
  `/library/reste`): Kennungen mit Text in Twin, Index oder beendeten Aufträgen,
  deren Datei nachweislich fehlt. Nachweis heißt: ganzer Speicher ohne Fehler
  gelesen, nicht leer, Datei nicht darin, direkte Nachfrage sagt „nicht
  gefunden“. Sonst wird nichts angeboten und der Grund genannt. Liegt eine Datei
  mit gleicher Quellkennung, gleichem Namen oder gleicher Größe noch da, gilt sie
  als verschoben; mit Verweis-Datei als übergeben. Gelöscht wird je Zeile über
  `loescheVerwaistenTwin`, das den Nachweis neu führt.
- **Außerhalb:** Papierkorb und Versionen des Speichers, Zwischenspeicher des
  Secretary-Dienstes und frühere Sicherungen prüft KnowledgeScout nicht. Dialog und
  Brücke sagen das; „alles weg“ behauptet keine Meldung.
