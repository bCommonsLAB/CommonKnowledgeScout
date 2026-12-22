---
name: verbrauch-der-erschliessung
overview: "Was eine Library kostet, in drei Arten: Erstellen (einmalig je Dokument), Befragen (je Frage) und Datenhaltung (jeden Monat). Heute speichert KnowledgeScout nur die Kosten der Fragen. Der Plan macht den Verbrauch der Erschließung messbar, speichert ihn, rechnet den Altbestand gekennzeichnet hoch, verteilt die tatsächlichen Betriebskosten aus Belegen und zeigt alles in zwei Sichten: technisch für den Plattform-Admin, in Größenordnungen für die Öffentlichkeit. Braucht beide Repos (KnowledgeScout und Secretary)."
vorhaben: []
status: geplant
todos:
  - id: k0-aufbewahrung
    content: "K0 Aufbewahrung: Metriken des Secretary ein Jahr statt 30 Tage. Gemergt am 29.11.2026 (Secretary #54)."
    status: completed
  - id: k1-messbar
    content: "K1 Messbar machen: KS sendet Library-, Job- und Quell-Kennung an ALLEN Aufrufen der Erschließung; Secretary legt sie auch bei Jobs mit Rückruf an der Metrik ab und bekommt eine Lese-Route für Metriken; Brücken-Werkzeug zum Lesen. Gemergt am 29.11.2026 (KS #521, Secretary #55)."
    status: completed
  - id: k2-messen
    content: "K2 Messen: je Aufrufweg einen echten Lauf gefahren und über das Werkzeug aus K1 ausgelesen; Tabelle, Preis je Einheit und Ursachen der Befunde in Abschnitt 3. Abgeschlossen am 29.11.2026; offen ein Lauf der Bildanalyse (über die Brücke ab Werkzeugsatz 2.97.0)."
    status: completed
  - id: k3-secretary-usage
    content: "K3 Secretary: einheitlicher Block usage im Abschluss-Rückruf aller Job-Handler und in den synchronen Antworten; Preis null statt 0, wenn keiner bekannt ist. Gebaut am 29.11.2026; offen die Preistabelle der Transkription mit Token-Abrechnung und die Abnahme gegen den ausgerollten Dienst."
    status: completed
  - id: k4-ks-speichern
    content: "K4 KnowledgeScout speichern: Verbrauch je Job und Schritt in der Sammlung erschliessung_verbrauch, mit Menge, Einheit und Herkunft. Gebaut am 29.11.2026 (Werkzeugsatz 2.98.0); offen pdfExtractionMethod und die Abnahme."
    status: completed
  - id: k5-nachtragen
    content: "K5 Altbestand: Metriken des Secretary nachtragen (gemessen) und den Rest aus Preisen je Einheit hochrechnen (hochgerechnet). Gebaut am 30.11.2026 (Werkzeugsatz 2.100.0); offen die Abnahme an einer echten Library."
    status: completed
  - id: k6-belege-datenhaltung
    content: "K6 Kostenbelege und Datenhaltung: Belege-Tabelle für den Plattform-Admin; monatlicher Schnappschuss der Sammlungsgrößen; Monatskosten nach belegtem Platz verteilen. Gebaut am 30.11.2026; offen die Bestätigung der Annahmen, die Rechnung als Datei und die Abnahme gegen eine echte Datenbank."
    status: completed
  - id: k7-sichten
    content: "K7 Sichten: Admin-Sicht (alle Libraries, eine Library technisch, Belege) und öffentliche Sicht auf der Verbrauchsseite; fünf Sprachen für die öffentliche. Erster Teil und der Rest mit K6 gebaut am 30.11.2026; offen die Ansicht im Browser gegen echte Daten."
    status: completed
---

# Kosten einer Library: Erstellen, Befragen, Datenhaltung

> Anlass (28.11.2026): Die Verbrauchsseite einer neu gebauten Library zeigt
> nur die Fragen, nicht den Aufwand der Erschließung. Erweitert am 29.11.2026
> um Datenhaltung, Kostenbelege und zwei Sichten. Diese Fassung ersetzt die
> vom 28.11. samt Nachtrag; die Wellen heißen jetzt K0–K7 (früher V0–V4).
>
> Zwei Repos: `CommonKnowledgeScout` (KS) und `CommonSecretaryServices`
> (Secretary). Entwurf der Ansichten in Figma, Seite „Speicher und Kosten
> (29.11.) · Entwurf“:
> https://www.figma.com/design/FInDApMvDabGeVXbA7DXte?node-id=12-217
> Alle Zahlen dort sind Beispielwerte.

## 1. Entscheide des Owners (29.11.2026)

- **Öffentlich und transparent.** Die Kosten einer öffentlichen Library sind
  anonym lesbar, wie heute die Fragen.
- **Drei Kostenarten.** *Erstellen* (einmalig je Dokument), *Befragen* (je
  Frage), *Datenhaltung* (jeden Monat: Server, Datenbank, Speicher).
- **Schätzungen sind erlaubt, wenn sie gekennzeichnet sind.** Jeder Eintrag
  trägt seine `herkunft`:
  - `gemessen` — vom Secretary für genau diesen Lauf gemeldet,
  - `hochgerechnet` — aus gemessenen Läufen gleicher Art abgeleitet,
  - `verteilt` — Anteil an einem Beleg (Datenhaltung).
  Eine Summe mit hochgerechneten Einträgen wird mit „≈“ gezeigt und nennt den
  gemessenen Anteil. Ein hochgerechneter Wert wird nie zu einem gemessenen.
- **Laufende Jobs werden nicht geschätzt.** Fehlt die Angabe des Secretary,
  steht „ohne Angabe“ da (`no-silent-fallbacks`). Hochgerechnet wird nur im
  ausdrücklichen Nachtrag-Lauf (K5).
- **Monatskosten kommen aus Kostenbelegen**, die der Plattform-Admin erfasst
  (K6). Keine freie Eingabe, kein Wert aus der Umgebung.
- **Betreuungskosten (Arbeitszeit) vorerst nur intern.** Sie werden als Beleg
  erfasst, aber weder verteilt noch öffentlich gezeigt. Der Owner entscheidet
  später neu.
- **Metriken des Secretary bleiben ein Jahr** (K0).
- **Wer die Admin-Sicht sieht:** der Plattform-Admin aus `KS_ADMIN_EMAIL`
  (`src/lib/admin/require-ks-admin.ts`), dieselbe Prüfung wie bei der
  Konto-Seite „Sprachmodelle“. Kein eigenes Rollenmodell.

## 2. Befund

> Stand vor K1 (28./29.11.2026). Seit K1 sendet KS die Kennungen an allen
> Aufrufen der Erschließung, und der Secretary hat die Lese-Route; was K2
> daran gemessen hat, steht in Abschnitt 3.

**KnowledgeScout**

- Fragen: `usageAusSecretaryAntwort` (`src/lib/chat/common/llm-usage.ts`) liest
  `usage` aus der Antwort von `/api/transformer/chat`; die Frage legt
  `tokenUsage` im Fragen-Log ab. Die Verbrauchsseite (`src/lib/verbrauch/**`,
  `src/components/library/verbrauch/**`) liest nur diese Sammlung.
- Erschließung: Kein Job, kein Schritt, kein Dokument trägt Tokens oder
  Kosten. Die Rückruf-Route (`src/app/api/external/jobs/[jobId]/route.ts`)
  schreibt `body.process` nur ins Debug-Protokoll.
- Kennungen: `src/lib/secretary/korrelation.ts` kennt `X-Query-Id`,
  `X-Library-Id`, `X-Chat-Id` und wird nur von Fragen und Einbettung für
  Fragen benutzt (`src/lib/chat/common/llm.ts`, `rag-embeddings.ts`). Die
  Bildanalyse sendet eigene Header. Die übrigen Wege der Erschließung senden
  keine Library-Kennung.
- Datenhaltung: Entwurf `src/lib/speicher/**` mit Admin-Seite „Speicher“
  (`/settings/account/speicher`, `/api/admin/speicher`). Liest `$collStats`
  aller Sammlungen und ordnet sie den Libraries zu; nur aktueller Stand, kein
  Verlauf, Monatskosten noch als freie Eingabe. Nicht gegen eine echte
  Datenbank gelaufen.

**Secretary**

- Jeder Modell-Aufruf wird als `LLMRequest` mit `tokens` und `cost` (USD)
  erfasst (`src/core/models/llm.py`). Preisquellen: `usage.cost` von
  OpenRouter, Seitenpreis bei Mistral OCR, Listenpreis bei der Einbettung.
- Jeder Aufruf landet als Metrik in MongoDB (`request_metrics`,
  `src/core/mongodb/metrics_repository.py`) mit Tokens, Kosten, Modell und
  den Kennungen des Aufrufers.
- Kennungen (`src/utils/correlation.py`): `X-Job-Id`, `X-Source-Item-Id`,
  `X-Worker-Id`, `X-Start-Request-Id`, `X-Query-Id`, `X-Library-Id`,
  `X-Chat-Id`. Sie werden zentral für jede Anfrage übernommen
  (`_apply_correlation_headers` in `src/dashboard/app.py`). **Ungeprüft:** ob
  sie bei Jobs mit Rückruf an der Metrik des späteren Job-Laufs ankommen —
  der Worker legt dafür einen eigenen Tracker an
  (`src/core/mongodb/worker_manager.py`, `secretary_worker_manager.py`).
- Die Abschluss-Rückrufe der Job-Handler (`src/core/processing/handlers/*`)
  tragen keinen Verbrauch (Ausnahme: `office_handler`).
- Lesen lassen sich die Metriken nur im Dashboard; eine Route dafür fehlt.
- `0.0` heißt an mehreren Stellen „Preis unbekannt“. Nur die Chat-Route
  übersetzt das nach außen in `cost: null`.

## 3. Wege der Erschließung

Stand K2 (29.11.2026, zweiter Durchgang): gemessen an einer eigenen Test-Library. Prozessor,
Modell, Tokens, Kosten und Kostenstatus sind je Lauf mit
`verbrauch_messwerte_lesen` (`mitEintraegen: true`) aus dem Secretary gelesen,
nicht aus den Sitzungsbelegen. Die Seitenzahlen der PDFs sind an den
abgelegten Seitendateien der Twins gezählt. Zeilen ohne Lauf heißen „nicht
gemessen“; fehlt ein Preis, steht „ohne Angabe“. Geschätzt ist nichts. Die Id
der Test-Library und die Job-Kennungen stehen im Archiv, nicht im Repo.

