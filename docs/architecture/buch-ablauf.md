# Buch-Ablauf: Kapitelgerüst aus der Quelle, Zusammenfassungen in Fenstern

Stand 12.12.2026 · Code: `src/lib/external-jobs/buch/` · Tests: `tests/unit/external-jobs/buch/`

## Wozu

Lange Werke (Bücher, Sammelbände, Berichte mit Inhaltsverzeichnis) in **einem**
Modellaufruf zu transformieren, liefert ein lückenhaftes Kapitelgerüst mit
falschen Seiten, Zusammenfassungen, die am Anfang des Werks kleben („Lost in the
Middle“), und ab etwa 700 Seiten einen Kontextüberlauf. Der Buch-Ablauf teilt
die Arbeit so auf, dass kein Aufruf das ganze Werk sieht.

## Einschalten

Festes Feld in der Vorlage der Library:

```yaml
chapters_from_source: true        # Pflicht für den Ablauf; nur true/false, sonst Fehler
chapters_window_chars: 200000     # optional, Fenstergröße in Zeichen (Vorgabe 200000 ≈ 50.000 Tokens)
```

Ohne das Feld läuft die Template-Phase wie bisher (ein Aufruf).

## Weiche: wann der Ablauf wirklich läuft

Der Schalter **erlaubt** den Buch-Ablauf; ob er läuft, entscheidet das
Dokument (`buch-weiche.ts`). Geprüft wird in dieser Reihenfolge:

| Bedingung | Sonst (ein Aufruf wie bisher) |
|---|---|
| Seitenmarker `--- Seite N ---` vorhanden (PDF-Extraktion) | `keine_seitenmarker` — Audio, Video, Webseite, Markdown |
| Seitentext länger als ein Fenster | `passt_in_ein_fenster` — Broschüre, Artikel, kurzes PDF |
| Inhaltsverzeichnis in den vorderen Seiten gefunden | `kein_inhaltsverzeichnis` — langes Werk ohne Verzeichnis |

Ein Verzeichnis erkennt der Code an der Überschrift („Inhalt", „Contents" …)
und mindestens zwei Zeilen, die auf eine Seitenzahl enden — auch als
Markdown-Tabelle (`|  Titel | 55  |`), wie die Extraktion Verzeichnisse mit
Spalten schreibt (Befund 13.12.2026: drei Bücher liefen deshalb mit einem Aufruf).

Die Entscheidung steht mit Grund, Zeichen, Seiten und Fenstergröße als
Ereignis `buch_ablauf_entscheidung` im Job — auch dann, wenn der bisherige
Weg genommen wird; `job_status` zeigt es unter `ereignisse`. Ein Ausweichen auf die Markdown-Überschriften gibt es nicht:
ohne Verzeichnis kein verlässliches Gerüst, also der bisherige Weg, sichtbar
begründet.

## Schritte

1. **Gerüst.** Der Code findet das Inhaltsverzeichnis in den vorderen Seiten
   (die Weiche hat es schon gefunden). Ein kleiner Aufruf liest die Einträge (Titel
   wörtlich, Ebene, gedruckte Seite, Autorin/Autor, `inhalt`/`apparat`).
   Der Code prüft danach:
   - Titel, die nicht wörtlich im Verzeichnis stehen, werden verworfen (Befund).
   - Gedruckte Seiten werden über den häufigsten Versatz zu PDF-Seiten
     (`--- Seite N ---`), die Startseite ist die Fundstelle der Überschrift im
     Text (`startPageQuelle: ueberschrift`), ohne Fundstelle die gerechnete Seite
     (`inhaltsverzeichnis`, Befund).
   - Endseite = Start des nächsten Eintrags gleicher oder höherer Ebene − 1.
2. **Fenster.** Kapitel ohne Unterkapitel (kein Apparat) werden der Reihe nach
   zu Blöcken bis `chapters_window_chars` gebündelt; ein Aufruf je Block fasst
   jedes Kapitel einzeln zusammen (4–8 Sätze, extraktiv). Kapitel über der
   Grenze werden an Seitengrenzen in Abschnitte geteilt.
3. **Nachfrage.** Fehlt eine Zusammenfassung oder hat sie weniger als vier
   Sätze, folgt EIN gezielter Aufruf nur für diese Einträge. Was danach fehlt,
   ist ein Befund.
4. **Teile.** Überlange Kapitel (aus ihren Abschnitten) und Kapitel mit
   Unterkapiteln (aus Einleitung + Zusammenfassungen der Nachfahren).
