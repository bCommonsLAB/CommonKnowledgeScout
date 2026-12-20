> Medien-Lebenszyklus, Frontmatter-Referenzierung und Multi-Source-Architektur
>
> **Gilt für:** `src/lib/templates/**`, `src/lib/external-jobs/**`, `src/lib/shadow-twin/**`, `src/app/api/secretary/**`, `src/app/api/external/**`, `src/app/api/library/*/shadow-twins/**`, `src/components/creation-wizard/**`

# Medien-Lebenszyklus: Frontmatter enthält NUR Dateinamen

## Kernregel

Frontmatter-Felder für Medien (Bilder, Anhänge) enthalten **ausschließlich Dateinamen**,
die sich auf Dateien im selben Verzeichnis oder in `binaryFragments` des Shadow-Twins beziehen.

**NIEMALS** Azure-Blob-URLs oder andere externe URLs in Frontmatter-Medienfeldern speichern.
In der **Lesersicht** (`docMetaJson`) entstehen Blob-URLs erst bei Ingestion & Publishing (Phase 3).

## Frühes Hochladen in Phase 1 (Ist-Stand) und Freigabe je Datei

Berichtigt am 08.12.2026: Die Medienablage bekommt Bilder schon in Phase 1. Die Extraktion legt
Bilder und Seitenbilder in den Twin-Ordner, lädt sie danach hoch
(`ImageProcessor.processMarkdownImages`, `registrierePageImagesAusTwinOrdner`) und registriert sie
dabei als `binaryFragments` mit Adresse; im Text des Transkripts stehen diese Adressen. Das ist
gewollt, weil Titelbild-Wahl, Medien-Reiter und Vorschau darauf aufbauen. Phase 3 lädt zusätzlich
das Original (PDF) und Anhänge hoch.

Entscheid E16 (Plan `offline-desktop` Abschnitt 6, Wellen F1–F4): Eine Freigabe je Datei
`freigabe: intern | oeffentlich` im Frontmatter des Shadow Twins. „Öffentlich“ (Vorgabe, auch wenn
das Feld fehlt) ist das Verhalten oben. „Intern“ heißt: nichts in die Medienablage außer einzeln
freigegebenen Bildern (`freigegebene_bilder`), Fragmente nur mit Datei-Kennung, kein Original in
Phase 3. Seit F3 ist „intern“ wählbar; neuer Code, der in die Medienablage schreibt, prüft die
Freigabe (`darfInMedienablage`, `darfBildInMedienablage`) oder läuft über den Wächter.

**Seit Welle F1 (08.12.2026)** gibt es Feld, Schalter und Mindest-Freigabe, aber noch kein anderes
Verhalten der Medienablage:

- Das Feld steht im Frontmatter des Transkripts und, wenn es eine gibt, der Transformation
  (Twin-Datei-Contract §3.2c). Gesetzt wird es mit dem ersten Twin aus dem Dialog
  „Aufbereiten & Publizieren“; der Server entscheidet den Wert beim Start
  (`freigabeFuerAuftrag` in `src/lib/freigabe/freigabe-auftrag.ts`).
- **Fehlt das Feld, gilt „öffentlich“** (`freigabeDerDatei`, Bestandsregel). Ein unbekannter
  Wert ist ein Fehler.
- **„Intern“ ist bis F3 gesperrt** (`INTERN_GEBAUT = false`): Dialog und Einstellungen zeigen den
  Wert mit Grund, der Server weist ihn ab. So entsteht keine Datei mit `freigabe: intern`, deren
  Bilder trotzdem in der Medienablage liegen. Nach F2 hält erst die Extraktion ihn ein; F3 schaltet
  den Wert frei, wenn auch Transformation, Cover, Original und Ingest ihn lesen.

**Seit Welle F2 (08.12.2026)** hält die Extraktion „intern“ ein (getestet mit Aufträgen
`parameters.freigabe: 'intern'`, solange der Wert gesperrt ist):