### 3.1 Aufrufwege (aus dem Code gelesen)

| Schritt | KS ruft | Antwort |
|---|---|---|
| PDF-Extraktion | `/api/pdf/process`, `/api/pdf/process-mistral-ocr` | Rückruf |
| Office | `/api/office/process` | Rückruf |
| Audio | `/api/audio/process` (die Route `/api/audio/process-diarized` für Sprechererkennung ist seit 30.11.2026 entfernt) | Rückruf |
| Video | `/api/video/process` | Rückruf |
| Transformation mit Vorlage | `/api/transformer/template` | synchron |
| Übersetzung | `/api/transformer/template` | synchron |
| Bildanalyse | `/api/image-analyzer/process` | synchron |
| Einbettung (Ingest) | `/api/rag/embed-text` | synchron |
| Web-Quellen | `/api/media/resolve`, `/api/media/download`, `/api/media/subtitles`; das Medium läuft danach als Audio | synchron, dann Rückruf |
| Playlists | `/api/media/playlist`, je Eintrag wie Web-Quellen | synchron |

### 3.2 Messwerte

Kosten in USD, wie vom Secretary gemeldet. „Kostenstatus“ ist der Wert des
Werkzeugs: bekannt, untergrenze, unbekannt, aus_speicher.

| Schritt | Läufe | Prozessor, Modell | Tokens je Lauf | Kosten je Lauf | Kostenstatus | Einheit und Preis je Einheit |
|---|---|---|---|---|---|---|
| PDF-Extraktion | 5 (1, 30, 38, 57, 80 Seiten; 0,3 bis 21 MB) | `pdf`, `mistral-ocr-latest` | 1 je Lauf (Zähler der Aufrufe, keine Tokens) | 0,001 · 0,030 · 0,038 · 0,057 · 0,080 | bekannt | Seite: **0,001 USD je Seite**, in allen fünf Läufen genau. Alle Läufe gingen über die OCR; nativ ist nicht gemessen |
| Office (Tabellendatei, 0,4 MB) | 1 | `office`, kein Sprachmodell | 0 | ohne Angabe | unbekannt (kein Modell, kein Preis) | Datei. Ein Preis fällt beim Anbieter nicht an; eine Einheit zum Hochrechnen gibt es nicht |
| Audio ohne Sprechererkennung | 3 (1, 3, 10 Aufrufe) | `audio`, `gpt-transcribe` | 0 | 0,012075 · 0,051975 · 0,189750 | bekannt | Minute Aufnahme: **0,0045 USD je Minute** (Listenpreis, aus den Sekunden der Anbieter-Antwort) |
| Audio mit Sprechererkennung | 1 (dieselbe Aufnahme wie der kürzeste Lauf ohne Sprechererkennung) | `audio`, `gpt-4o-transcribe-diarize` | 6.308 | ohne Angabe | unbekannt (kein Preis hinterlegt) | Token. Preis ohne Angabe, solange im Secretary keiner hinterlegt ist |
| Video (Datei, 1,2 MB) | 1 (2 Aufrufe) | `video`, `gpt-transcribe` und `deepseek/deepseek-v4.1-flash` | 272 | 0,000843 | bekannt | Minute Aufnahme für die Transkription, dazu ein Aufruf des Sprachmodells. Die Messwerte trennen beide nicht und nennen die Dauer nicht; Preis je Minute ohne Angabe |
| Transformation mit Vorlage | 5 gelungen, 1 gescheitert in den Messwerten (leere Antwort; im Neustart gelungen) | `transformer`, `deepseek/deepseek-v4.1-flash` (Standard des Secretary; in der Test-Library war kein Modell eingestellt) | 10.074 · 55.323 · 74.294 · 72.249 · 32.413 | 0,004198 · 0,027161 · 0,021346 · 0,013318 · 0,015908 | bekannt | Token. Je Million Tokens 0,18 bis 0,49 USD (0,42 · 0,49 · 0,29 · 0,18 · 0,49); kein fester Preis, weil Eingabe und Ausgabe verschieden kosten und die Messwerte sie nicht trennen |
| Übersetzung (ein Dokument, eine Zielsprache) | 1 | `transformer`, `deepseek/deepseek-v4.1-flash` | 3.449 | 0,001172 | bekannt | Token: 0,34 USD je Million Tokens in diesem einen Lauf; wie bei der Transformation kein fester Preis |
| Bildanalyse | 0 | nicht gemessen. Seit Werkzeugsatz 2.97.0 über `quelle_erschliessen` startbar; der Lauf steht nach dem Ausrollen aus | – | – | – | Bild, ungeprüft |
| Einbettung (Ingest) | 5 | `rag`, `voyage-3-large` | 2.220 · 38.636 · 57.975 · 69.638 · 32.367 | 0,000400 · 0,006954 · 0,010436 · 0,012535 · 0,005826 | bekannt | Token: **0,18 USD je Million Tokens**, in allen fünf Läufen genau |
| Web-Quelle über die Tonspur | 2 (80 und 99 Minuten; 17 und 22 Aufrufe), wiederholt ohne Speicher | `audio`, `gpt-transcribe` | 0 | 0,358575 · 0,444975 | bekannt | Minute Aufnahme: **0,0045 USD je Minute**, wie Audio ohne Sprechererkennung. Die ersten Läufe vor dem Minutenpreis stehen weiter als unbekannt in den Messwerten |
| Web-Quelle: Auflösen, Laden, Untertitel | 5 Aufrufe (2 Auflösen, 2 Laden, 1 Untertitel) | `media`, kein Sprachmodell | 0 | ohne Angabe | unbekannt (kein Modell, kein Preis) | Dokument; die Transformation danach zählt wie oben |
| Playlist | 0 | nicht gemessen | – | – | – | je Eintrag wie Web-Quelle, ungeprüft |

Summe aller Einträge der Test-Library: 41 Aufrufe, 455.279 Tokens,
1,383446 USD, Kostenstatus untergrenze (22 bekannt, 14 unbekannt, 5 aus dem
Speicher). Die 14 unbekannten sind sechs Transkriptionen vor dem
Minutenpreis, fünf Aufrufe ohne Sprachmodell für Web-Quellen, die
Office-Extraktion, die Transkription mit Sprechererkennung und die
gescheiterte Transformation.

### 3.3 Befunde aus den Läufen

- **Transkription rechnete 1 Token je Aufruf und keinen Preis.** Der Anbieter
  meldet Sekunden statt Tokens. Behoben im Secretary (Preistabelle je Minute);
  danach Kostenstatus bekannt und 0 Tokens.
- **Speicher des Secretary verfälscht Wiederholungen.** Ein schon einmal
  transkribiertes Audio kommt mit 0 Kosten zurück. Dafür gibt es seit
  Werkzeugsatz 2.96.0 den Schalter `ohneSpeicher` an `quelle_erschliessen` und
  `webseite_erschliessen`. PDFs laufen über die Brücke ohnehin ohne Speicher.
- **Gescheiterter Modell-Aufruf steht als Erfolg ohne Preis da.** Eine leere
  Antwort nach 249 Sekunden erscheint in den Messwerten als `success` ohne
  Modell und ohne Kosten.
- **Aufrufe ohne Sprachmodell zählen als „Preis unbekannt“.** Auflösen und
  Laden eines Videos (5 Aufrufe) macht die Summe des Jobs zur Untergrenze,
  obwohl dort nichts kostet.
- **Die Kennung der Quelldatei fehlt bei den meisten Einträgen.** Von 33
  Einträgen tragen drei die Quelldatei, alle aus demselben Job (Extraktion,
  Transformation, Einbettung). Die fünf Aufrufe ohne Sprachmodell tragen auch
  keinen Job.
- **„Tokens“ ist bei Schritten ohne Token-Abrechnung ein Zähler der
  Aufrufe.** Die PDF-Extraktion meldet 1 je Lauf, die Transkription vor dem
  Minutenpreis die Zahl ihrer Aufrufe. In die Token-Summe einer Library
  gehören diese Werte nicht.
- **Bildanalyse war über die Brücke nicht messbar.** `quelle_erschliessen`
  wies Bilder ab. Behoben mit Werkzeugsatz 2.97.0: Ein Bild geht mit der
  Vorlage als Job an die Bildanalyse, dieselbe Job-Form wie aus der
  Oberfläche.
- **Ein Lauf, den das Gate überspringt, hinterlässt keinen Eintrag.** Mit
  `ohneSpeicher` allein wurde eine schon erschlossene Quelle nicht neu
  gerechnet; erst mit `erzwingen` lief die Transkription.
- **Ein Job mit zwei Modellen ist ein Eintrag mit einer Summe.** Der
  Video-Lauf nennt Transkription und Sprachmodell zusammen; welcher Teil der
  Kosten auf welches Modell entfällt, steht nicht da.
- **Seitenzahl und Aufnahmedauer stehen nicht in den Messwerten.** Der Preis
  je Seite ließ sich nur über die Seitendateien der Twins bilden, die
  Minuten nur über den Listenpreis zurückrechnen.
- **Sprechererkennung bleibt ohne Preis.** Für die Modelle mit
  Token-Abrechnung ist bewusst kein Minutenpreis hinterlegt.
- **Job-Status nennt die falsche Ursache.** Ein nach 30 Sekunden an der
  Vorlage gescheiterter Job meldete „Worker-Timeout“.
- **Aufrufwege ohne Library-Kennung** (aus dem Code, `secretary-contracts`
  §6a; in K2 nicht nachgemessen): `/api/secretary/process-audio`,
  `/api/secretary/process-video`, `/api/secretary/text2image/generate`,
  `/api/stream-ingest/complete`, der Korrekturvorschlag
  (`src/lib/transkript-korrektur/vorschlag.ts`) sowie die Event-, Session- und
  Track-Routen (ADR 0001). Ihr Verbrauch erscheint unter keiner Library.

### 3.4 Abschluss von K2

K2 ist am 29.11.2026 abgeschlossen. Nicht gefahren und warum:

- **PDF ohne OCR.** Über Brücke und Pipeline nicht fahrbar: Die Methode kommt
  aus `correlation.options.extractionMethod`, kein Aufrufer schreibt sie
  dorthin, also gilt immer `mistral_ocr` (`secretary-request.ts`). Die
  Library-Einstellung `pdfExtractionMethod` liest kein Job. Der Secretary
  kennt den nativen Weg; er hinterließe einen Eintrag ohne Modell.
