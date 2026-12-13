---
name: buch-im-agenten
description: ENTWURF — Ein einzelnes langes Werk (Buch, Sammelband, Bericht) im Agenten transformieren statt auf dem Server — der Agent liest die Transkript-Datei des Shadow Twins im lokalen Library-Ordner (nicht das PDF), fasst Kapitel in Subagenten zusammen und legt die rohe Antwort über die KnowledgeScout-MCP-Brücke vor (transformation_vorbereiten, transformation_vorlegen); Gerüst, Seiten, Kapitel, Titelbild und Frontmatter rechnet der Server. Diesen Skill verwenden, wenn der Anwender ausdrücklich ein Buch „im Agenten", „mit Claude", „mit einem günstigeren Modell" oder „lokal" verarbeiten will und der Library-Ordner lokal erreichbar ist. Für Stapel und den Normalfall bleibt transformation_starten.
---

# Ein Buch im Agenten transformieren (Entwurf)

Stand 13.12.2026, Werkzeugsatz 2.126.0. **Entwurf zur Erprobung** — noch an
keinem echten Werk abgenommen. Der Weg ist freiwillig: Der Anwender
entscheidet je Werk, ob der Server rechnet (`transformation_starten`, auch im
Stapel) oder ein Agent die Denkarbeit leistet.

## Grundsatz

Der Agent denkt, der Server rechnet die Regeln. Über die Brücke gehen nur
zwei Dinge: die Vorbereitung (Vorlage, Plan) und die fertige Antwort.

**Gearbeitet wird mit dem Transkript, nicht mit dem Original.** Der Wortlaut
kommt aus der Transkript-Datei des Shadow Twins im lokalen Library-Ordner
(`_<Quelldatei>/<Basisname>.md`). Der Skill passt deshalb nur, wo dieser
Ordner auf dem Rechner des Agenten liegt (lokale Library oder synchronisierter
Ordner) und die Twins dort als Dateien stehen, nicht nur in der Datenbank.
Fehlt die Datei, fragt der Agent den Anwender — er wechselt nie von sich aus
auf das PDF oder auf einen anderen Weg (Schritt 2).

- Der Agent liefert: die Einträge des Inhaltsverzeichnisses, je Schlüssel eine
  Zusammenfassung, die Felder der Vorlage für das ganze Werk.
- Der Server macht daraus: Gerüst mit Seiten, `chapters`, `toc`, `pages`,
  Überblicksebene, Titelbild, Frontmatter, Twin, optional Galerie-Eintrag.
- Der Agent baut **nie** selbst `chapters`, `toc`, Seitenzahlen, ein Titelbild
  oder Frontmatter, und schreibt nichts in `_`-Ordner. Was die Vorlage nicht
  fragt, lehnt der Server ab.

## Voraussetzungen

1. Die Quelle ist erschlossen (Transkript am Twin; sonst `quelle_erschliessen`).
2. Der Library-Ordner ist lokal lesbar. Den lokalen Pfad der Library-Wurzel
   kennen (Arbeitsverzeichnis, Angabe des Anwenders); ist er unklar, fragen.
   In einer Cloud-Sitzung ohne diesen Ordner: Rückfrage wie in Schritt 2.
3. Vorlage steht fest (`vorlagen_auflisten`); weglassen = Standard der Library.
4. Mit dem Anwender klären: **welches Modell** die Zusammenfassungen schreibt
   (z. B. ein kleines für die Kapitel, das Hauptmodell für das Ganze) und ob
   nach dem Vorlegen gleich ingestiert wird (`ingest: true`) oder erst
   geprüft.
5. Nicht möglich: Markdown-Quellen, Sammeldateien, Büro-Libraries — dort
   `transformation_starten`.

## Ablauf

### 1. Vorbereiten

`transformation_vorbereiten` mit `libraryId`, `sourceId` | `quellPfad`,
`vorlage`. Die Antwort nennt `weg`, `vorlageInhalt`, `felder`,
`korrekturhinweis` und `transkript { zeichen, seiten, fingerabdruck, datei }`.
Den Fingerabdruck merken; `transkript.datei` braucht Schritt 2. Ein `korrekturhinweis` stammt vom Anwender und ist
verbindlich: Er geht den Regeln der Vorlage vor (Schritt 6 bzw. die Felder
beim Weg `ein_aufruf`).