- **Der interne Ort ist der Twin-Ordner.** Seit ADR 0015 schreibt jede Library ihre Twins als
  Dateien; die Bild-Phase legt Bilder und Seitenbilder dort ab. Bei „intern“ lädt
  `persistOcrImages` nichts hoch (weder ImageProcessor noch ZIP-Direkt-Upload), sondern sucht die
  verwiesenen Bilder im Twin-Ordner (`src/lib/freigabe/interne-bilder.ts`). Der Writer schreibt
  Fragmente mit `fileId` ohne `url` und relative Pfade `_Quelle.pdf/<bild>` in den Text.
  Seitenbilder registriert `reconstructPageImages` ebenso, statt sie zu spiegeln (Extraktion und
  Sync-Engine).
- **Ohne internen Ort keine Ablage, laut.** Ohne Speicher-Provider oder mit ZIP-Archiven, die nur
  für den Direkt-Upload gesammelt wurden, werden die Bilder nicht abgelegt; Job-Log
  (`media_persist_intern_ohne_ort`) und Datei-Log nennen es.
- **Wächter für alle anderen Wege:** `ShadowTwinService.uploadBinaryFragment` wirft
  `FreigabeFehler`, wenn die Quelle intern ist (Upload-Route, Cover der Transformation, Wizard).
  Seit F3 lässt er einzeln freigegebene Bilder durch; alles andere scheitert mit Klartext.
- **Eine Regel:** Wer den Wert nicht vom Auftrag hat, entscheidet mit `freigabeDerQuelle`
  (`src/lib/freigabe/freigabe-start.ts`): Wert des bestehenden Twins, sonst Mindest-Freigabe.
- **Medien-Aufbau** (`bibliothek_aus_verzeichnis`, Schritt `medien`): Kopien interner Dateien
  bleiben im Ordner (Library-Datei-Format §8).

**Seit Welle F3 (08.12.2026)** halten Transformation und Phase 3 „intern“ ein, und der Wert ist
wählbar (`INTERN_GEBAUT = true`):

- **Eine Regel für Wächter und Ingest:** `medienFreigabeDerQuelle` (`freigabe-start.ts`) liefert
  Freigabe und einzeln freigegebene Bilder (`freigegebene_bilder`, Twin-Datei-Contract §3.2c) aus
  den Twins der Datei; der Ingest nimmt das Frontmatter des Dokuments dazu. Widersprechen sich die
  Werte, ist das ein Fehler.
- **Transformation:** Bei „intern“ wird kein Cover erzeugt (`external-jobs/cover-freigabe.ts`);
  Job-Log und Trace nennen den Grund (`cover_image_freigabe_gesperrt`), die Transformation läuft
  weiter. Ist die Freigabe unlesbar, entsteht ebenfalls kein Cover.
- **Phase 3 (Ingest und Publizieren):** Bei „intern“ laufen Folienbilder, Cover-, Anhang-,
  Medienfeld- und Textbild-Upload sowie das Original-PDF nicht. Stattdessen lädt
  `publiziereInterneMedien` (`src/lib/ingestion/interne-medien.ts`) nur die einzeln freigegebenen
  Bilder, die Lesersicht oder Text verwenden, aus dem Twin-Ordner hoch und setzt deren Adressen
  ein. Alle anderen Medienfelder bleiben Dateinamen. Adressen eines früheren Laufs (`url`,
  `attachments_url`, `coverThumbnailUrl`, Bildfelder, Folien) entfernt der Ingest aus der
  Lesersicht und nennt sie im Log; die Dateien in der Medienablage löscht der Wechsel (F4, unten).
- **Lesersicht:** Bei „intern“ trägt `docMetaJson.freigabe` den Wert, auch wenn er aus der
  Mindest-Freigabe kommt. Bei „öffentlich“ und ohne Feld bleibt die Lesersicht wie vor F3
  (Regressionstest `tests/unit/chat/ingestion-freigabe-regression.test.ts`).