- **Office als Text oder Präsentation.** `/api/office/process` arbeitet für
  alle drei Formate nur mit lokalen Bibliotheken, ohne OCR und ohne
  Bildbeschreibung. Ein weiterer Lauf brächte denselben Eintrag wie die
  Tabellendatei.
- **Playlist.** Das Auflösen ruft kein Sprachmodell; je Video danach wie eine
  Web-Quelle. Ein Lauf brächte nur einen weiteren Eintrag ohne Modell.
- **Bildanalyse.** Einziger Schritt ohne Preis je Einheit. Ein Lauf über die
  Brücke ab Werkzeugsatz 2.97.0 trägt ihn nach.

Preis je Einheit für die Hochrechnung in K5:

| Schritt | Einheit | Preis | Beleg |
|---|---|---|---|
| PDF über OCR | Seite | 0,004 USD (bis 22.12.2026 falsch mit 0,001 gerechnet) | Preisliste des Anbieters, 0,0034 EUR beim Kurs 0,85 |
| Transkription ohne Sprechererkennung (Datei und Web) | Minute | 0,0045 USD | 5 Läufe, genau |
| Einbettung | Million Tokens | 0,18 USD | 5 Läufe, genau |
| Transformation, Übersetzung | Million Tokens | 0,18 bis 0,49 USD | 6 Läufe, kein fester Preis |
| Office, Auflösen und Laden von Web-Quellen, Playlist | – | kein Modell | aus dem Code |
| Transkription mit Sprechererkennung | – | ohne Angabe | kein Preis hinterlegt |
| Bildanalyse | Bild | ohne Angabe | nicht gemessen |

### 3.5 Ursachen der Befunde (aus beiden Repos gelesen, 29.11.2026)

Nach K2 im Code von KS und Secretary nachgesehen; nichts davon ist neu
gemessen.

- **Kennung der Quelldatei fehlt.** KS und Secretary lassen als Kennung nur
  `[A-Za-z0-9._:-]` bis 128 Zeichen zu (`korrelation.ts`, im Secretary
  `utils/correlation.py`). Speicher-Ids, die Base64 eines Pfads sind,
  enthalten meist `/`, `+` oder `=` oder sind länger. KS lässt den Kopf dann
  weg und schreibt nur eine Warnung ins Log.
- **Web-Aufrufe ohne Job.** Auflösen, Laden und Untertitel laufen, bevor es
  einen Job gibt, und bekommen nur die Library mit. Auch innerhalb eines
  Playlist-Jobs reicht `phase-web-source.ts` dessen Kennung nicht durch.
- **„Unbekannt“ statt 0.** Der Kostenstatus des Secretary kennt keinen
  Zustand „bekannt kostenlos“. Ein Eintrag ohne Modell ist „unbekannt“, außer
  er kommt aus dem Speicher. Das trifft Web-Quellen, Office und PDF nativ.
- **Leere Antwort als Erfolg.** „error“ entsteht im Secretary nur bei einer
  Ausnahme, die bis zur Route durchschlägt. Die Transformation fängt die
  leere Antwort ab und antwortet mit HTTP 400; der Eintrag heißt „success“.
  Modell und Kosten des Aufrufs gehen dabei verloren, weil er vor dem
  Verbuchen abbricht.
- **Video mit Sprachmodell.** KS sendet bei Audio `translate=false`, bei
  Video nicht. Der Secretary übersetzt das Transkript eines Videos in die
  Zielsprache, sobald die erkannte Sprache abweicht; die Video-Route kennt
  keinen Schalter dafür.
- **Sprechererkennung ohne Preis.** Der Secretary liest vom Anbieter nur die
  Summe der Tokens, nicht die Aufteilung. Die Preistabelle lässt Modelle mit
  Token-Preis bewusst weg. Die Dauer der Aufnahme steht im Ergebnis, nicht in
  der Metrik.
- **Tokens „1“ bei PDF.** Ein Platzhalter aus der Zeit, als das Datenmodell 0
  nicht zuließ. Die Seitenzahl kennt der Secretary (Seiten mal 0,004 USD; bis 22.12.2026 0,001),
  schreibt sie aber nur ins Log.
- **Keine Einheiten in der Metrik.** Seiten, Sekunden, Eingabe- und
  Ausgabe-Tokens und der Zweck eines Aufrufs werden nicht gespeichert. Die
  Aufteilung der Tokens geht auf dem Weg durch Vorlage und Übersetzung
  verloren.

## 4. Wellen

### K0 · Aufbewahrung (Secretary) — gemergt 29.11.2026

`METRICS_TTL_SECONDS` steht auf einem Jahr; ein bestehender TTL-Index wird
beim Start per `collMod` umgestellt (`_ensure_ttl_index`), weil `create_index`
ihn sonst ablehnt und die alte Dauer still bliebe. Gemergt mit Secretary #54.
Ob der Index auf dem Server umgestellt ist, wurde nicht nachgesehen.

### K1 · Messbar machen (beide Repos) — gemergt 29.11.2026

Ziel: Ab jetzt trägt jede Metrik der Erschließung die Library, und die
Metriken lassen sich von außen lesen. Ohne das ist K2 nicht prüfbar und jeder
weitere Lauf für den Nachtrag verloren.

- **KS: Kennungen senden.** `korrelation.ts` um `jobId` (`X-Job-Id`) und
  `sourceItemId` (`X-Source-Item-Id`) erweitern und an allen Aufrufen der
  Erschließung mitgeben: PDF, Office, Audio, Video, Transformation,
  Übersetzung, Einbettung beim Ingest, Web-Quellen. Die Bildanalyse auf
  dieselbe Funktion umstellen, statt eigene Header zu bauen.
- **Secretary: Kennungen bis zur Job-Metrik tragen.** Prüfen, ob die Header
  der Start-Anfrage an der Metrik des Job-Laufs landen; falls nicht, am Job
  ablegen und im Worker an den Tracker geben.
- **Secretary: Lese-Route.** `GET /api/metrics` (Arbeitsname), geschützt wie
  die übrigen API-Routen (`SECRETARY_SERVICE_API_KEY`). Filter: `library_id`,
  `job_id`, `from`, `to`, `processor`. Antwort: Summen je Prozessor und Modell
  (Aufrufe, Tokens, Kosten, Kostenstatus) und auf Wunsch die Einträge mit
  Blättern. Nur Kennungen und Zahlen, keine Inhalte.
- **KS: Brücken-Werkzeug.** `verbrauch_messwerte_lesen` (Arbeitsname) ruft
  die Route für eine Library und einen Zeitraum. `TOOLSET_VERSION`,
  `TOOL_NAMES`, `NEU_IN_VERSION` in `tools-info.ts` nachziehen (ADR 0007/0008,
  `docs/concepts/mcp-library-betrieb.md`).
- Doku: Secretary `docs/`, Kopie in KS `docs/_secretary-service-docu/`.

Abnahme: Eine Datei in einer Test-Library erschließen; das Werkzeug liefert
für diese Library und diesen Job Einträge mit Tokens und Kosten.

### K2 · Messen — abgeschlossen 29.11.2026