5. **Ganzes.** Die Vorlage der Library bekommt den Vorspann (Seiten bis zum
   Ende des Verzeichnisses, wörtlich: Titelei, Impressum) und das Gerüst mit
   allen Zusammenfassungen. Aus der Vorlage werden für diesen Aufruf
   `chapters`, `toc` und `coverImageUrl` entfernt; ein Hinweis erklärt die
   Eingabe. **Gliederung und Länge von `bodyResponse` bestimmt allein die
   Vorlage** — der Code gibt keine Gliederung vor.

Für einen Sammelband mit 385 Seiten ergibt das rund 1 + 5–6 + 1–2 + 1 Aufrufe.
Alle laufen über `runTemplateTransform` mit der Korrelation des Jobs; Tokens und
Kosten stehen in `erschliessung_verbrauch_lesen` unter `transformation`.

## Ergebnis im Frontmatter

- `chapters`: je Eintrag `title, level, order, overview, startPage, endPage,
  pageCount, startEvidence, summary, keywords, author?, startPageQuelle`
- `toc`: `title, page` (gedruckte Seite, sonst PDF-Seite), `level`
- `pages`: letzte Seite laut Marker
- `coverImageUrl`: nie vom Modell. Ein Bild auf PDF-Seite 1 (Scan) ist der
  Umschlag; sonst entscheidet die Pipeline. Ein bisheriges Cover, das im
  Fließtext des Transkripts steht (z. B. ein Lizenz-Logo im Impressum), wird
  nicht weitergetragen. Ohne Bild auf Seite 1 nimmt der Ingest die erste Seite
  aus dem Twin-Ordner: das Seitenrendering `page_001.*` vor der Vorschau
  `preview_001.jpg`. `cover_source` nennt `own_pdf` mit `datei`, `page` und
  `aufloesung` (`hoch` | `vorschau`). Die Vorschau reicht für Karte und
  Detailseite; hochaufgelöste Seitenbilder werden bewusst nicht erzeugt
  (Speicherplatz), ihr Fehlen ist kein Befund. Die Herkunft steht auch im Meta-Dokument (`cover_source`);
  ein so gerechnetes Cover trägt die Template-Phase beim nächsten Lauf nicht
  ins Frontmatter weiter, der Ingest rechnet es neu
  (`src/lib/ingestion/cover-herkunft.ts`).
- Auch im Ein-Aufruf-Weg einer Buch-Vorlage verwirft die Transformation ein
  vom Modell gewähltes Bild aus dem Text als Cover (`buch_cover_verworfen`,
  Testfall 13.12.2026: Lizenz-Logo von Seite 4). Bleibt ein Dateiname stehen
  (etwa `preview_001.jpg`), löst der Ingest ihn gegen die Bilder des Twins auf;
  `cover_source` nennt dann `frontmatter_datei` mit `datei`, `aufloesung` und
  bei Seitenbildern `page`.
- Anhang: Ist das Dokument selbst ein PDF, steht das Original als erster
  Eintrag in `attachments_url` (Ingest, Ereignis `attachments_source`), solange
  das Frontmatter keine Anhänge nennt.

## Überblicksebene (`overview`)

Das Gerüst bleibt vollständig (alle Ebenen des Verzeichnisses). Für den
Überblick markiert der Code einen Schnitt durch die echte Gliederung
(`buch-ueberblick.ts`), ohne Sprachmodell und ohne erfundene Gruppen:

1. Kandidat ist die oberste Inhaltsebene — Apparat (Register, Dank,
   Verzeichnisse) zählt nicht mit, bleibt aber in `chapters`.