- **Wer sieht interne Dateien?** Wer Entwürfe sieht (`canSeeDrafts`: Owner, Mitglieder jeder Rolle,
  freigegebene Leser — der Kreis der Library). Für alle anderen gelten
  interne Dateien wie Entwürfe: nicht in Galerie, Facetten, `doc-meta`, `doc-by-slug`,
  `by-fileids` und Chat (`publicationVisibilityFilter`, Chunk-Spiegel `publicationStatus` =
  `draft`). Ein Bild in der Galerie gibt es bei „intern“ nur über ein freigegebenes Cover.
- **Secretary:** Aufträge einer internen Datei laufen ohne Zwischenspeicher
  (`correlation.options.useCache = false`, Trace `freigabe_ohne_zwischenspeicher`). Das Löschen
  nach dem Abholen ist Sache des Secretary (T1).

**Seit Welle F4 (08.12.2026)** lässt sich die Freigabe einer Datei mit Twin wechseln — nur über
einen eigenen Weg, nie über einen neuen Auftrag oder `dokument_felder_setzen`: Knopf im Dialog
„Aufbereiten & Publizieren“, `POST /api/library/[libraryId]/freigabe/wechsel` und das
Brücken-Werkzeug `freigabe_wechseln` (Recht Mitgestalten: Besitzerin, Co-Creators). Ablauf in
`src/lib/freigabe/freigabe-wechsel-ablauf.ts`:

- **Öffentlich → intern** nur nach Rückfrage (`RUECKFRAGE_ZU_INTERN`: öffentliche Adressen können
  schon kopiert sein; ohne `bestaetigt: true` antwortet der Server mit 409 und ändert nichts).
  Reihenfolge: (1) Dateien der Quelle unter `{library}/{books|sessions}/{quelle}/` auflisten;
  einzeln freigegebene Bilder bleiben — ihr Pfad ist der Hash des Bildes im Twin-Ordner, derselbe,
  den der nächste Ingest schreibt. (2) `freigabe: intern` in alle Twins, Adressen der zu löschenden
  Dateien heraus (Frontmatter-Felder, Listen, `binaryFragments[].url`; `fileId` bleibt). Vorher
  prüft der Drift-Guard alle Twin-Dateien; weicht eine ab, wird nichts geschrieben und nichts
  gelöscht. (3) Lesersicht: Medienadressen sofort heraus (`entferneAdressen`),
  `docMetaJson.freigabe = intern`, Chunks als Entwurf, dann ein Ingest-Auftrag aus der jüngsten
  Transformation. (4) Löschen, je Datei; was scheitert, steht im Ergebnis, ein erneuter Wechsel
  auf „intern“ räumt die Reste auf.
- **Intern → öffentlich** nur, wenn die Mindest-Freigabe der Library es erlaubt (je Datei nur
  strenger). Die Twins bekommen `freigabe: oeffentlich`; ist die Datei ingestiert, lädt ein
  Ingest-Auftrag Cover, Anhänge, Bilder und Original hoch. Bis er fertig ist, trägt die Lesersicht
  noch „intern“ und bleibt für Besucher verborgen — es gibt keinen Zustand, in dem Besucher
  „öffentlich“ ohne Medien sehen. Ohne Transformation verlangt das Ergebnis ausdrücklich eine neue
  Verarbeitung; fehlt ein Cover (bei „intern“ entsteht keins), nennt es die neue Transformation.
- **Mindest-Freigabe:** Wird sie erhöht, bleiben lockerere Dateien, wie sie sind; die Einstellungen
  listen sie (F1). Gewechselt wird jede einzeln.
- **Online-Verhalten unverändert:** Dateien mit „öffentlich“ oder ohne Feld, deren Freigabe niemand
  wechselt, durchlaufen keinen neuen Code-Pfad.

## Betroffene Felder

`coverImageUrl`, `speakers_image_url`, `authors_image_url`, `galleryImageUrls`,
`attachments_url` – alle Felder, die auf Binärdateien verweisen.

