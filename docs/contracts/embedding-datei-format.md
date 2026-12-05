> Format der Embedding-Datei `emb-<anbieter>-<modell>.bin` im Twin-Ordner (Name, Kopf, Vektoren, Lese-Regeln)
>
> **Gilt für:** `src/lib/library/embeddings/**`, `src/lib/library/embedding-bestand.ts`, `tests/unit/library/embeddings/**`

# Contract: Embedding-Datei `emb-<anbieter>-<modell>.bin`

[ADR 0015](../adr/0015-datei-ist-die-wahrheit.md): Die Datei ist die Wahrheit.
Die Vektoren eines Dokuments liegen als Datei neben seinem Twin, damit eine
Instanz ihren Index **ohne Embedding-Aufruf** aufbauen kann (Plan
`library-lebenszyklus`, E10, E19). Dieses Dokument ist die veröffentlichte
Beschreibung des Formats
([Gegenprüfung S6](../analysis/souveraenitaet-gegenpruefung.md)): Eine fremde
Software muss die Datei lesen können, ohne den Code von KnowledgeScout zu
kennen.

## §1 Ort und Name

- Die Datei liegt **im Twin-Ordner der Quelle** (`_<Quelldatei>/`), neben der
  Twin-Datei, die eingebettet wurde.
- Eine Datei **je Dokument und Modell**. Sätze verschiedener Modelle liegen
  nebeneinander; keine Software löscht den Satz eines Modells, das sie nicht
  eingestellt hat.
- Name: `emb-<anbieter>-<modell>.bin`, z. B. `emb-voyage-voyage-3-large.bin`.
  Der Name trägt **nie** den Namen der Quelle oder des Twins.
- Kurzschreibweise von Anbieter und Modell im Namen: Kleinbuchstaben; jede
  Folge anderer Zeichen als `a–z`, `0–9` wird zu **einem** Bindestrich;
  Bindestriche am Rand entfallen; höchstens 40 Zeichen je Teil. Die
  vollständigen Angaben stehen im Kopf — der Name ist nur ein Wegweiser.
- Sind je Quelle einmal mehrere Twins eingebettet (z. B. zwei Sprachen),
  folgt ein kurzes Kürzel: `emb-<anbieter>-<modell>-<kuerzel>.bin`. Welcher
  Twin gemeint ist, sagt verbindlich nur der Kopf (`twin`).

## §2 Aufbau der Datei

Alle Zahlen **little-endian**.

| Bytes | Inhalt |
|---|---|
| 0–7 | Kennung: die ASCII-Zeichen `KSEMBED` und ein Zeilenende (`0x0A`) |
| 8–11 | `N`: Länge des Kopfes in Bytes, vorzeichenlose 32-Bit-Zahl |
| 12 … 12+N−1 | Kopf: JSON (RFC 8259), UTF-8, am Ende mit Leerzeichen und einem Zeilenende aufgefüllt |
| 12+N … Ende | Vektoren, siehe §4 |

Der Schreiber füllt den Kopf so auf, dass die Vektoren an einer durch 8
teilbaren Stelle beginnen. Ein Leser darf sich darauf nicht verlassen; die
Stelle ist immer `12 + N`.

## §3 Kopf (Formatversion 1)

```json
{
  "format": "knowledgescout.embeddings",
  "formatVersion": 1,
  "geschriebenAm": "2026-12-05T10:00:00.000Z",
  "anbieter": "voyage",
  "modell": "voyage-3-large",
  "dimension": 2048,
  "zahlentyp": "float16",
  "twin": {
    "art": "transformation",
    "vorlage": "session-de",
    "sprache": "de",
    "fingerabdruck": "sha256:…"
  },
  "abschnitte": [
    { "id": "0", "art": "abschnitt", "text": "…", "start": 0, "ende": 950, "seite": 1, "ueberschrift": "…" },
    { "id": "dokument", "art": "dokument" }
  ]
}
```