2. Hat sie höchstens 3 Einträge (zu grob, z. B. „Teil I / Teil II") und die
   nächste Ebene höchstens 12, geht der Schnitt eine Ebene tiefer. Ein Eintrag
   ohne Kinder bleibt dabei selbst im Schnitt.
3. Mehr als 12 Einträge auf der gewählten Ebene: Befund, kein Zusammenlegen.

Ziel sind etwa 7 Einträge, höchstens 12 (`UEBERBLICK_HOECHSTENS`). Wer
`overview` liest:

- **Dokumentvektor** (`document-text-builder.ts`) und **Library-Übersicht**
  (Retriever `summaries`, Modus Kapitel) nehmen nur die Überblicks-Einträge.
  Vorher kappte der Retriever bei 8 Einträgen und sah bei einem Buch mit 72
  Einträgen nur den Anfang.
- **Buchansicht** zeigt die Überblicks-Einträge als Hauptpunkte; die
  Unterkapitel mit ihren Zusammenfassungen klappen darunter auf.
- **RAG-Antworten** bleiben unberührt: Die Chunks tragen den Volltext (der
  Anhang mit dem ganzen Transkript, `ingest-source-appendix.ts`).

Ältere Dokumente ohne `overview` verhalten sich wie bisher: Jeder Eintrag
zählt (`ueberblicksKapitel` in `@ks/contracts`). Der Ingest trägt `level`,
Seiten, `keywords` und `overview` in die `chapters` des Meta-Dokuments
(`kapitel-gliederung.ts`); falsche Typen werden gemeldet, nicht ersetzt.

## Trace-Ereignisse (Span `template`)

`buch_ablauf_entscheidung`, `buch_geruest`, `buch_aufruf` (je Block, hält den Job
frisch), `buch_aufruf_wiederholt`, `buch_zusammenfassungen`, `buch_ueberblick`
(`tiefe`, `eintraege`, `kapitel`), `buch_befunde`,
`buch_ganzes_start`, `buch_angewendet`, außerdem `chapters_source`.

## Derselbe Ablauf mit einem Agenten (Entwurf, 13.12.2026)

Wahl des Anwenders je Werk: Statt der Modellaufrufe des Servers kann ein Agent
die Denkarbeit leisten (Verzeichnis lesen, Kapitel zusammenfassen, Felder der
Vorlage beantworten) und die rohe Antwort vorlegen. Die Regeln bleiben im
Server und laufen nur dort:

| Schritt | Server rechnet | Agent legt vor |
|---|---|---|
| Weiche | `entscheideBuchAblauf` — unverändert | nichts; er erfährt den Weg |
| Gerüst | `bildeGeruest` (Titel wörtlich, Seiten, Versatz) | Einträge des Verzeichnisses |
| Fenster | `planeFenster` (Schlüssel, Abschnitte) | je Schlüssel eine Zusammenfassung |
| Ganzes | Vorlage ohne `chapters`/`toc`/`coverImageUrl` | die Felder dieser Vorlage |
| Danach | Bindungen, `wendeBuchErgebnisAn`, Titelbild, Frontmatter, Speichern, Ingest | nichts |

Werkzeuge der Brücke: `transformation_vorbereiten` (liest nur; Weg, Vorlage,
Verzeichnistext, Anweisungen, mit `verzeichnis` der Plan aus `planeBuch`) und
`transformation_vorlegen` (schreibt). Die Antwort reist im Text-Feed neben dem
Transkript; der Job trägt die Marke `parameters.vorgelegt` (Modell,
Fingerabdruck der Antwort). In der Template-Phase ersetzt
`nimmVorgelegteAntwortAn` genau zwei Aufrufe — `bereiteBuchAufrufVor` und
`runTemplateTransform`; `baueBuchErgebnis` (buch-ergebnis.ts) ist der
gemeinsame Abschluss beider Wege. Geprüft wird mit derselben Funktion
(`pruefeVorgelegteAntwort`) vor dem Job und im Job: fremde Felder, fehlender
oder unzulässiger Block `buch`, unbekannte, fehlende oder zu kurze
Zusammenfassungen. Trägt der Job die Marke, der Feed aber keine passende
Antwort, scheitert er — der Secretary wird nicht ersatzweise gerufen.

Wortlaut: Der Agent arbeitet mit dem Transkript, nicht mit dem Original. Der
erste Aufruf von `transformation_vorbereiten` nennt unter `transkript.datei`
die Spiegel-Datei im Library-Ordner (`pfad`) und ob sie den Stand der
Datenbank trägt (`stand: gleich | weicht_ab`, `vorlegen-spiegel.ts`). Dort
liest der Agent zuerst. Fehlt die Datei, weicht sie ab oder ist der Ordner
lokal nicht erreichbar, fragt er den Anwender (Datei erzeugen, Wortlaut über
`seiten`, Original lesen, Server rechnen lassen) — kein stilles Ausweichen.

Herkunft im Twin: `llm_model: <anbieter>/<name>`, `generated_by:
claude/<name>` (Twin-Datei-Contract §6) bzw. `agent/<anbieter>/<name>`.
Ereignisse: `vorgelegt_angenommen`, `vorgelegt_abgelehnt`. Der Verbrauch des
Agenten wird nicht erfasst. Arbeitsanleitung: Skill `buch-im-agenten`.

Nicht unterstützt (Fehler mit Klartext): Markdown-Quellen, Sammeldateien,
Libraries, deren Aufträge auf einem Gerät laufen. Ein hinterlegter
Korrekturhinweis (`customHint`) geht als `korrekturhinweis` an den Agenten.
Der Quelldatei-Kontext des Sprachmodells (Pfad, Änderungsdatum, Medienliste)
wird nicht mitgegeben, nur der Dateiname; Medienfelder prüft der Job wie
bisher gegen die vorhandenen Dateien.

## Kapitel-Vorrang (gilt für alle Vorlagen)

Seit 12.12.2026 gelten die `chapters` des aktuellen Laufs vor denen der
bestehenden Transformation (`kapitel-vorrang.ts`). Vorher schrieb ein neuer
Lauf die alten Kapitel zeichengleich zurück.