- `weg: "ein_aufruf"` → Schritt 2, dann direkt Schritt 7.
- `weg: "buch"` → Schritte 2 bis 6. Den Weg wählt der Server (`wegGrund`),
  nicht der Agent.

### 2. Transkript-Datei suchen — zuerst im Library-Ordner

`transkript.datei` aus Schritt 1 sagt, was im Speicher liegt:
`{ vorhanden, pfad, stand, hinweis }`. `pfad` ist library-relativ, z. B.
`Ordner/_Werk.pdf/Werk.md`. Seiten sind mit `--- Seite N ---` markiert.

Die Datei gilt als gefunden, wenn alle drei Punkte stimmen:

1. `vorhanden: true` und `stand: "gleich"` (die Datei trägt den Stand der
   Datenbank, gegen den der Server prüft).
2. Die Datei liegt lokal unter `<Library-Wurzel>/<pfad>` und ist lesbar.
3. Ihre höchste Seitennummer ist `transkript.seiten`, ihre Länge liegt nahe
   bei `transkript.zeichen`. Sonst ist die lokale Kopie nicht der Stand des
   Speichers (Synchronisierung läuft noch oder steht).

Dann mit dieser Datei arbeiten, weiter mit Schritt 3.

**Nicht gefunden → anhalten und den Anwender fragen.** Den Grund nennen
(`hinweis` des Servers, fehlender lokaler Ordner, abweichende Kopie) und die
Wahl vorlegen. Nichts davon ohne ausdrückliche Antwort tun:

| Wahl | Was geschieht | Was der Anwender wissen muss |
|---|---|---|
| Datei bereitstellen | `twins_synchronisieren` (preset `export`) für den Ordner, Synchronisierung abwarten, Schritt 1 neu | der vorgesehene Weg; schreibt in den Library-Ordner |
| Wortlaut über die Brücke | `transformation_vorbereiten` mit `seiten: { von, bis }`, höchstens 250.000 Zeichen je Aufruf | derselbe Wortlaut, aber das ganze Buch geht über die Brücke |
| Original-PDF lesen | der Agent liest die Seiten aus dem PDF | **Warnung**: anderer Wortlaut als das Transkript, deutlich mehr Aufwand je Seite; die Suche des Servers nach Startseiten läuft weiter im Transkript |
| Server rechnen lassen | `transformation_starten` | kostet Modellaufrufe des Servers, braucht keinen lokalen Ordner |

Wählt der Anwender das Original-PDF: Das Verzeichnis kommt trotzdem aus
`verzeichnis.text` (Schritt 3), der Plan vom Server. „Seite N" heißt die N-te
Seite der PDF-Datei, nicht die gedruckte Seitenzahl. Vor dem Start an zwei
Seiten prüfen, dass PDF-Seite N und `seiten: { von: N, bis: N }` denselben
Text tragen; stimmt das nicht, abbrechen und es dem Anwender sagen. In der
`begruendung` beim Vorlegen steht, dass aus dem Original gelesen wurde.

### 3. Verzeichnis lesen, Plan holen (nur Buch)

`verzeichnis.text` nach `anweisungen.geruest` in Einträge lesen
(`title` wörtlich, `level` 1–3, `page` laut Verzeichnis oder `null`, `author`,
`art`). Das macht der Hauptagent selbst; es ist ein kurzer Text.

Dann `transformation_vorbereiten` erneut, mit `verzeichnis: [Einträge]`. Die
Antwort ist der Plan:

- `geruest` — je Eintrag `vonSeite`, `bisSeite`, `schluessel`
  (`null` = Apparat, bekommt keine Zusammenfassung).
- `plan.stuecke` — Schlüssel `k<n>` (ganzes Kapitel) oder `k<n>-<m>`
  (Abschnitt eines überlangen Kapitels), je mit Seitenbereich.
- `plan.teile` — Schlüssel `t<n>`, je mit `aus` (Schlüssel der Bestandteile)
  und gegebenenfalls `einleitung` (Seiten im Wortlaut).
- `plan.erwartet` — alle Schlüssel, die eine Zusammenfassung brauchen.
- `befunde` — etwa verworfene Einträge, deren Titel nicht wörtlich im
  Verzeichnis steht. Dann den Titel wörtlich übernehmen und den Plan neu
  holen. Befunde zu Startseiten dem Anwender nennen.

### 4. Stücke zusammenfassen (Subagenten)