| Feld | Typ | Pflicht | Bedeutung |
|---|---|---|---|
| `format` | Text | ja | Immer `knowledgescout.embeddings`. |
| `formatVersion` | ganze Zahl ≥ 1 | ja | Version dieses Contracts. |
| `geschriebenAm` | ISO-8601-Zeitpunkt | ja | Wann die Datei geschrieben wurde. Zählt beim Vergleich zweier Fassungen nicht mit. |
| `anbieter` | Text | ja | Anbieter des Modells, vollständig. |
| `modell` | Text | ja | Name des Modells, vollständig, wie er dem Anbieter genannt wurde. |
| `dimension` | ganze Zahl ≥ 1 | ja | Zahl der Werte je Vektor. |
| `zahlentyp` | `float16` \| `float32` | ja | Kodierung der Werte, siehe §4. |
| `twin.art` | `transformation` \| `transcript` | ja | Art des eingebetteten Twins. |
| `twin.vorlage` | Text | bei `transformation` | Vorlage der Transformation. |
| `twin.sprache` | Text | bei `transformation` | Zielsprache der Transformation. |
| `twin.fingerabdruck` | `sha256:<64 Hex-Zeichen>` | ja | Fingerabdruck des eingebetteten Twins, siehe §6. |
| `abschnitte` | Liste | ja | Ein Eintrag je Vektor, **in der Reihenfolge der Vektoren**. |

Je Eintrag in `abschnitte`:

| Feld | Typ | Pflicht | Bedeutung |
|---|---|---|---|
| `id` | Text | ja | Eindeutig in der Datei. Abschnitte tragen ihre laufende Nummer als Text (`"0"`, `"1"` …), Kapitel `kapitel-<chapterId>` (seit 05.12.2026; vorher war `kapitel-<nummer>` beschrieben, geschrieben wurde so nie eine Datei), der Dokument-Vektor `dokument`. |
| `art` | `abschnitt` \| `kapitel` \| `dokument` | ja | `abschnitt`: Textabschnitt des Dokuments. `kapitel`: Zusammenfassung eines Kapitels. `dokument`: ein Vektor für das ganze Dokument (Suche nach Dokumenten). |
| `text` | Text | bei `abschnitt`, `kapitel` | Der Text, der zu diesem Vektor gehört. |
| `start`, `ende` | ganze Zahl | nein | Zeichenpositionen **im eingebetteten Text**, siehe unten. |
| `seite` | ganze Zahl | nein | Seite der Quelle, auf der die Mitte des Abschnitts liegt. |
| `ueberschrift` | Text | nein | Überschrift, unter der der Abschnitt steht. |
| `felder` | Objekt | nein; bei `kapitel` mit `chapterId` | Weitere Angaben des Abschnitts, z. B. die Herkunft aus dem Anhang einer verbundenen Quelle (`sourceType`, `anhangIndex`, `anhangTitle`, `anhangQuelle`). Bei `kapitel`: `chapterId` (Pflicht, gleich dem Teil der `id` nach `kapitel-`), `chapterTitle`, `chapterOrder`, `startChunk`, `endChunk`, `keywords`, soweit der Index sie führt. |

**Warum der Text in der Datei steht.** Die Abschnitte schneidet der Dienst,
der einbettet. Eingebettet wird nicht die Twin-Datei allein, sondern ein Text
aus Metadaten-Vorspann, Body des Twins und gegebenenfalls einem Anhang aus
verbundenen Quellen; `start` und `ende` zählen in **diesem** Text. Ohne die
Texte ließen sich die Abschnitte nicht wiederherstellen, ohne den Dienst
erneut zu fragen. Die Datei reicht deshalb allein, um die Abschnitte eines
Dokuments in einen Index zu stellen (Owner 05.12.2026).

Was **nicht** im Kopf steht: die Facetten des Dokuments (Jahr, Autoren,
Themen …). Sie stehen im Frontmatter des Twins und werden beim Aufbau von
dort an die Abschnitte kopiert.