## Medienverzeichnis in der Lesersicht (`media_names` / `media_urls`)

Vorlagen dürfen eigene Bildfelder tragen, etwa Vorder- und Rückseite einer Karte. Sie stehen
nicht in der Liste oben und bleiben auch in der Lesersicht **Dateinamen**. Damit ein Leser ohne
Speicherzugang (öffentliche `doc-meta`-Route, Embed, fremde Anwendung) an das Bild kommt,
schreibt der Ingest in Phase 3 ein Verzeichnis in `docMetaJson`:

- `media_names` und `media_urls`, gleich lang, nach Dateiname sortiert — dasselbe Muster wie
  `attachments_names` / `attachments_url`.
- Aufgenommen wird ein **Bild-Fragment des eigenen Twins** genau dann, wenn sein Dateiname als
  Wert eines Feldes im Dokument steht. Was kein Feld nennt, steht nicht im Verzeichnis.
- Kein Feld wird umgeschrieben. Ins Frontmatter gelangt das Verzeichnis nie.
- Ohne Treffer fehlen beide Felder; ein leeres Verzeichnis wird nicht geschrieben.

Quelle: `src/lib/ingestion/medien-verzeichnis.ts` (reine Auswahlfunktion), Aufruf in
`src/lib/chat/ingestion-service.ts` nach der Auflösung der festen Medienfelder.

## Medienablage (Welle O2)

„Azure" in diesem Contract heißt seit Welle O2 **Medienablage**
(`src/lib/media/`). Welche Umsetzung gilt, entscheidet `KS_MEDIA_MODE`,
ausdrücklich gesetzt (fehlend oder unbekannt = Fehler):

- `azure` (Server): Azure Blob, Adressen sind Blob-URLs — unverändert.
- `lokal` (Desktop offline): Ordner `KS_MEDIA_DIR` auf dem Gerät, Adressen sind
  relative Pfade `/api/media/{library}/{bereich}/…`, unabhängig von Host und
  Port. Die Route prüft die Leserechte der Library (wie `doc-meta`); der
  Inbox-Bereich ist nie öffentlich.

Die Regel oben bleibt: Frontmatter trägt Dateinamen. Adressen der Ablage
entstehen erst in Phase 3 und stehen nur in `docMetaJson`. Neuer Code spricht
die Ablage über `createMediaStore` / `resolveMediaConfig` an, nie direkt
`@azure/storage-blob`, und fragt den Modus nicht selbst ab.

## Volltext über die Adresse (Welle Q1)

Eine Markdown-Datei kann für ein Original stehen, das nicht im Ordner liegt:
Feld `original_url` mit **genau einer** `http(s)`-Adresse. Liste, mehrere
Adressen, leerer Wert oder das alte `original_urls` sind Befunde, kein Raten.

- Das Transkript des Originals liegt am Twin **dieser Markdown-Datei**, mit dem
  bestehenden Schlüssel `(Quelle, transcript)` — kein eigener Schlüssel,
  Spiegel `_<Datei>.md/<Datei>.md`.
- Das Original wird nur in den Arbeitsspeicher geladen (`sichererAbruf`),
  an Mistral OCR geschickt und verworfen; weder Ordner noch Medienablage.
- Zustand im Frontmatter der Datei selbst: `fulltext_status`
  (`requested` | `done` | `failed`), bei `failed` `fulltext_error` mit Grund.
  Geschrieben wird zeilengenau (`setzeVolltextStatus`), nicht über den
  Serializer. `done` steht in der Datei, **bevor** das Transkript
  gespeichert wird — sonst wäre die Datei jünger als ihr Transkript.
- Transformation: Material ist die Datei, dahinter `## Volltext des
  Originals`. Ingestion: der Volltext ist Such-Anhang, auch bei 1:1-Ingest.

## Original ablegen und zeigen (Welle Q2)