Die Stücke der Reihe nach zu Paketen bündeln (zusammen höchstens
`fensterZeichen` Wortlaut je Paket) und je Paket einen Subagenten starten.
Jeder Subagent bekommt:

- den Wortlaut von `anweisungen.fenster` als Auftrag,
- seine Schlüssel mit Titel, Autorin/Autor und Seitenbereich,
- den lokalen Pfad der Transkript-Datei aus Schritt 2 (er liest nur seine
  Seiten; nicht das PDF),
- eine Zieldatei in einem lokalen Arbeitsordner **außerhalb der Library**:
  `{ "k3": { "summary": "…", "keywords": ["…"] }, … }`.

Subagenten brauchen keine Brücke. Regeln wie auf dem Server: rein extraktiv,
je Stück 4–8 vollständige Sätze, 5–12 Schlagwörter wörtlich aus dem Stück,
nichts aus anderen Kapiteln, in der Zielsprache.

### 5. Teile zusammenfassen

Erst die Teile mit `grund: "ueberlang"`, dann die mit
`grund: "unterkapitel"`. Eingabe je Teil: die Zusammenfassungen unter `aus`
in Reihenfolge, davor — wenn genannt — der Wortlaut der `einleitung`
(gekappt auf `maxZeichen`). Auftrag: `anweisungen.teile`. Auch das kann ein
Subagent; die Eingabe ist klein.

### 6. Das Ganze (Hauptagent)

Eingabe: der Vorspann (Seiten 1 bis `plan.vorspann.bisSeite` im Wortlaut,
gekappt) und das Gerüst mit allen Zusammenfassungen. Daraus die `felder` von
`vorlageInhalt` beantworten — Metadaten aus dem Vorspann, `summary`, `teaser`
und Fließtext nur aus den Zusammenfassungen, gleichmäßig über alle Hauptteile.

### 7. Antwort bauen und vorlegen

Die Antwort als Datei zusammensetzen (Skript, nicht abtippen):

```json
{
  "felder": { "title": "…", "summary": "…" },
  "buch": {
    "verzeichnis": [ { "title": "…", "level": 1, "page": 5, "author": "", "art": "inhalt" } ],
    "zusammenfassungen": { "k1": { "summary": "…", "keywords": ["…"] }, "t3": { "summary": "…", "keywords": [] } }
  }
}
```

`buch` nur beim Weg `buch`; `verzeichnis` genau das aus Schritt 3. Vor dem
Vorlegen selbst prüfen: jeder Schlüssel aus `plan.erwartet` vorhanden, keine
weiteren, jede Zusammenfassung mindestens vier Sätze.

`transformation_vorlegen` mit `transkriptFingerabdruck`, `modell`
(`<anbieter>/<name>` des Modells, das die Zusammenfassungen schrieb — ehrlich,
es steht als `llm_model` im Twin), `begruendung` und entweder

- `antwortPfad`: die Datei liegt im Library-Ordner (lokal geschrieben,
  synchronisiert) — der sparsame Weg bei Büchern, oder
- `antwort`: inline.

Eine Ablehnung (`abgelehnt: true`, `fehler`) legt keinen Job an. Nur die
genannten Schlüssel oder Felder nacharbeiten, erneut vorlegen. Gibt der
Wortlaut eines Stücks keine vier Sätze her: nicht auffüllen, sondern
`kurzAnnehmen: true` — das steht dann als Befund im Job.

### 8. Prüfen und aufräumen

`job_status`: Ereignis `vorgelegt_angenommen`, danach die üblichen Befunde
(Titelbild, Anhänge bei Ingest). Ergebnis mit `artefakt_lesen` oder
`dokument_lesen` ansehen: Kapitelzahl, Überblicksebene, `llm_model`,
`generated_by`. Die Antwort-Datei aus dem Library-Ordner und den lokalen
Arbeitsordner löschen.

## Was der Anwender wissen muss

- Eine vorhandene Transformation derselben Vorlage wird ersetzt.
- Die Kosten des Agenten stehen nicht in `erschliessung_verbrauch_lesen`; der
  Job selbst ruft kein Sprachmodell.
- Im Twin steht, wer es war: `llm_model: <modell>`,
  `generated_by: claude/<name>`.
- Vergleich mit dem Server-Lauf: dasselbe Werk unter einer zweiten Vorlage
  (Kopie mit anderem Namen) über `transformation_starten` rechnen lassen, dann
  liegen beide Fassungen nebeneinander am Twin.