Tabelle, Preis je Einheit und Begründung der nicht gefahrenen Läufe:
Abschnitt 3. Dazugekommen sind drei Änderungen am Code: der Schalter
`ohneSpeicher` (KS #522, Werkzeugsatz 2.96.0), der Minutenpreis der
Transkription (Secretary #56) und die Bildanalyse über die Brücke
(Werkzeugsatz 2.97.0). Offen bleibt ein Lauf der Bildanalyse.

### K3 · Secretary: einheitlicher Block `usage` — gebaut 29.11.2026

Im Abschluss-Rückruf aller Handler und in den synchronen Antworten:

```json
"usage": {
  "total_tokens": 18234, "prompt_tokens": 17020, "completion_tokens": 1214,
  "cost": 0.0213, "cost_currency": "USD",
  "requests": [
    { "purpose": "transcription", "model": "…", "tokens": 9120, "cost": 0.011, "unit": "tokens" },
    { "purpose": "ocr", "model": "mistral-ocr-latest", "pages": 12, "cost": 0.012, "unit": "pages" }
  ]
}
```

- Gleicher Aufbau wie `usage` der Chat-Route (`_chat_usage`); diese Funktion
  wird zur gemeinsamen Quelle.
- `cost: null`, wenn kein Preis bekannt ist; die Summe ist dann `null` oder
  eine ausgewiesene Untergrenze (`cost_incomplete: true`) — in K3
  entscheiden, nicht mischen.
- Antworten aus dem Cache: `from_cache: true`, ohne Kosten.
- Fehlgeschlagene Jobs melden den bis dahin angefallenen Verbrauch.
- Abwärtskompatibel: Der Block ist zusätzlich.

Aus K2 (Abschnitt 3.5) kommt dazu, in der Metrik und im Block:

- Ein Kostenstatus für Aufrufe ohne Modell („kostenlos“), getrennt von
  „unbekannt“. Hängt an der Owner-Frage in Abschnitt 5.
- Ein gescheiterter Modell-Aufruf wird als Fehler verbucht, mit Modell und
  dem angefallenen Verbrauch; auch dann, wenn die Route mit HTTP 400
  antwortet.
- Die Einheit je Aufruf: Seiten, Sekunden, Eingabe- und Ausgabe-Tokens,
  Zweck. Die Token-Aufteilung darf in `create_llm_request` nicht verloren
  gehen.
- Der Platzhalter „1 Token“ der OCR entfällt.
- Ein Preis für die Sprechererkennung; dafür die Token-Aufteilung des
  Anbieters lesen. (30.11.2026: gegenstandslos, die Route für die
  Sprechererkennung ist entfernt.)
- Die Video-Route nimmt `translate` an, wie die Audio-Route.

### K4 · KnowledgeScout: speichern — gebaut 29.11.2026

- Sammlung `erschliessung_verbrauch`, ein Eintrag je Job und Schritt:
  `libraryId`, `jobId`, `schritt`, `zeit`, `menge`, `einheit`, `tokens`,
  `kostenUsd`, `modell`, `ausSpeicher`, `herkunft`, bei `hochgerechnet` ein
  Verweis auf den Nachtrag-Lauf. Eigene Sammlung, weil Job-Dokumente
  aufgeräumt werden. Repository nach
  [`mongodb-repository-pattern.md`](../../architecture/mongodb-repository-pattern.md).
- Schreibstellen: Rückruf-Route, `phase-template.ts`, `phase-translations.ts`,
  `phase-ingest.ts`, Bildanalyse. Idempotent je `jobId` + Schritt + Versuch.
- Fehlt der Block aus K3: Eintrag „ohne Angabe“, kein geschätzter Wert.
- Contracts: `contracts-pipeline`, ADR 0001.

Aus K2 (Abschnitt 3.5) kommt dazu, vor oder mit K4:

- Die Kennung der Quelldatei kopfzeilentauglich kodieren, statt sie
  wegzulassen (`no-silent-fallbacks`); der Secretary muss dieselbe Form
  annehmen.
- Bei Video `translate=false` senden, sobald die Video-Route es annimmt.
- Web-Aufrufen innerhalb eines Jobs dessen Kennung mitgeben.
- `pdfExtractionMethod` wirksam machen oder aus den Einstellungen nehmen.

### Stand nach K3 und K4 (29.11.2026)

Gebaut, gemergt (KS #527, Secretary #57) und am 30.11.2026 gegen die
ausgerollten Dienste abgenommen, siehe „Abnahme" unten. Beschreibung des Blocks:
[`usage.md`](../../_secretary-service-docu/usage.md).

Entschieden (Owner 29.11.):

- Hat nur ein Teil der Aufrufe einen Preis, ist `cost` eine **Untergrenze**
  (`cost_incomplete: true`, Status `partial`); `null` nur, wenn kein Preis
  bekannt ist.
- Wege ohne Modell sind **kostenlos** (Status `free`, 0 USD), nicht
  „unbekannt“. Der Weg muss das ausdrücklich melden (Office, PDF nativ und
  Tesseract, `/api/media/*`); ein Eintrag ohne Aufruf allein könnte auch ein
  nicht erfasstes Modell sein.

So gebaut, abweichend vom Entwurf oben:

- **Eine Quelle.** Der Block entsteht im Secretary aus dem Tracker der Anfrage
  bzw. des Jobs — derselben Quelle wie der Metrik-Eintrag und die
  Kostenanzeige im Dashboard. `usage.process_id` ist die Kennung des
  Metrik-Eintrags.
- **Sammlung je Library:** `erschliessung_verbrauch__<libraryId>`, ein
  Dokument je Job und Schritt mit den einzelnen Aufrufen; Summen werden beim
  Lesen gebildet. Menge, Einheit, Modell und Kosten stehen je Modell-Aufruf.
- **Idempotent je Job, Schritt und `process_id`** statt je Versuch: Ein
  doppelt zugestellter Rückruf zählt einmal, ein wiederholter Lauf desselben
  Jobs zählt neu — er hat gekostet.
- **Eine Schreibstelle** (`src/lib/verbrauch/erschliessung-erfassen.ts`), die
  an den Aufrufen an den Secretary hängt (Transformation, Übersetzung,
  Einbettung, Bildanalyse, Cover, Beziehungen, Überschneidung) und an der
  Rückruf-Route (Extraktion). Gespeichert wird nur, was eine Job-Kennung trägt.
- **Der Schätzpreis von 0,0001 USD je Token** im Secretary
  (`eval_result`) ist entfallen; er stand in alten Metrik-Einträgen ohne Preis.

Offen:

- **Preis der Transkription mit Token-Abrechnung**, also auch der
  Sprechererkennung: Die Aufteilung der Tokens wird gelesen, die Preistabelle
  im Secretary ist leer, weil die Preisseite des Anbieters beim Bau nicht
  erreichbar war. Bis dahin „unbekannt“. Nachtrag 30.11.2026: Für die
  Sprechererkennung ist der Punkt gegenstandslos — der Secretary hat die
  Route `/api/audio/process-diarized` entfernt, KnowledgeScout ruft sie nicht
  mehr auf; Sprecher werden im Reiter „Korrektur" zugeordnet.
- **`pdfExtractionMethod`** wirksam machen oder aus den Einstellungen nehmen:
  Owner-Entscheid, nicht angefasst.
- **Web-Quellen** (Auflösen, Laden, Untertitel) werden in KS nicht
  gespeichert: kein Modell, und das Laden liefert Binärdaten ohne Block. Im
  Secretary stehen sie als „kostenlos“.
- **Ältere Session-Jobs** des Secretary senden keinen Rückruf mit `usage`.
- **Leere Antwort bei der Transformation:** Dasselbe lange PDF lief mit
  demselben Modell einmal durch und scheiterte zweimal mit leerem Text. Die
  Ursache ist von außen nicht bestimmbar. Im Secretary wiederholt die
  Transformation eine leere Antwort jetzt einmal ohne JSON-Antwortmodus und
  protokolliert `finish_reason`; ob das hilft, ist nicht belegt.

Abnahme (30.11.2026, Test-Library, über die Brücke). Je Lauf stimmen
`erschliessung_verbrauch_lesen` und `verbrauch_messwerte_lesen` in
Lauf-Kennung, Menge und Kosten überein:

| Weg | Gespeichert |
|---|---|
| Video mit Rückruf | Extraktion in Sekunden; nur Transkription, kein Sprachmodell mehr |
| Office | kostenlos, 0 USD |
| PDF mit OCR und Ingest | Extraktion in Seiten (80 Seiten, 0,08 USD), Einbettung in Tokens |
| Transformation, gelungen | Tokens mit Eingabe und Ausgabe, Preis bekannt |
| Transformation, gescheitert (leere Antwort) | Aufruf mit Modell und Kosten, als gescheitert markiert; im Secretary `error` |
| Audio ohne Sprechererkennung | Sekunden, Preis bekannt; Quell-Kennung mit `=` kommt an |
| Audio mit Sprechererkennung | Tokens mit Aufteilung, Preis unbekannt |
| Web-Quelle mit Tonspur | Auflösen und Laden im Secretary kostenlos; Transkription als Extraktion |
| Bildanalyse (Vorlage zur Bildbeschreibung) | Schritt bildanalyse, 2.460 Tokens, 0,000891 USD, Preis bekannt |

Nicht gelaufen, nur durch Unit-Tests gedeckt: Übersetzung (publiziert den Eintrag),
Cover-Bild-Generierung und Offline-Modus (über die Brücke nicht startbar).
Das Szenario mit Dateien und Job-Kennungen steht im Handover im Archiv.

### K5 · Altbestand nachtragen und hochrechnen — gebaut 30.11.2026

Ein Werkzeug der Brücke, `verbrauch_nachtragen` (nur Owner, Werkzeugsatz
2.100.0), mit zwei Modi. `vorschau` ist die Vorgabe und schreibt nichts.

**Modus `messwerte`** (gemessen nachtragen):

- Blättert durch alle Einträge von `GET /api/metrics` zu einer Library und
  legt jeden mit Job-Kennung über die Schreibstelle aus K4 ab. Die Kennung ist
  der `process_id` des Secretary; ein Lauf, der irgendwo in der Library schon
  steht, zählt als „schon vorhanden“ — auch unter einem anderen Schritt.
- Schritt aus dem Prozessor: `pdf`, `audio`, `video`, `office` → Extraktion;
  `rag` → Einbettung; `image-analyzer` → Bildanalyse; `text2image` → Cover;
  `transformer` → Transformation. Der Secretary kann eine Übersetzung nicht
  von einer Transformation unterscheiden. `media` wird übersprungen (kein
  Modell). Ein unbekannter Prozessor steht unter `nicht_zugeordnet` und wird
  in der Antwort genannt.
- Zeilen aus `requests`; bei Einträgen vor K3 genau eine Zeile aus dem Eintrag
  selbst. Der Platzhalter „1 Token“ der OCR wird nicht als Menge übernommen
  (Menge 0, die Seitenzahl dieser Läufe ist unbekannt, die Kosten stimmen).
- Einträge ohne Job-Kennung lassen sich nicht ablegen und werden gezählt.
- Ein Eintrag, der selbst nicht stimmt (keine Lauf-Kennung, Zeile nach Seiten
  oder Sekunden ohne Menge, unerwarteter Aufbau), wird übersprungen, gezählt
  und mit Grund genannt; der Lauf geht weiter. Vorschau und Lauf nennen
  dieselben Zahlen.
- Trägt die Library schon eine Hochrechnung und kommen neue Messwerte dazu,
  sagt die Antwort, dass die Schätzung veraltet ist.

**Modus `hochrechnen`** (gekennzeichnet schätzen):

- **Preise** aus den gemessenen Einträgen aller Libraries der Plattform — eine
  einzelne hat kurz nach Beginn der Messung zu wenige Läufe. Je Schritt und
  Einheit: Summe der Kosten durch Summe der Menge über Zeilen mit Preis, nicht
  gescheitert, nicht aus dem Speicher. Je Stück ist der Nenner dasselbe wie
  die Stückzahl im Bestand: bei Extraktion (je Art der Quelle) und Einbettung
  ein gemessener Job mit vollständig bekannten Kosten und ohne gescheiterten
  Aufruf — ein Job gehört zu einer Quelle bzw. einem Dokument; bei
  Transformation und Bildanalyse ein gelungener Aufruf, weil der Bestand dort
  Artefakte zählt (Vorlage mal Sprache) und ein Aufruf eines erzeugt. Ohne
  Stichprobe gibt es keinen Preis; die Listenpreise aus Abschnitt 3.4 werden
  nicht benutzt. Lässt sich eine fremde Library nicht lesen, fehlt sie in der
  Stichprobe und wird gezählt; der Lauf bricht nicht ab.
- **Bestand**, gezählt ohne Dateiinhalte: je Quelle Name, Transkript ja/nein,
  Zahl der Transformationen, höchste Seitennummer der abgelegten Seitenbilder,
  Dauer aus dem Frontmatter des Transkripts (`audio_duration`,
  `video_duration`); dazu die ingestierten Dokumente aus dem Index.
- **Auswahl**: Geschätzt wird ein Schritt für eine Quelle nur, wenn sein
  Artefakt da ist und es für Quelle und Schritt keinen gemessenen Eintrag gibt.
- **Einheit**: Extraktion je Seite bzw. Sekunde, wenn die Menge an der Quelle
  steht, sonst je Dokument der Art. Transformation und Bildanalyse je
  Artefakt, Einbettung je Dokument. Office und Text arbeiten ohne Modell und
  stehen mit 0 USD da.
- **Gespeichert** wird je Schritt, Art und Einheit ein Dokument mit
  `herkunft: 'hochgerechnet'`, leerem `aufrufe` und dem Block `hochrechnung`
  (Lauf, Datum, Art, Einheit, Menge, Dokumente, Preis je Einheit, Betrag,
  Stichprobe mit Zeilen, Jobs, Menge und Zahl der Libraries). Ein neuer Lauf
  schreibt erst seine Einträge und entfernt dann die Läufe, deren Kennung vor
  seiner sortiert (die Kennung beginnt mit dem Zeitpunkt); gemessene fasst er
  nicht an. Zwei Läufe zugleich löschen sich so nicht gegenseitig. Scheitert
  das Schreiben mittendrin, wird der eigene Teil-Lauf wieder entfernt. Stehen
  zwei Läufe da, zählen die Sichten nur den jüngsten.
- **Die Vorschau schreibt nichts**, auch keine Indizes: Alle Lesewege gehen
  ohne `createIndex` an die Sammlungen, in der eigenen wie in fremden
  Libraries.

**Sichten:** Die Auswertung führt den hochgerechneten Betrag neben der
gemessenen Summe und nennt den gemessenen Anteil — keinen, wenn der gemessene
Teil keinen Preis hat, und „mindestens N %“, wenn er eine Untergrenze ist. Ein
gemessener Teil ohne Preis wird nirgends als 0 mitgezählt; die Seiten sagen,
dass er im Betrag fehlt. Eine Hochrechnung von 0 (nur Wege ohne Modell) setzt
kein „≈“ vor einen gemessenen Betrag. Admin: Betrag mit „≈“,
Spalte „Davon gemessen“, je Schritt Herkunft, Preis je Einheit und Stichprobe.
Öffentlich: „≈“ mit dem Satz zur Schätzung; die Route liefert zusätzlich nur
den geschätzten Betrag, die Zahl der Dokumente, den Anteil und den Tag.
`erschliessung_verbrauch_lesen` zeigt den Block `hochrechnung` und getrennte
Summen; die Summen gelten immer für die ganze Library, auch mit Filter, und
ein Hinweis sagt, wenn nach der Schätzung neue Messwerte dazukamen.

Abweichend von der Skizze oben:

- **Audio und Video sind eine Art** („Aufnahme“): dieselbe Transkription,
  derselbe Preis je Sekunde, und die Messwerte nennen nicht, welches von
  beiden ein Lauf war.
- **Zeichen werden nicht benutzt.** Die Länge der Transkripte ist zählbar,
  aber es gibt keinen gemessenen Preis je Zeichen; Transformation und
  Einbettung laufen deshalb je Dokument. (Überholt seit 2.102.0, siehe
  „Nachtrag 30.11.2026 (Textumfang und Modell)“ unten.)
- **Übersetzung, Cover, Beziehungen und Überschneidung** sind am Bestand
  nicht auszählbar und werden nicht geschätzt; die Antwort sagt es.

Offen:

- **Nicht gegen eine echte Datenbank gelaufen**, in keiner Library
  ausgeführt; nur Unit-Tests. Die Abnahme an einer Test-Library steht aus
  (erst `messwerte`, dann `hochrechnen`, jeweils als Vorschau).
- **Gemessene Einträge ohne Quell-Kennung** (die meisten Läufe vor K4) lassen
  sich keiner Quelle zuordnen; ihre Quellen können zusätzlich geschätzt sein.
  Die Antwort nennt die Zahl je Schritt, abgezogen wird nichts.
- **Seitenzahl und Dauer** stehen nur an einem Teil des Bestands: Seiten nur,
  wo Seitenbilder abgelegt sind; ob `audio_duration` an Transkripten aus
  Jobs steht und in Sekunden zählt, ist nicht an echten Daten geprüft.
- **Tokens vor K3 bei der Transkription** waren ein Zähler der Aufrufe
  (Abschnitt 3.3); nachgetragen stehen sie als Tokens da. Nur der Platzhalter
  der OCR wird erkannt.
- **Die Stichprobe liest jede Library der Plattform** bei jedem Lauf; bei
  vielen Libraries braucht das einen Zwischenstand.
- **Die Stichprobe ist für jeden Owner lesbar**: Wer das Werkzeug in seiner
  Library fährt, sieht Preise aus den Messwerten aller Libraries (nur Zahlen
  und die Zahl der Libraries). Bewusst so gelassen; Owner-Entscheid offen.
- **Live gespeicherte Aufrufe „ohne Angabe“** werden beim Nachtrag nicht mit
  dem nachgetragenen Eintrag desselben Laufs abgeglichen; beide stehen dann
  am Job.
- **Gescheitert vor K3** heißt nur `status: error` am Eintrag; eine leere
  Antwort, die der Secretary damals als Erfolg verbuchte, ist nicht erkennbar.
- **Ein Job mit wiederholten Läufen** (erzwungen neu erschlossen) zählt im
  Preis je Dokument mit der Summe aller Läufe.
- Die Übersetzungen en/it/fr/es der neuen Texte sind nicht gegengelesen.

Nachtrag 30.11.2026 (Abnahme und Seitenzahl): `verbrauch_nachtragen` ist in
der Test-Library gegen die echte Datenbank gelaufen. Der Nachtrag der Messwerte
legt nichts doppelt ab (zweiter Lauf: alles schon vorhanden). Die Vorschau der
Hochrechnung zählte an keiner Quelle eine Seitenzahl, weil keine Seitenbilder
gespeichert waren; seit Werkzeugsatz 2.101.0 nimmt sie die Seitenzahl eines PDF
auch aus dem Feld `pages` im Frontmatter einer Transformation. Diese Zahl hat
das Sprachmodell aus dem Text gelesen; sie ist keine Abrechnungsgröße des
Anbieters, und das Werkzeug weist sie eigens aus. Offen bleibt die Frage, ob
gemessene Läufe ohne Quelldatei von der Zahl der zu schätzenden Dokumente
abgezogen werden.

Nachtrag 30.11.2026 (Textumfang und Modell, Werkzeugsatz 2.102.0). Anlass:
In einem gemessenen Lauf kostete die Transformation eines PDF mit 80 Seiten
knapp das Dreifache der eines PDF mit einer Seite, die Einbettung mehr als
das Dreißigfache. Der Preis je Stück lag damit in beide Richtungen weit
daneben.

- **Transformation und Einbettung je Zeichen.** Bezugsgröße ist, was sich in
  MongoDB zählen lässt, ohne Text zu übertragen (`$strLenCP` in der
  Aggregation, `textumfang-zaehlen.ts`):
  - *Transformation:* Zeichen des Transkripts am Twin, je Artefakt (Vorlage
    mal Sprache) einmal. Abgerechnet werden Vorlage, Transkript und Antwort;
    das Transkript ist der Teil, der mit dem Dokument wächst.
  - *Einbettung:* Zeichen der Chunks des Dokuments im Index. Eingebettet wird
    nicht nur die Transformation, sondern ein Vorspann aus den Metadaten, der
    Text des Dokuments und — wo vorhanden — ein Anhang aus den Transkripten
    der verbundenen Quellen (`ingestion-service.ts`). Die Chunks sind genau
    dieser Text samt Überlappung. Der gespeicherte Chunk-Text ist auf 1.200
    Zeichen gekürzt; wo der Chunk seine Lage trägt (`startChar`, `endChar`),
    zählt die Spanne, sonst die Länge des Textes, jeweils der größere Wert.
- **Preis je Zeichen** = Summe der Kosten durch Summe der Zeichen über
  gemessene Einträge mit Quell-Kennung, deren Umfang in ihrer Library zählbar
  ist (`umfangspreise.ts`). Transformation: je gelungenem Aufruf mit Preis
  einmal das Transkript. Einbettung: der Job als Ganzes, wenn seine Kosten
  vollständig bekannt sind. Gescheitertes, Aufrufe ohne Preis und Antworten
  aus dem Speicher zählen nicht. Aus fremden Libraries kommen nur Längen;
  lässt sich der Umfang einer fremden Library nicht zählen, fehlen ihre Läufe
  im Preis je Zeichen und sie wird gezählt (`umfang.librariesNichtGezaehlt`).
- **Mindest-Stichprobe:** Ein Preis je Zeichen und ein Preis für ein einzelnes
  Modell wird erst ab 3 Jobs benutzt (`STICHPROBE_MIN_JOBS`). Darunter steht er
  unter `preiseNichtBenutzt`.
- **Rückfall, ausdrücklich:** Ist der Umfang an der Quelle nicht zählbar, gibt
  es keinen Preis je Zeichen oder ist seine Stichprobe zu klein, gilt weiter
  der Preis je Stück. Der Posten nennt den Grund (`rueckfall`:
  `umfang_unbekannt`, `ohne_umfangspreis`, `stichprobe_zu_klein`), auch im
  gespeicherten Block.
- **Weiter je Stück und warum:** die Bildanalyse (ein Bild hat keinen
  Textumfang); Transformationen von Sammeldateien und von Text- und
  Markdown-Quellen (ihr Eingangstext ist nicht das Transkript am Twin);
  Transkripte im alten, nach Sprache geschlüsselten Aufbau; ingestierte
  Dokumente ohne Chunks; die Extraktion ohne Seitenzahl bzw. Dauer wie bisher.
- **Modell.** Die Transformation stempelt `llm_model` flach ins Frontmatter,
  wenn die Antwort des Secretary das Modell nennt (`usage.requests[].model`
  der Zeile `template_transform`, sonst `process.llm_info`); nennt sie keines
  oder mehrere, wird nichts geschrieben. Die Hochrechnung bildet Preise je
  Artefakt und je Zeichen zusätzlich je Modell und nimmt für eine
  Transformation mit `llm_model` den Preis ihres Modells, wenn die Stichprobe
  reicht. **Aller Bestand vor 2.102.0 trägt das Feld nicht:** Er steht mit
  `modell: null` da und bekommt den Preis über alle Modelle; das heute
  eingestellte Modell der Library wird nie angenommen.
  `bestand.transformationenMitModell` zählt, wie viele es tragen. Die
  Bildanalyse schreibt ihr Ergebnis nicht über den Stempel und trägt kein
  Modell; die Einbettung ebenfalls nicht (ihr Preis je Zeichen gilt über alle
  Modelle).
- **Gemessene Läufe ohne Quelle** (die offene Frage oben): als Schalter
  gebaut, Vorgabe unverändert. `ohneQuelleAbziehen: true` zieht je Schritt die
  Zahl dieser Jobs von der Zahl der zu schätzenden Stücke ab — nie unter 0,
  nach Stückzahl auf die Posten verteilt, bei Seiten, Sekunden und Zeichen im
  selben Verhältnis (`hochrechnung-abzug.ts`). Die Antwort nennt je Schritt,
  was abgezogen wurde. Der Owner-Entscheid, ob das die Vorgabe wird, steht
  aus.
- **Öffentliche Seite:** Der Reiter „Aufbauen im Einzelnen“ zeigte für
  hochgerechnete Zeilen in der Spalte „Menge“ einen Strich, weil nur gemessene
  Mengen ankamen. Die Route liefert jetzt zusätzlich `hochgerechnetMenge`
  (Seiten, Sekunden, Zeichen — nur Zahlen); die Spalte nennt gemessene und
  geschätzte Mengen zusammen („Dokumente: 953 · Seiten: 16.429“), die Textmenge
  der Schätzung gerundet in Zeichen. „Zusammen“ nennt nur die gelesenen
  Dokumente, ihre Seiten und ihre Aufnahmezeit und bleibt sonst leer. Die
  Admin-Tabelle nennt in der Spalte „Menge“ ebenfalls die Menge der
  Hochrechnung.

Nachbesserung nach der Durchsicht (30.11.2026, weiter Werkzeugsatz 2.102.0):

- **Stückzahl auf der öffentlichen Seite.** Gemessen zählen verschiedene
  Quelldateien, nicht Läufe (`quellen` in Auswertung und Antwort der Route):
  Eine zweimal erschlossene Datei ist ein Dokument. Läufe ohne Quell-Kennung
  zählen nicht mit — ihre Dokumente stehen im Bestand und damit in der
  Hochrechnung; ein Schritt, der nur solche Läufe hat, nennt keine Stückzahl.
  Lesen und Vorbereiten für die Suche: gemessene Quelldateien und geschätzte
  Dokumente sind dieselbe Einheit und stehen als eine Zahl da. Transformation
  und Bildanalyse: geschätzt werden Artefakte (eines je Vorlage und Sprache),
  gemessen sind Quelldateien — getrennt benannt („Dokumente gemessen: N ·
  Aufbereitungen geschätzt: M“), nie addiert.
- **Welche Jobs in den Preis je Zeichen der Transformation eingehen.** Das
  Transkript am Twin ist nur dann die Bezugsgröße, wenn es der Eingang des
  Modells war. Bei Text- und Markdown-Quellen geht die Datei selbst hinaus,
  bei Sammeldateien der zusammengesetzte Text ihrer Quellen, der nirgends
  gespeichert ist. Solche Jobs sind aus der Stichprobe ausgeschlossen und
  gezählt (`umfang.ausgeschlossenEingang`); erkannt an der Endung des Namens
  (Art `text`) und am Merker `compositeSources` am Twin. Im Bestand laufen
  diese Quellen je Stück, mit dem Grund `eingang_nicht_transkript`.
- **Transkript im alten Aufbau** (nach Sprache geschlüsselt): eigener Grund
  `transkript_alter_aufbau` — das Transkript ist da, seine Länge wird in
  diesem Aufbau nicht gezählt.
- **Zeitlimit der Zählung im Index:** 60 Sekunden (`maxTimeMS`). Läuft sie in
  einer fremden Library darüber, fehlen deren Einbettungen im Preis je
  Zeichen (`umfang.indexZeitlimit.fremde`); in der eigenen bricht der Lauf
  nicht ab, die Einbettung wird je Dokument gerechnet (`umfang_zeitlimit`).
  Ein Index auf `{ kind, libraryId, fileId }` wird benutzt, wenn es ihn gibt;
  angelegt wird keiner.
- **Eine Regel für „das Modell eines Aufrufs“** (`modell-regel.ts`), benutzt
  vom Stempel `llm_model` und vom Preis je Modell: nicht gescheiterte
  Token-Zeilen; gibt es darunter Zeilen `template_transform`, entscheiden nur
  diese; genau ein Modell, sonst keines.
- **Kennungen der Posten** (`hochrechnungJobId`, Schlüssel der Anzeige)
  kodieren den Modellnamen; „:“ und „/“ darin führen nicht mehr zu gleichen
  Kennungen.

Offen dazu:

- **Die Admin-Tabelle** nennt in der Spalte „Herkunft“ weiter „gemessen: N von
  M Dokumenten“ aus Jobs plus geschätzten Stück; dort ist die Zählung nach
  Quelldateien noch nicht nachgezogen.
- **Nicht gegen eine echte Datenbank gelaufen.** Ob die Aggregationen auf
  großen Sammlungen schnell genug sind (die Zählung der Chunks liest jede
  Library der Stichprobe mit gemessenen Einbettungen), ist nicht gemessen.
- **Ob der Secretary in der Antwort der Transformation das Modell nennt**, ist
  nur aus dem Aufbau des Blocks `usage` geschlossen, nicht an einem echten
  Lauf geprüft.
- **Die Stichprobe für Preise je Zeichen ist anfangs klein:** Sie braucht
  Läufe mit Quell-Kennung (seit 30.11.2026 gespeichert); nachgetragene ältere
  Messwerte tragen keine.
- **Ein neu ingestiertes Dokument** zählt im Preis je Zeichen mit den Kosten
  aller Läufe seines Jobs, der Index aber nur mit dem letzten Stand.
- **Der Abzug zählt bei Transformation und Bildanalyse einen Job als ein
  Artefakt**; nach Art der Quelle (PDF, Aufnahme) wird nicht getrennt.

### K6 · Kostenbelege und Datenhaltung — gebaut 30.11.2026

Vorgabe (Owner):

- **Beleg**: Bezeichnung, Art (Datenbank, Server, Speicher, Sprachmodelle,
  Arbeit, Sonstiges), Zeitraum von–bis, Betrag mit Währung, Verteilung,
  optional die Rechnung als Datei. Bei „Arbeit“ wahlweise Stunden mal Satz.
- Ein Beleg über mehrere Monate wird gleichmäßig auf seine Monate verteilt.
- Verteilung je Beleg: nach belegtem Platz, oder „nur intern“ (Arbeit), oder
  „nur Abgleich“.
- **Sprachmodelle nur als Abgleich.** Ihre Kosten sind schon je Frage und je
  Dokument gezählt; die Rechnung des Anbieters ist die Gegenprobe.
- Monat ohne Beleg heißt „kein Beleg“, nicht 0 € und nicht Vormonat.
- **Schnappschuss**: einmal im Monat die Größen je Library aus
  `src/lib/speicher/**` festhalten; die Monatskosten im Verhältnis des
  belegten Platzes verteilen (`herkunft: verteilt`).
- Nicht messbar: der Vektor-Suchindex und nie erschlossene Dateien im
  Speicher des Owners.
- Rechnungsdateien sind nie öffentlich.

**So gebaut:**

- **Belege** liegen plattformweit in einer Sammlung (`kostenbelege`,
  `src/lib/repositories/kostenbelege-repo.ts`). Dokument: `_id`,
  `bezeichnung`, `art`, `von`, `bis` (Tage `JJJJ-MM-TT`, beide
  eingeschlossen), `betragEur`, `waehrung: 'EUR'`, `verteilung`
  (`nach_platz` | `nur_intern` | `nur_abgleich`), `stunden`,
  `stundensatzEur`, `createdAt`, `updatedAt`. Routen
  `GET`/`POST /api/admin/belege`, `PATCH`/`DELETE …/[belegId]`, nur
  `KS_ADMIN_EMAIL`. Ein Schema (`src/lib/belege/beleg-schema.ts`) prüft in
  Route und Formular; es erzwingt: Sprachmodelle nur `nur_abgleich`, Arbeit
  nur `nur_intern`, nur Euro, Stunden mal Satz nur bei Arbeit (der gerechnete
  Betrag wird mit Stunden und Satz gespeichert).
- **Monate eines Belegs** (`src/lib/belege/beleg-monate.ts`): Ganze Monate
  wiegen je 1 — Januar und Februar bekommen dasselbe. Ein angebrochener Monat
  zählt mit dem Bruchteil, der abgedeckt ist (abgedeckte Tage durch Tage des
  Monats); der Betrag teilt sich im Verhältnis dieser Gewichte. 15.11. bis
  14.12.: November 16/30, Dezember 14/31, also 54,1 % und 45,9 %.
- **Summen eines Monats** (`beleg-summen.ts`): verteilt, nur intern (davon
  Arbeit mit Stunden), Sprachmodelle, sonstiger Abgleich — je `null`, wenn
  kein Beleg den Monat berührt.
- **Messung** (`src/lib/speicher/**`, aus dem Entwurf übernommen):
  `$collStats` aller Sammlungen, höchstens sechs zugleich, keine Dokumente;
  Zuordnung über den Namen der Vektor-Sammlung in der Config und über
  `<präfix>__<libraryId>`. Was zu keiner Library gehört, ist „gemeinsam“
  (kein `__`) oder „verwaist“ (unbekannte Library, oder eine Vektor-Sammlung,
  die mehrere Libraries nennen). Eine nicht lesbare Sammlung steht mit Grund
  im Schnappschuss und fehlt erklärt in den Summen. „Belegt“ = Daten auf der
  Platte (komprimiert) plus Indizes. Die freie Eingabe der Monatskosten aus
  dem Entwurf ist entfallen, ebenso die Seite „Speicher“; E-Mail-Adressen
  stehen nicht mehr in den Daten.
- **Schnappschuss**: plattformweit eine Sammlung (`speicher_schnappschuesse`),
  je Monat ein Kopf (`_id: kopf:<JJJJ-MM>`, Lauf, Zeitpunkt, Auslöser, Summen,
  nicht gelesene Sammlungen), je Library eine Zeile (Einträge, Rohgröße,
  belegt, Indizes, ihre Sammlungen) und eine Zeile „gemeinsam und verwaist“.
  Geschrieben werden erst die Zeilen, dann der Kopf; gültig sind nur die
  Zeilen des Laufs im Kopf. **Automatisch**: Der Jobs-Worker
  (`src/lib/external-jobs-worker.ts`) ruft in seinem Takt
  `schnappschussBeiBedarf()`; geprüft wird höchstens stündlich je Prozess, und
  der erste Takt eines Monats ohne Schnappschuss nimmt einen. Laufen mehrere
  Prozesse, gilt am Ende der jüngste Lauf. Abschalten mit
  `SPEICHER_SCHNAPPSCHUSS_AUTO=false`. **Von Hand**: „Schnappschuss jetzt
  nehmen“ auf der Seite Kosten (`POST /api/admin/speicher/schnappschuss`),
  nur für den laufenden Monat, ersetzt den vorhandenen. Einen vergangenen
  Monat kann man nicht nachmessen: Er bleibt „kein Schnappschuss“ und bekommt
  keinen Wert aus einem anderen Monat.
- **Verteilung** (`src/lib/speicher/datenhaltung-verteilen.ts`): Betrag des
  Monats aus Belegen „nach belegtem Platz“ mal Anteil der Library am belegten
  Platz aller Libraries im Schnappschuss desselben Monats, gekennzeichnet mit
  `herkunft: 'verteilt'`. Ohne Betrag gibt es ausdrückliche Zustände, nie 0:
  `kein_beleg`, `kein_schnappschuss`, `nicht_im_schnappschuss` (Library kam
  nach der Messung dazu), `nichts_belegt` (keine Library belegt Platz — dann
  wird auch nicht gleichmäßig geteilt).
- **Gegenprobe Sprachmodelle** (`src/lib/belege/gegenprobe.ts`): Belege der
  Art Sprachmodelle im Monat gegen das im Monat Gemessene (Fragen plus
  gemessene Erschließung, ohne Hochrechnung), mit Differenz. Ohne Kurs oder
  ohne Beleg gibt es keine Differenz; fehlt dem Gemessenen etwas, steht „≥“.
- **Sichten** (Rest von K7): Seite „Belege“
  (`/settings/account/kosten/belege`, Figma E) mit drei Kacheln, Tabelle,
  Formular und Löschen mit Rückfrage; Übersicht (Figma A) mit der Zeile zum
  Monatsbetrag, den Spalten Datenhaltung und Belegt, den Zeilen „Summe“ und
  „Gemeinsam und verwaist“ und dem Kasten zur Gegenprobe; Detailseite (Figma B)
  mit „Datenhaltung im Detail“: drei Kacheln aus dem Schnappschuss, die
  Sammlungen der Library und — auf Knopfdruck, jetzt gemessen
  (`GET /api/admin/speicher/[libraryId]`) — Zusammensetzung und „Vom Original
  zum Suchindex“. Öffentlich (Figma C): Kachel „Aufbewahren“ mit dem Anteil
  der Library im laufenden Monat („≈“) oder dem Zustand, und „Ein Jahr im
  Vergleich“; neue Route `/api/chat/[libraryId]/verbrauch/aufbewahren`
  (Gast-Ausnahme in `src/middleware.ts`), die nur Beträge dieser Library
  liefert.

**Nachbesserung nach der Durchsicht (30.11.2026):**

- **Zwei Läufe zugleich** (zwei Klicks, oder ein Klick während des
  automatischen Laufs) konnten einen Kopf ohne Zeilen hinterlassen. Jetzt
  wechselt der Kopf nur zu einem jüngeren Lauf, nach dem Schreiben wird er neu
  gelesen, und entfernt wird nur, was älter ist als der geltende Lauf. Ein Kopf
  ohne Zeilen zählt für jeden Leser als „kein Schnappschuss“, und der
  automatische Lauf repariert ihn. Die Wahl `ersetzen` ist entfallen.
- **Unvollständiger Schnappschuss**: Waren Sammlungen nicht lesbar, ist der
  Schnappschuss `unvollstaendig` und wird NICHT zum Verteilen benutzt (Zustand
  `schnappschuss_unvollstaendig`; öffentlich dieselbe Formulierung wie „noch
  nicht gemessen“). Der automatische Lauf versucht es bei den nächsten
  stündlichen Prüfungen erneut, höchstens dreimal je Monat; danach bleibt der
  letzte stehen, das Protokoll meldet es als Fehler, und die Seite Kosten
  zeigt die nicht gelesenen Sammlungen mit dem Knopf zum Neu-Nehmen.
  `$collStats` wartet je Sammlung höchstens 30 Sekunden.
- **Eine Library ohne Daten** hat den Zustand `nichts_belegt`, nie „verteilt“
  mit 0 €.
- **Beträge in ganzen Cent**: Die Monate eines Belegs ergeben genau den Beleg,
  die Anteile der Libraries genau den Monatsbetrag (größte Reste; bei
  Gleichstand der frühere Monat bzw. die kleinere Kennung). Die öffentliche
  Sicht rechnet dieselbe Verteilung über alle Libraries und stimmt deshalb auf
  den Cent mit der Admin-Sicht überein. Ein direkt eingegebener Betrag wird
  auf Cent gerundet gespeichert.
- **Nicht mehr vorhandene Libraries**: Steht eine Library im Schnappschuss,
  aber nicht mehr auf der Plattform, behält sie ihren Anteil; er steht in
  einer eigenen Zeile, damit die Zeilen die Summe ergeben.
- **Zuordnung der Sammlungen**: Ein Name ohne zweiten Trenner wird nicht mehr
  um sein erstes Zeichen gekürzt gesucht. Ergeben zwei Kennungen dasselbe
  (bereinigte oder gekürzte) Namensende, ist die Sammlung mehrdeutig: gemeldet
  und keiner zugeschlagen.
- **Öffentliche Routen** `verbrauch/aufbauen` und `verbrauch/aufbewahren`
  lesen mit der aufgelösten Kennung der Library (der Pfad kann ein Slug sein)
  und nennen bei einem internen Fehler nur einen neutralen Satz.
- **Belege**: Obergrenzen (Betrag 1.000.000 €, 10.000 Stunden, Stundensatz
  1.000 €). Das Formular liest deutsche Zahlen: Komma für Nachkommastellen,
  Punkt nur für Tausender — „1.234“ ist 1234, „1.234,50“ ist 1234,5,
  „1234.5“ wird abgelehnt.
- **Gegenprobe**: Ist das Gemessene eine Untergrenze, steht die Differenz als
  „höchstens“ da; hochgerechnete Einträge zählen auf der gemessenen Seite
  nicht mit, und die Seite sagt es.
- **Liste der Libraries**: Steht dieselbe Kennung in mehreren Dokumenten, gilt
  je Feld die erste Kopie in fester Reihenfolge, die es trägt.

**Abweichend von der Vorgabe:**

- **Die Verteilung wird beim Lesen gerechnet, nicht abgelegt.** Ein
  gespeicherter Anteil wäre falsch, sobald ein Beleg dazukommt oder
  korrigiert wird. Folge: Ein geänderter Beleg wirkt sofort auf alle Monate
  seines Zeitraums, auch öffentlich.
- **Die Rechnung als Datei ist nicht gebaut.** Das Formular zeigt das Feld
  ausgegraut („folgt“); einen Dateispeicher dafür gibt es noch nicht.
- **Zusammensetzung und Stufen sind nicht Teil des Schnappschusses.** Sie
  lesen alle Dokumente einer Library durch und werden deshalb nur auf Abruf
  und für den Stand von jetzt gemessen. Die Zusammensetzung nennt Rohgrößen
  (unkomprimiert), die Indizes wie auf der Platte; die Seite sagt das.

**Annahmen, vom Owner zu bestätigen:**

- **Belege plattformweit in einer Sammlung**, nicht je Library.
- **Schnappschuss plattformweit in einer Sammlung**, ein Dokument je Monat
  und Library plus eines für „gemeinsam und verwaist“.
- **O7**: Der Monatsbetrag geht ganz auf die Libraries; gemeinsame und
  verwaiste Sammlungen zählen im Nenner nicht mit und werden so anteilig
  umgelegt. Sie stehen als eigene Zeile mit ihrer Größe und „umgelegt“ da.
- **Nur Euro.** Eine andere Währung wird abgelehnt, nicht umgerechnet.
- **Angebrochene Monate** nach abgedecktem Bruchteil (siehe oben).
- **Arbeit** lässt nur „nur intern“ zu, **Sprachmodelle** nur „nur Abgleich“;
  die übrigen Arten alle drei Verteilungen.
- **Ein unvollständiger Schnappschuss wird gar nicht verteilt** (strengere
  Variante) — auch nicht für die Libraries, deren Sammlungen lesbar waren.
- **Dezimalpunkt im Formular wird abgelehnt**, nicht gedeutet.
- **Ein Beleg kann nicht negativ sein** (keine Gutschriften).
- **Der automatische Schnappschuss hängt am Jobs-Worker** und misst beim
  ersten Takt eines Monats — also den Stand vom Monatsanfang. Wer den Stand
  vom Monatsende will, nimmt ihn von Hand neu.
- **„Ein Jahr im Vergleich“** meint die zwölf Kalendermonate bis
  einschließlich des laufenden. Balken gibt es nur, wenn Aufbauen, die Fragen
  der zwölf Monate und das Aufbewahren für alle zwölf Monate bekannt sind.
  Sonst steht da, was bekannt ist (etwa „1 von 12 Monaten“) und was fehlt;
  hochgerechnet wird nicht.
- **Öffentlich geht nur der Betrag hinaus**, weder Anteil noch Größe: Aus
  Betrag und Anteil ließe sich der Monatsbetrag der Plattform rückrechnen.
- **Die Gegenprobe rechnet mit `VERBRAUCH_USD_EUR_KURS`**, die Belege stehen
  in Euro; ein Teil der Differenz ist deshalb Kurs.

Offen:

- **Nicht gegen eine echte Datenbank gelaufen**, nichts im Browser angesehen;
  nur Unit-Tests. Ungeprüft insbesondere: was `$collStats` auf der
  eingesetzten Datenbank liefert (auch für Sichten und Zeitreihen-Sammlungen),
  ob die Zuordnung der Sammlungen den Bestand trifft, und wie lange die
  Aufschlüsselung einer großen Library braucht.
- **Rechnung als Datei** samt Ablage, die nie öffentlich ist.
- **Vergangene Monate haben keinen Schnappschuss** und bleiben unverteilt;
  Belege für sie zählen nur in der Belege-Sicht und der Gegenprobe.
- **Der Blob-Speicher ist nicht im Schnappschuss** und geht nicht in die
  Verteilung ein; verteilt wird nur nach Platz in der Datenbank. Er steht nur
  in der Aufschlüsselung auf Abruf.
- **Wer einen Beleg erfasst oder geändert hat**, wird nicht festgehalten.
- **Die öffentliche Route liest je Aufruf** die Belege des Jahres, die Köpfe
  von zwölf Schnappschüssen und die Fragen von zwölf Monaten (bis zur
  Obergrenze der Auswertung); ein Zwischenspeicher fehlt.
- **Läuft der Worker nicht** (`JOBS_WORKER_AUTOSTART=false`), gibt es keinen
  automatischen Schnappschuss.
- **Die öffentliche Antwort verrät je Monat**, ob ein Beleg zur Verteilung
  und ob ein Schnappschuss vorliegt (über den Zustand und die Zahl der
  bekannten Monate).
- **Belegt nur eine Library Platz**, ist ihr öffentlicher Betrag der
  Monatsbetrag der Plattform.
- **Kein Zwischenspeicher**: Jeder anonyme Aufruf von `verbrauch/aufbewahren`
  liest die Fragen von zwölf Monaten, die Belege des Jahres und die Größen
  aller Libraries aus bis zu zwölf Schnappschüssen.
- **`$collStats`** nimmt nur das erste Dokument der Antwort — auf einem
  Replica Set das einzige, auf einem Sharded Cluster nur das eines Shards.
- **Uhren der Prozesse**: Welcher Lauf „jünger“ ist, entscheidet sein
  Zeitstempel. Geht die Uhr eines Prozesses deutlich nach, verliert sein Lauf
  gegen einen vorhandenen Kopf, auch gegen einen ohne Zeilen.
- **Die Obergrenzen der Belege** sind gesetzt, nicht abgestimmt.
- Die Übersetzungen en/it/fr/es der neuen Texte sind nicht gegengelesen.

### K7 · Sichten — gebaut 30.11.2026

Der erste Teil entstand vor K5 und K6; Datenhaltung, Belege und die
Speicher-Details kamen mit K6 dazu (siehe dort). Stand des ersten Teils:

- **Admin** unter „Mein Konto → Kosten" (`/settings/account/kosten`, nur
  `KS_ADMIN_EMAIL`): alle Libraries mit Erstellen (gemessen, seit Beginn der
  Messung), Befragen im Monat und Datenhaltung; Detailseite je Library mit den
  Schritten (Menge, Kosten, Preis je Einheit, Herkunft). Routen
  `/api/admin/kosten` und `/api/admin/kosten/[libraryId]`.
- **Öffentlich** auf `/explore/<slug>/verbrauch`: drei Reiter „Überblick",
  „Fragen im Einzelnen" (die bisherige Seite), „Aufbauen im Einzelnen"; fünf
  Sprachen. Route `/api/chat/[libraryId]/verbrauch/aufbauen`, anonym lesbar wie
  die Fragen, nur Zahlen je Schritt. Alte Links mit `sicht`/`monat` landen im
  Reiter Fragen.
- **Datenhaltung / Aufbewahren** zeigte zunächst „noch nicht erfasst"; seit K6
  steht dort der verteilte Anteil des Monats oder der Zustand („kein Beleg",
  „kein Schnappschuss" bzw. öffentlich „noch nicht gemessen"), nie 0.
- **Erstellen / Aufbauen** umfasst, was seit dem 30.11.2026 gemessen ist, und
  seit K5 den hochgerechneten Altbestand, sobald für die Library ein
  Nachtrag-Lauf gelaufen ist (mit „≈“ und gemessenem Anteil). Ohne Lauf sagen
  die Seiten, dass der Altbestand fehlt.
- Für den Bau angenommen, vom Owner noch nicht bestätigt: **O6** (öffentlich
  auch die Schritte) und **O4** (Testläufe und gescheiterte Aufrufe zählen mit).
- Belege (Figma E) und Speicher-Details (Figma B, unterer Teil) sind mit K6
  gebaut. Nicht im Browser gegen echte Daten angesehen; die Übersetzungen
  en/it/fr/es sind nicht gegengelesen.

Ursprünglicher Zuschnitt:


- **Admin** (`KS_ADMIN_EMAIL`), Figma A, B, E: alle Libraries mit Erstellen,
  Befragen, Datenhaltung und gemessenem Anteil; eine Library mit Schritten
  (Menge, Kosten, Preis je Einheit, Herkunft) und Zusammensetzung des
  Speichers; Belege mit Betreuung.
- **Öffentlich**, Figma C, auf `/explore/<slug>/verbrauch`: drei Beträge
  (Aufbauen, Fragen, Aufbewahren), Jahresvergleich, ein Satz zum Inhalt.
  Gerundet, ohne Technikbegriffe, „≈“ erklärt. Fünf Sprachen. Nur Zahlen:
  kein Dateiname, kein Titel, keine Person.

## 5. Offen

- **O3 — entschieden (Owner, 01.12.2026):** Energie für Schritte ohne Tokens
  (OCR nach Seiten, Transkription nach Minuten) bekommt eine eigene obere
  Grenze je Einheit, siehe Nachtrag unten.
- **O4**: Zählen Testläufe und abgebrochene Jobs zur Summe der Library?
- **O6**: Zeigt die öffentliche Sicht nur die drei Summen oder auch die
  Schritte der Erschließung?
- **O7**: Gemeinsame Sammlungen (Aufträge, Fragen-Log) anteilig umlegen oder
  als eigenen Posten zeigen? Für K6 angenommen: anteilig umlegen und als
  eigene Zeile mit Größe zeigen; Bestätigung offen.
- **O9**: Die Annahmen aus K6 (Abschnitt 4) bestätigen, darunter
  angebrochene Monate, nur Euro, Zeitpunkt des Schnappschusses und der
  Zeitraum von „Ein Jahr im Vergleich“.
- **O8**: Betreuung später als vierte Kostenart, und nach welchem Schlüssel?

Nachtrag 01.12.2026 (O3, Energie des Aufbauens, Werkzeugsatz 2.103.0). Überall,
wo die Kosten des Aufbauens in Euro stehen, steht daneben die Energie in
Wattstunden — öffentlich (`/explore/<slug>/verbrauch`, Überblick und „Aufbauen
im Einzelnen“), in „Mein Konto → Kosten“ und in den Antworten der Brücke.

- **Regel** (`src/lib/verbrauch/energie.ts`): Tokens 0,4 Wh je 1.000 (wie bei
  den Fragen); eine Seite Texterkennung und eine Minute Transkription je
  1,2 Wh. Die 1,2 Wh sind eine **Annahme** des Owners (eine Seite bzw. Minute
  zählt wie 3.000 Tokens), keine zitierte Quelle und kein Messwert. Alles ist
  eine obere Grenze; Speichern ist nicht enthalten.
- **Gemessen:** je Aufruf gerechnet und als eigenes Feld `energieWh` der Summe
  geführt — an den Mengen der Summe ist nicht erkennbar, was aus dem Speicher
  kam. Speicher und Wege ohne Modell zählen 0 Wh; ein Aufruf ohne Angabe hat
  keine Energie, die Summe ist dann eine Untergrenze („mindestens“).
- **Hochgerechnet:** Seiten und Sekunden aus der Menge; Zeichen, Dokumente und
  Artefakte aus der Energie je Einheit derselben Stichprobe wie der Preis
  (dieselben Zeilen, derselbe Nenner). Gespeichert als optionales Feld
  `energieWh` am Block `hochrechnung`.
- **Ältere Hochrechnungen** ohne das Feld: Posten je Seite und Sekunde werden
  beim Lesen gerechnet; bei den anderen Einheiten ist die Energie unbekannt
  (kein Ersatzwert), die Anzeige sagt „mindestens“. Nach dem Ausrollen alle
  Libraries neu hochrechnen.
- **Aufbewahren** hat keine Energieangabe; die Seite sagt das, statt 0 zu
  zeigen.

Nachtrag 01.12.2026 (Dauer der Aufnahmen, Werkzeugsatz 2.107.0). Anlass: Die
Extraktion von Audio und Video wurde nur je Sekunde geschätzt, wenn am
Transkript `audio_duration` bzw. `video_duration` steht — das schreibt nur der
Weg über die Oberfläche, im Bestand fehlt es fast überall. Sonst galt ein Preis
je Dokument aus kurzen Aufnahmen; Kosten und Energie langer Aufnahmen lagen
damit viel zu niedrig.

- **Ableitung** (`src/lib/verbrauch/aufnahmedauer.ts`): Fehlt die Dauer, gilt
  Zeichen des Transkripts mal „Sekunden je Zeichen“. Das Verhältnis ist Summe
  der gemessenen Sekunden durch Summe der Transkript-Zeichen über gemessene
  Extraktionen mit Sekunden-Zeilen, Quell-Kennung und zählbarem Transkript am
  Twin — plattformweit, nur Zahlen. Ein Job zählt nur ganz (keine gescheiterte
  Sekunden-Zeile, keine aus dem Speicher); eine mehrfach gemessene Quelle zählt
  einmal, mit dem Lauf der meisten Sekunden (am Twin steht nur ein Transkript).
  Benutzt wird es ab drei Quellen, wie die Preise je Zeichen.
- **Posten:** eigener Posten neben dem mit gespeicherter Dauer — Einheit
  `sekunden`, `mengeAus: "transkriptlaenge"` am Block `hochrechnung`, Preis und
  Energie je Sekunde wie sonst. `bestand.mitDauer` zählt weiter nur
  gespeicherte Dauer, `bestand.dauerAusTranskript` die abgeleitete; die
  Antwort nennt `sekundenJeZeichen` mit Stichprobe und dem, was nicht einging.
- **Rückfall, benannt:** Ohne Preis je Sekunde (`ohne_sekundenpreis`), ohne
  taugliche Messung (`ohne_dauerverhaeltnis`), unter der Mindest-Stichprobe
  (`stichprobe_zu_klein`) oder ohne zählbares Transkript (`umfang_unbekannt`,
  `transkript_alter_aufbau`) bleibt die Aufnahme je Dokument. Es gibt keinen
  Ersatzpreis und kein angenommenes Sprechtempo.
- **Grenze:** Das Verhältnis ist das Sprechtempo der Stichprobe. Pausen und
  Musik stehen nicht im Transkript — die echte Dauer liegt dann höher. Ältere,
  nachgetragene Messwerte tragen keine Quelle und gehen nicht ein; wie viele
  Jobs heute taugen, zeigt erst eine Vorschau (`sekundenJeZeichen.stichprobe`,
  `nichtGezaehlt`).
- **Anzeige:** unverändert — Sekunden stehen öffentlich und im Konto als
  Aufnahmezeit; die öffentliche Route gibt `mengeAus` nicht heraus. Nur
  Unit-Tests, in keiner Library ausgeführt; danach neu hochrechnen.

## 6. Reihenfolge und Abnahme

K0 ausrollen → K1 → K2 → K3 → K4 → K5 → K6 → K7. K6 hängt nicht an K1–K5
und kann parallel laufen.

Abnahme gesamt: An einer Test-Library ein PDF, eine Audiodatei und eine
Webseite erschließen; die Summe „Erstellen“ stimmt mit der Summe der
zugehörigen Einträge in `request_metrics` des Secretary überein.
