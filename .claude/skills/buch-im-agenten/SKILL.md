---
name: buch-im-agenten
description: ENTWURF — Ein einzelnes langes Werk (Buch, Sammelband, Bericht als PDF) im Agenten transformieren statt auf dem Server — der Agent liest das Transkript lokal, fasst Kapitel in Subagenten zusammen und legt die rohe Antwort über die KnowledgeScout-MCP-Brücke vor (transformation_vorbereiten, transformation_vorlegen); Gerüst, Seiten, Kapitel, Titelbild und Frontmatter rechnet der Server. Diesen Skill verwenden, wenn der Anwender ausdrücklich ein Buch „im Agenten", „mit Claude", „mit einem günstigeren Modell" oder „lokal" verarbeiten will. Für Stapel und den Normalfall bleibt transformation_starten.
---

# Ein Buch im Agenten transformieren (Entwurf)

Stand 13.12.2026, Werkzeugsatz 2.126.0. **Entwurf zur Erprobung** — noch an
keinem echten Werk abgenommen. Der Weg ist freiwillig: Der Anwender
entscheidet je Werk, ob der Server rechnet (`transformation_starten`, auch im
Stapel) oder ein Agent die Denkarbeit leistet.

## Grundsatz

Der Agent denkt, der Server rechnet die Regeln. Über die Brücke gehen nur
zwei Dinge: die Vorbereitung (Vorlage, Plan) und die fertige Antwort.

- Der Agent liefert: die Einträge des Inhaltsverzeichnisses, je Schlüssel eine
  Zusammenfassung, die Felder der Vorlage für das ganze Werk.
- Der Server macht daraus: Gerüst mit Seiten, `chapters`, `toc`, `pages`,
  Überblicksebene, Titelbild, Frontmatter, Twin, optional Galerie-Eintrag.
- Der Agent baut **nie** selbst `chapters`, `toc`, Seitenzahlen, ein Titelbild
  oder Frontmatter, und schreibt nichts in `_`-Ordner. Was die Vorlage nicht
  fragt, lehnt der Server ab.

## Voraussetzungen

1. Die Quelle ist erschlossen (Transkript am Twin; sonst `quelle_erschliessen`).
2. Vorlage steht fest (`vorlagen_auflisten`); weglassen = Standard der Library.
3. Mit dem Anwender klären: **welches Modell** die Zusammenfassungen schreibt
   (z. B. ein kleines für die Kapitel, das Hauptmodell für das Ganze) und ob
   nach dem Vorlegen gleich ingestiert wird (`ingest: true`) oder erst
   geprüft.
4. Nicht möglich: Markdown-Quellen, Sammeldateien, Büro-Libraries — dort
   `transformation_starten`.

## Ablauf

### 1. Vorbereiten

`transformation_vorbereiten` mit `libraryId`, `sourceId` | `quellPfad`,
`vorlage`. Die Antwort nennt `weg`, `vorlageInhalt`, `felder`,
`korrekturhinweis` und `transkript { zeichen, seiten, fingerabdruck }`. Den
Fingerabdruck merken. Ein `korrekturhinweis` stammt vom Anwender und ist
verbindlich: Er geht den Regeln der Vorlage vor (Schritt 6 bzw. die Felder
beim Weg `ein_aufruf`).

- `weg: "ein_aufruf"` → Schritt 2, dann direkt Schritt 7.
- `weg: "buch"` → Schritte 2 bis 6. Den Weg wählt der Server (`wegGrund`),
  nicht der Agent.

### 2. Wortlaut lesen — lokal, nicht über die Brücke

Das Transkript liegt als Spiegel-Datei im Twin-Ordner neben der Quelle:
`_<Quelldatei>/<Basisname>.md` (z. B. `_Werk.pdf/Werk.md`). Seiten sind mit
`--- Seite N ---` markiert. Prüfen: Die höchste Seitennummer muss
`transkript.seiten` entsprechen; weicht sie ab, ist die Datei nicht der Stand
des Servers — dann nicht lokal lesen.

Ohne Dateizugriff: `transformation_vorbereiten` mit `seiten: { von, bis }`
(höchstens 250.000 Zeichen je Aufruf). Nicht das PDF selbst lesen: Die
Seitenzählung des Servers folgt dem Transkript.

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
- den Pfad der Transkript-Datei (er liest nur seine Seiten),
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