Zwei Einstellungen, Vorgabe an der Library (`config.originalStorage`,
`config.originalDisplay`), Abweichung flach im Frontmatter der Datei
(`original_storage`, `original_display`). Es gilt Datei vor Library vor
Vorgabe; die Herkunft steht im Ergebnis (`datei` | `library` | `vorgabe`,
`src/lib/originale/originale.ts`). Ohne Wert gilt `keep` und `copy`, das
Verhalten vor Q2. Ein ungültiger Wert ist ein Fehler, widersprüchliche Werte
in mehreren Frontmattern einer Quelle auch.

| Einstellung | Werte | wirkt |
|---|---|---|
| `original_storage` | `keep` · `process_only` | bei der Erschließung |
| `original_display` | `link` · `copy` · `none` | beim Veröffentlichen |

**Upload-Regel (eine Entscheidung, `src/lib/originale/ablage-entscheidung.ts`):**

- Das **Original** (PDF, Anhänge als Original, Tonspur-Fragment) kommt nur in
  die Medienablage, wenn `copy` UND `keep` UND Freigabe `oeffentlich`.
- **Seitenbilder** (abgeleitet) nur bei `keep` und `oeffentlich`.
- Das **Cover** folgt allein der Freigabe.
- Jede Upload-Stelle fragt diese Entscheidung. Der Riegel-Test
  `tests/unit/originale/upload-stellen.test.ts` zählt die Stellen auf und
  schlägt an, wenn eine neue ohne Bindung dazukommt.
- Das Original-PDF hängt nicht mehr an `url`. Bestandsschutz: Ist nichts
  eingestellt und `url` gesetzt, bleibt der Upload aus wie vor Q2, mit
  Hinweis im Job-Log; wer die Kopie will, setzt `original_display: copy`.

**Logische Folgen, laut statt still:** `process_only` + `copy` ergibt keine
Kopie und keinen Link (Befund); `link` ohne `original_url` ergibt keinen Link
(Befund). Kein Ausweichen auf einen anderen Wert. Befunde stehen im
Ingest-Ergebnis und in `seite_pruefen`.

**Anzeige:** `original_display` steht in `docMetaJson`, sobald er nicht `copy`
ist. Buch- und Sitzungsansicht zeigen bei `link` den Link zum Original
(`original_url`), bei `copy` unsere Kopie wie bisher, bei `none` keinen Link
zum Original. Die Fundstelle (`source`, `source_url`) steht immer, wenn sie
bekannt ist. Eine gemeinsame Regel für alle Ansichten:
`packages/module-explorer/src/doc-meta/original-anzeige.ts`.

**Freigabe `intern`:** `original_url` und `source_url` stehen in
`NIE_BEI_INTERN` und verschwinden aus der Lesersicht wie `url` und
`attachments_url`, auch fremde Adressen.

## 3 Phasen (kanonische Benennung)

1. **Transkription** (Extract) – Quelldatei → maschinenlesbare Artefakte (PDF→Bilder+Text, Audio→Transkript-Markdown)
2. **Transformation** (Template) – Fragmente → Markdown + Frontmatter mit **Dateinamen** + `_source_files`
3. **Ingestion & Publishing** – Medien nach Azure publizieren, Dokument ins Werk ingestieren (RAG/Vector-Store)

**Achtung:** "Ingestion" = Phase 3 (ins Werk aufnehmen + publizieren), NICHT Phase 1.
Phase 1 heißt "Transkription" oder "Extract".

## Multi-Source: Wiki-Link-basiertes Sammel-Transkript

Bei mehreren Quelldateien wird **vor** der Transformation ein Composite-Markdown erzeugt:

1. Alle Quellen müssen transkribiert sein (Phase 1 pro Quelle)
2. **Leichtgewichtige Referenz-Datei** mit Obsidian-Wiki-Links wird erstellt
3. `_source_files` wird im Frontmatter gesetzt, `kind: composite-transcript`
4. Verfügbare Medien als Wiki-Links (inkl. `#`-Syntax für PDF-Fragmente)
5. **Keine Transkript-Kopien** in der persistierten Datei
6. Der JobWorker erkennt `kind: composite-transcript` und löst Wiki-Links **dynamisch** auf (MongoDB-first)
7. Die geflachte Version mit `<source>`-Blöcken wird **nie persistiert**, nur im Speicher erzeugt