Für Leser gilt wie bei der Library-Datei: **Unbekannte Schlüssel bleiben
erhalten**; neue optionale Schlüssel erhöhen die Formatversion nicht.

## §4 Vektoren

- `abschnitte.length × dimension` Werte, zeilenweise: zuerst alle Werte des
  ersten Eintrags, dann des zweiten, und so fort.
- `float16`: IEEE 754 binary16 (2 Bytes je Wert, entspricht `halfvec`).
  KnowledgeScout schreibt in diesem Typ (E10: rund 4 KB je Abschnitt bei 2048
  Werten). `float32`: IEEE 754 binary32 (4 Bytes je Wert); wird gelesen.
- Die Datei ist genau `12 + N + abschnitte.length × dimension × Bytes je
  Wert` lang. Nicht endliche Werte (NaN, unendlich) werden nicht geschrieben.

## §5 Lesen (kein stiller Fallback)

`leseEmbeddingKopf` / `leseEmbeddingDatei` weisen mit `EmbeddingDateiFehler`
ab, statt zu raten:

- Kennung fehlt, Kopf ist kein gültiges JSON, `format` weicht ab, ein
  Pflichtfeld fehlt oder hat den falschen Typ, eine `id` kommt doppelt vor;
- die Dateilänge passt nicht zu Kopf und Zahlentyp;
- `formatVersion` **größer** als die der Anwendung → Fehler mit dem Hinweis,
  die Anwendung zu aktualisieren.

Beim Aufbau nimmt eine Instanz den Satz, dessen `anbieter` und `modell` zum
eingestellten Modell der Library passen. Fehlt er, **meldet** sie das; sie
weicht nicht auf den Satz eines anderen Modells aus (E19). Sätze verschiedener
Modelle werden nie in einem Vektorraum gemischt.

**Aufbau (Stufe 2, `bibliothek_aus_verzeichnis`, `src/lib/library/aufbau-dokument.ts`):**
Eingelesen wird nur eine Datei, deren `twin` genau die Transformation nennt,
die im Twin-Ordner `indexed: true` vermerkt, und deren `fingerabdruck` zum
Text dieser Twin-Datei passt; sonst `embedding-veraltet`. Weicht `dimension`
von der Library ab, ist das ein Fehler. Abschnitte der Art `abschnitt` werden
zu Chunks (`id` = laufende Nummer, `text`, `start`/`ende`, `seite`,
`ueberschrift`, `felder` unverändert), der Eintrag `dokument` zum
Dokument-Vektor. Einträge der Art `kapitel` werden zu Kapitel-Vektoren
(`kind: chapterSummary`, `_id` = `<fileId>-chap-<chapterId>`, die Angaben aus
`felder` auf oberster Ebene, `src/lib/ingestion/kapitel-vektoren.ts`) — in
derselben Form, die die Route `upsert-file` schrieb; den
Veröffentlichungs-Status spiegelt der Ingest danach wie an den Abschnitten.
Fehlt `felder.chapterId` oder passt sie nicht zur `id`, wird die Datei mit
Grund abgewiesen, nicht teilweise übernommen
(`src/lib/ingestion/vorberechnete-einbettung.ts`). Der heutige Ingest bettet
selbst keine Kapitel ein; Kapitel-Vektoren im Bestand stammen aus
`upsert-file`. Bis 05.12.2026 scheiterte das Schreiben der Datei für solche
Dokumente (Kapitel-Vektoren tragen keinen `chunkIndex`).

## §6 Fingerabdruck des Twins

`twin.fingerabdruck` = `sha256:` + SHA-256 (hexadezimal, klein) über den Text
der Twin-Datei nach diesen Schritten:

1. Den Frontmatter-Block am Anfang entfernen (von der ersten Zeile `---` bis
   einschließlich der nächsten Zeile `---`), samt einer BOM davor.
2. Zeilenenden `CRLF` zu `LF` machen.
3. Leerraum am Anfang und am Ende entfernen.
4. Als UTF-8 kodieren.

