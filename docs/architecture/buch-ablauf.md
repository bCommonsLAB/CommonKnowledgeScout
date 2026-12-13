# Buch-Ablauf: Kapitelgerüst aus der Quelle, Zusammenfassungen in Fenstern

Stand 13.12.2026 · Code: `src/lib/external-jobs/buch/` · Tests: `tests/unit/external-jobs/buch/`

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

Das Feld macht die Vorlage zur **Buch-Vorlage**. Zwei Dinge hängen daran und
nicht an der Länge des Werks: die Regel „nur Kapitel mit Zusammenfassung
stehen in der Gliederung" und der Prüfschritt (unten). Beides gilt auch, wenn
die Weiche auf einen Aufruf stellt.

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
   wörtlich, Ebene, gedruckte Seite, Autorin/Autor). Ob ein Eintrag Inhalt
   hat, entscheidet dieser Aufruf nicht mehr — er sieht nur Titel (siehe
   „Gliederung").
   Der Code prüft danach:
   - Titel, die nicht wörtlich im Verzeichnis stehen, werden verworfen (Befund).
   - Gedruckte Seiten werden über den häufigsten Versatz zu PDF-Seiten
     (`--- Seite N ---`), die Startseite ist die Fundstelle der Überschrift im
     Text (`startPageQuelle: ueberschrift`), ohne Fundstelle die gerechnete Seite
     (`inhaltsverzeichnis`, Befund).
   - Kopfzeilen zählen nicht als Fundstelle (`kopfzeilenJeSeite`): die erste
     Zeile einer Seite mit nackter Seitenzahl am Rand, deren Text sich auf
     mindestens zwei Seiten wiederholt. Im Befund vom 13.12.2026 begann ein
     Kapitel zwei Seiten zu spät, weil sein Titel als Kopfzeile wiederkehrte.
   - Liegt die Startseite eines Eintrags hinter dem folgenden, der an seiner
     Verzeichnisseite steht, gilt für ihn die Seite aus dem Verzeichnis (Befund).
   - Endseite = Start des nächsten Eintrags gleicher oder höherer Ebene − 1.
2. **Fenster.** Alle Einträge ohne Unterkapitel werden der Reihe nach
   zu Blöcken bis `chapters_window_chars` gebündelt; ein Aufruf je Block fasst
   jedes Kapitel einzeln zusammen (4–8 Sätze, extraktiv). Kapitel über der
   Grenze werden an Seitengrenzen in Abschnitte geteilt. Der Aufruf meldet je
   Kapitel `inhalt`: `false` nur, wenn der Wortlaut ausschließlich aus Listen
   oder Verweisen besteht (Register, Literatur, Anmerkungsapparat,
   Verzeichnisse); dann bleibt `summary` leer.
3. **Nachfrage.** Fehlt eine Zusammenfassung oder hat sie weniger als vier
   Sätze, folgt EIN gezielter Aufruf nur für diese Einträge. Was danach fehlt,
   ist ein Befund. Für Einträge mit `inhalt: false` gibt es keine Nachfrage.
4. **Teile.** Überlange Kapitel (aus ihren Abschnitten) und Kapitel mit
   Unterkapiteln (aus Einleitung + Zusammenfassungen der Nachfahren) — nur,
   wenn mindestens ein Bestandteil eine Zusammenfassung hat (`teilHatInhalt`).
5. **Gliederung.** In `chapters` stehen nur Einträge mit Zusammenfassung
   (siehe unten).
6. **Prüfung.** Ein Aufruf sieht die fertige Gliederung durch und meldet
   Unstimmigkeiten (siehe unten).
7. **Ganzes.** Die Vorlage der Library bekommt den Vorspann (Seiten bis zum
   Ende des Verzeichnisses, wörtlich: Titelei, Impressum) und die Gliederung mit
   allen Zusammenfassungen. Aus der Vorlage werden für diesen Aufruf
   `chapters`, `toc` und `coverImageUrl` entfernt; ein Hinweis erklärt die
   Eingabe. **Gliederung und Länge von `bodyResponse` bestimmt allein die
   Vorlage** — der Code gibt keine Gliederung vor.

Für einen Sammelband mit 385 Seiten ergibt das rund 1 + 5–6 + 1–2 + 1 + 1 Aufrufe.
Alle laufen über `runTemplateTransform` mit der Korrelation des Jobs; Tokens und
Kosten stehen in `erschliessung_verbrauch_lesen` unter `transformation`.

## Gliederung: nur Einträge mit Inhalt (13.12.2026)

Die Gliederung in der Detailansicht zeigt Kapitel mit Zusammenfassung. Ein
Eintrag ohne Zusammenfassung steht nicht darin (`buch-inhalt.ts`):

| Lage | Folge |
|---|---|
| Eintrag hat eine Zusammenfassung | bleibt |
| Eintrag mit Unterkapiteln, von denen eines bleibt | bleibt; fehlt ihm selbst die Zusammenfassung, ist das ein Befund |
| Fenster-Aufruf meldet `inhalt: false` | fällt weg, Grund `ohne_inhalt` |
| Eintrag mit Unterkapiteln, keines mit Inhalt | fällt mit ihnen weg, Grund `ohne_inhalt`; eigene Seiten vor dem ersten Unterkapitel sind ein Befund |
| Zusammenfassung fehlt nach der Nachfrage | fällt weg, Grund `zusammenfassung_fehlt`, Befund |

Entschieden wird am Wortlaut, nicht am Titel: Vorher stufte der Gerüst-Aufruf
Einträge nach ihrem Titel als Beiwerk ein; eine Danksagung mit Text blieb
leer, ein Teil aus lauter Tabellen bekam eine Zusammenfassung, die nur die
Titel seiner Unterkapitel nacherzählte. Liefert der Aufruf `inhalt: false`
und trotzdem eine Zusammenfassung, gilt die Zusammenfassung.

`toc` behält alle Einträge des Verzeichnisses. Was wegfällt, steht mit Seiten
und Grund im Ereignis `buch_ohne_inhalt` und in `job_status` unter `befunde`
(„Gliederung: …"). Gefiltert wird bei Buch-Vorlagen in der Template-Phase,
nicht in der Oberfläche: Andere Vorlagen dürfen Kapitel ohne Zusammenfassung
tragen.

### Seitenlücken bleiben stehen

Fällt ein Eintrag aus der Gliederung, schließen die Seiten der Kapitel nicht
mehr aneinander an. Das ist gewollt. Die Template-Phase hat eine ältere
Sicherung, die solche Lücken schließt (`kapitel-seitenluecken.ts`: Ende eines
Kapitels bis vor den Beginn des nächsten); sie läuft bei Buch-Vorlagen nicht,
sonst bekäme das Kapitel davor die Seiten des weggelassenen Registers.

## Prüfschritt (13.12.2026)

Die Schritte davor sind Regeln; sie merken nicht, wenn das Ergebnis keinen
Sinn ergibt. Ein Aufruf am Ende (`buch-pruefung.ts`, Vorlage
`VORLAGE_PRUEFUNG`) bekommt die Gliederung mit Seiten und Zusammenfassungen
und die Liste des Weggelassenen und meldet:

- Zusammenfassung handelt von etwas anderem als der Titel (falsche Seiten)
- Zusammenfassung gibt nur Titel wieder
- Zusammenfassung beginnt oder endet im Nachbarkapitel
- zwei nahezu gleiche Zusammenfassungen
- unplausibler Seitenumfang
- weggelassen, obwohl der Titel Fließtext erwarten lässt — und umgekehrt

Ausdrücklich **keine** Auffälligkeit sind ein Rückblick oder eine Überleitung
am Anfang einer Zusammenfassung und eine Einleitung, ein Fazit oder ein
Abschnitt zum Vorgehen, der die Themen anderer Kapitel nennt. Im ersten Test
an zwei Büchern traf ohne diese Ausnahmen eine von sieben Meldungen einen
echten Fehler; ob sie die Fehlalarme senken, ist noch nicht gemessen.

Er **meldet nur**. Korrigiert wird nichts; ob aus den Meldungen später eine
Korrektur wird, ist offen. Die Meldungen stehen im Ereignis `buch_pruefung`
und in `job_status` unter `befunde` („Gliederung prüfen: …"), nicht im
Dokument. Scheitert der Aufruf, läuft der Job weiter; das Scheitern ist ein
Befund. Die Prüfung hat keinen eigenen Schalter.

### Auch bei einem Aufruf (Owner 13.12.2026)

Die Prüfung hängt an der **Kapitelübersicht**, nicht an der Zahl der Fenster.
Stellt die Weiche auf einen Aufruf (`keine_seitenmarker`,
`passt_in_ein_fenster`, `kein_inhaltsverzeichnis`) und trägt die Antwort des
Modells `chapters`, läuft danach `pruefeKapitelEinAufruf`
(`buch-ein-aufruf.ts`):

1. **Gliederung:** Kapitel ohne Zusammenfassung fallen heraus; ein Kapitel
   ohne eigene Zusammenfassung bleibt, wenn ein Unterkapitel eine hat. Grund
   im Ereignis `buch_ohne_inhalt`: `ohne_zusammenfassung`. Hat **kein**
   Kapitel eine Zusammenfassung, bleibt die Liste unverändert, mit Befund —
   eine leere Gliederung wäre der größere Schaden.
2. **Prüfschritt:** derselbe Aufruf mit `VORLAGE_PRUEFUNG`; Ereignis
   `buch_pruefung` mit `weg: "ein_aufruf"`. Fehlen Seitenzahlen (Audio,
   Webseite), steht „Seiten unbekannt" in der Eingabe und die Prüfung des
   Umfangs entfällt.

Unterschied zum Buch-Ablauf: Hier gibt es kein Verzeichnis, gegen das
gerechnet wird. Die Kapitelliste stammt vom Modell; `toc` und die
Reihenfolge bleiben, wie das Modell sie geliefert hat, und der Grund
`ohne_inhalt` (am Wortlaut entschieden) kommt nicht vor.

Kosten: ein kleiner Aufruf mehr je Transformation mit Kapitelübersicht. Die
Eingabe sind die Zusammenfassungen, nicht der Wortlaut.

Vorlagen ohne `chapters_from_source: true` sind nicht berührt: Sie dürfen
Kapitel ohne Zusammenfassung tragen, und es läuft kein Prüfaufruf.

## Ergebnis im Frontmatter

- `chapters`: nur Einträge mit Inhalt; je Eintrag `title, level, order, overview, startPage, endPage,
  pageCount, startEvidence, summary, keywords, author?, startPageQuelle`.
  `order` ist die Nummer im Verzeichnis und kann deshalb Lücken haben.
- `toc`: alle Einträge des Verzeichnisses; `title, page` (gedruckte Seite, sonst PDF-Seite), `level`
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

Die Gliederung behält alle Ebenen. Für den
Überblick markiert der Code einen Schnitt durch die echte Gliederung
(`buch-ueberblick.ts`), ohne Sprachmodell und ohne erfundene Gruppen:

1. Kandidat ist die oberste Ebene der Gliederung. Reine Listen (Register,
   Literatur) stehen nicht mehr in der Gliederung und damit nicht im
   Überblick; eine Danksagung mit Text steht in beiden.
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
frisch; `fehlend`, `ohneInhalt`), `buch_aufruf_wiederholt`, `buch_zusammenfassungen`
(`verzeichnis`, `kapitel`), `buch_ohne_inhalt`, `buch_ueberblick`
(`tiefe`, `eintraege`, `kapitel`), `buch_pruefung`, `buch_befunde`,
`buch_ganzes_start`, `buch_angewendet`, außerdem `chapters_source`.

`job_status` zeigt davon `buch_ablauf_entscheidung`, `buch_befunde`,
`buch_ohne_inhalt` und `buch_pruefung` unter `ereignisse` und macht aus den
letzten drei Klartext unter `befunde` (`job-befunde-buch.ts`). Vorher blieb
`befunde` bei Büchern leer, obwohl der Ablauf Befunde geschrieben hatte.

## Derselbe Ablauf mit einem Agenten (Entwurf, 13.12.2026)

Wahl des Anwenders je Werk: Statt der Modellaufrufe des Servers kann ein Agent
die Denkarbeit leisten (Verzeichnis lesen, Kapitel zusammenfassen, Felder der
Vorlage beantworten) und die rohe Antwort vorlegen. Die Regeln bleiben im
Server und laufen nur dort:

| Schritt | Server rechnet | Agent legt vor |
|---|---|---|
| Weiche | `entscheideBuchAblauf` — unverändert | nichts; er erfährt den Weg |
| Gerüst | `bildeGeruest` (Titel wörtlich, Seiten, Versatz) | Einträge des Verzeichnisses |
| Fenster | `planeFenster` (Schlüssel, Abschnitte) | je Stück eine Zusammenfassung oder `{ "inhalt": false }` |
| Teile | `teilHatInhalt` (braucht der Teil eine?) | eine Zusammenfassung, sobald ein Bestandteil eine hat; sonst keine |
| Gliederung | `waehleGliederung` — dieselben Regeln | nichts |
| Prüfung | nichts — der Server ruft kein Modell | eigene Durchsicht nach `anweisungen.pruefung`, vor dem Vorlegen |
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
Zusammenfassungen, eine Zusammenfassung für einen Teil ohne Bestandteil mit
Inhalt. Trägt der Job die Marke, der Feed aber keine passende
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