### Wiki-Link-Syntax

- `[[datei.ext]]` → Direkte Datei im Verzeichnis
- `[[quelldatei.pdf#fragment.jpeg]]` → Binary Fragment aus Shadow-Twin

### Persistierte Form (Obsidian-kompatibel, < 1 KB)

```markdown
---
_source_files: ["praesentation.pdf", "interview.mp3"]
kind: composite-transcript
---
# Sammel-Transkript
## Quellen
- [[praesentation.pdf]]
- [[interview.mp3]]
## Verfügbare Medien
- [[max-mustermann.jpg]]
- [[praesentation.pdf#img-0.jpeg]]
```

### Resolution-Reihenfolge: MongoDB-first

1. MongoDB Shadow-Twin (binaryFragments, Transkripte) — immer verfügbar
2. Storage-Filesystem als Fallback

### Implementierung

- `buildCompositeReference()` → Erzeugt die persistierte Referenz-Datei
- `resolveCompositeTranscript()` → Löst Wiki-Links dynamisch auf (für LLM)
- `phase-shadow-twin-loader.ts` → Erkennt `kind: composite-transcript` und ruft Resolution auf

## Semantische Medien-Zuordnung

Sprechende Dateinamen ermöglichen automatische Zuordnung durch das LLM:
- `max-mustermann.jpg` → `speakers_image_url` für "Max Mustermann"
- `cover-klimaschutz.jpg` → `coverImageUrl`

Die Medien-Liste im Sammel-Markdown gibt dem LLM den Kontext.
Das Systemprompt weist an: "Ordne Bilder anhand ihrer Dateinamen zu."

## `_source_files` (PFLICHT)

Jede Transformation muss `_source_files` im Frontmatter enthalten:

```yaml
_source_files: ["praesentation.pdf", "interview.mp3", "bericht.pdf"]
```

**Rekonstruktion:** Quellen finden → transkribieren → binaryFragments auflösen.

## Upload-Regel

Hochgeladene Dateien müssen **zuerst im Store persistiert** und transkribiert werden,
bevor sie als Quelle verwendet werden können. Kein direkter Upload in die Transformation.

Für Medien-Zuordnung immer: `POST /api/library/{libraryId}/shadow-twins/upload-media`

**NICHT** `/api/creation/upload-image` (gibt Azure-URL zurück → Regelverstoß).

## Architektur-Prinzip: Experten zuerst

Neue Features zuerst im **File Preview Mode** (Experten) implementieren und testen.
Der **Creation Wizard** (Laien) baut darauf auf und nutzt dieselbe Library-Funktion.

## Checkliste

- [ ] Schreibt mein Code eine Azure-URL ins Frontmatter? → REFACTOREN
- [ ] Nutzt mein Code `/api/creation/upload-image`? → Auf `/shadow-twins/upload-media` umstellen
- [ ] Wird ein `binaryFragment` im Shadow-Twin registriert? → PFLICHT bei jedem Medien-Upload
- [ ] Enthält die Transformation `_source_files`? → PFLICHT für Rekonstruierbarkeit
- [ ] Werden Uploads zuerst im Store persistiert? → Kein direkter Upload in die Transformation
- [ ] Verwende ich "Ingestion" für Phase 1? → FALSCH, Phase 1 = "Transkription"
- [ ] Baue ich Multi-Source in den JobWorker? → FALSCH, Composite-Reference vorher erzeugen
- [ ] Kopiere ich Transkript-Inhalte in das Composite-Markdown? → FALSCH, nur Wiki-Links persistieren
- [ ] Listet das Sammel-Markdown verfügbare Medien mit Dateinamen auf? → PFLICHT für semantische Zuordnung

## Referenz

Detaillierte Analyse: `docs/media-lifecycle-architektur.md`