Das Frontmatter zählt bewusst nicht mit: Kuration (`twin_status`,
`verified_by`) und Veröffentlichungsstand (`indexed`, `publication_status`)
ändern den Kopf des Twins, nicht den eingebetteten Text.

Stimmt der Fingerabdruck nicht mit dem Twin im Ordner überein, ist der Satz
**veraltet**. Eine Instanz meldet das und erzeugt ihn nur auf Anforderung neu.

## §7 Schreiben

- Geschrieben wird aus dem Stand des Index der Instanz, **ohne
  Embedding-Aufruf** (`gleicheEmbeddingsAb`). Bedienung: Brücken-Werkzeuge
  `verzeichnis_pruefen` (`embeddingsPruefen`) und `verzeichnis_schreiben`
  (`embeddings: true`), für alle Libraries `scripts/verzeichnis-bestand.ts`.
- **Anbieter**: das Feld `chat.embeddings.embeddingProvider` der Library;
  fehlt es, die feste Tabelle bekannter Modelle (`embeddings/name.ts`). Ein
  unbekanntes Modell ohne Feld ist ein Fehler.
- **Modell und Dimension** kommen aus der Library. Jeder Vektor wird gegen
  die Dimension geprüft; bei Abweichung wird für das Dokument nichts
  geschrieben.
- **Twin-Stand**: Der Index vermerkt nicht, welcher Stand des Twins
  eingebettet wurde. Die Datei entsteht nur, wenn sich belegen lässt, dass es
  der heutige Text ist — der Twin ist nicht jünger als der Ingest, oder der
  beim Ingest abgelegte Body stimmt (ohne Linkziele) mit dem Twin überein,
  oder eine vorhandene Datei trägt denselben Fingerabdruck. Sonst steht das
  Dokument als `nicht-belegbar` im Ergebnis; `index_aktualisieren` stellt
  den Beleg her.
- Welcher Twin zum Index-Eintrag gehört, wird nur gewählt, wenn es eindeutig
  ist (`index-twin.ts`).
- Gleicher Inhalt wird nicht neu geschrieben. Eine vorhandene, nicht lesbare
  Datei desselben Namens wird ersetzt; das Ergebnis nennt den Grund.
- Voraussetzung: Die Twins liegen im Verzeichnis (`twins.exportOffen` ist
  `false`), siehe `shadow-twin-contracts` §4.

**Seit Stufe 2:** Der Ingest schreibt die Datei des Dokuments selbst
(`src/lib/library/verzeichnis-nachziehen.ts`, derselbe Weg wie
`verzeichnis_schreiben`). Scheitert das, bleibt der Ingest gültig; das
Ergebnis (`verzeichnis`) und das Log nennen den Grund, `verzeichnis_pruefen`
zeigt den Abstand. Das Aufbauen des Index **aus** den Dateien macht
`bibliothek_aus_verzeichnis`. Bei einer Sammeldatei vermerkt es vorher die
Quellen aus `_source_files` der Twin-Datei als `compositeSources`
(`src/lib/library/aufbau-quellen.ts`), wie es sonst der Transformations-Job tut;
daraus rechnet der Ingest Anhänge, Folienbilder und Cover der Quellen. Fehlt
eine Quelle im Ordner, wird das Dokument nicht aufgebaut (Fehler in der Zeile).
Trägt die Twin-Datei kein `_media_files` (Twins vor dem 07.11.2026), nimmt der
Aufbau die Liste aus der Sammeldatei im Ordner; daraus kommt das Cover.

## §8 Neue Formatversion

1. `EMBEDDING_DATEI_VERSION` in `embeddings/format.ts` erhöhen.
2. Der Leser liest weiterhin **alle** älteren Versionen; ein Test je alter
   Version belegt das.
3. Diesen Contract um den Abschnitt der neuen Version ergänzen. Die
   Beschreibung alter Versionen bleibt stehen.
