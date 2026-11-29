---
name: verbrauch-der-erschliessung
overview: "Die Verbrauchsseite einer Library zeigt heute nur die Fragen. Was das Erschließen der Dokumente gekostet hat (OCR, Transkription, Transformation, Übersetzung, Einbettung), wird in KnowledgeScout nirgends gespeichert. Der Plan legt den Verbrauch je Job und Phase ab und erweitert die Seite um die Erschließung. Er braucht beide Repos: der Secretary rechnet die Kosten bereits, schickt sie in den Rückrufen der Jobs aber nicht mit."
vorhaben: []
status: geplant
todos:
  - id: v0-messen
    content: "V0 Messen: je Aufrufweg der Erschließung einen echten Lauf mitschneiden und festhalten, was der Secretary heute liefert (Tabelle in Abschnitt 2 gegen die Wirklichkeit prüfen, Lücken eintragen)."
    status: pending
  - id: v1-secretary
    content: "V1 Secretary: einheitlicher Block `usage` im Abschluss-Rückruf aller Job-Handler und in den synchronen Antworten; `X-Library-Id` und `X-Job-Id` an allen Routen der Erschließung lesen; Preis `null` statt 0, wenn keiner bekannt ist."
    status: pending
  - id: v2-ks-speichern
    content: "V2 KnowledgeScout speichern: Verbrauch je Job und Phase in einer eigenen Sammlung ablegen (Rückruf-Route, Template-Phase, Übersetzungen, Ingest, Bildanalyse); Korrelations-Header an allen Aufrufen der Erschließung senden."
    status: pending
  - id: v3-ks-zeigen
    content: "V3 KnowledgeScout zeigen: Route und Verbrauchsseite um die Erschließung erweitern (Summe gesamt, je Monat, je Phase), getrennt von den Fragen; fünf Sprachen."
    status: pending
  - id: v4-vergangenheit
    content: "V4 Vergangenheit (Owner-Entscheid): Nachtrag aus `request_metrics` des Secretary für die letzten 30 Tage, oder als Lücke ausweisen."
    status: pending
  - id: v5-datenhaltung
    content: "V5 Datenhaltung (Nachtrag 29.11.): Größen der Sammlungen je Library monatlich festhalten und die Monatskosten für Server und Datenbank danach verteilen; dritte Kostenart neben Erstellen und Befragen."
    status: pending
  - id: v6-zwei-sichten
    content: "V6 Zwei Sichten (Nachtrag 29.11.): technische Sicht für den Plattform-Admin (alle Libraries, je Schritt, Herkunft der Zahlen) und öffentliche Sicht mit Größenordnungen auf der Verbrauchsseite."
    status: pending
---

# Verbrauch der Erschließung

> Anlass (28.11.2026): Der Owner sieht auf der Verbrauchsseite einer neu
> gebauten Library nur die Fragen, nicht den Aufwand für das Erschließen der
> Dokumente. Nachbar der Verbrauchsseite vom 10.11.2026
> (`src/lib/verbrauch/**`, `src/components/library/verbrauch/**`).
>
> Zwei Repos: `CommonKnowledgeScout` (KS) und `CommonSecretaryServices`
> (Secretary). Der Owner bearbeitet beide in einer Sitzung.

## 1. Befund

**KnowledgeScout speichert den Verbrauch der Erschließung nicht.**

- Fragen: `usageAusSecretaryAntwort` (`src/lib/chat/common/llm-usage.ts`) liest
  `usage` aus der Antwort von `/api/transformer/chat`; die Frage legt
  `tokenUsage` im Fragen-Log ab. `listVerbrauchZeilen`
  (`src/lib/db/queries-verbrauch.ts`) liest nur diese Sammlung.
- Erschließung: Kein Job, kein Schritt und kein Dokument trägt Tokens oder
  Kosten. Die Rückruf-Route (`src/app/api/external/jobs/[jobId]/route.ts`)
  schreibt `body.process` nur ins Debug-Protokoll.

**Der Secretary rechnet die Kosten, gibt sie den Jobs aber nicht mit.**

- Jeder Aufruf eines Modells wird als `LLMRequest` mit `tokens` und `cost`
  (USD) erfasst (`src/core/models/llm.py`); `LLMInfo.to_dict()` liefert
  `total_tokens` und `total_cost`. Quellen des Preises: `usage.cost` von
  OpenRouter, Seitenpreis bei Mistral OCR, Schätzung bei der Einbettung
  (`estimate_embedding_cost`).
- Die Abschluss-Rückrufe der Job-Handler (`src/core/processing/handlers/*`)
  tragen `phase`, `message`, `data` und höchstens `process: { id }`. Kein
  `llm_info`, kein `usage`. Ausnahme: `office_handler` schickt
  `process_info.to_dict()`.
- Jeder Aufruf landet als Metrik in MongoDB (`request_metrics`,
  `src/core/mongodb/metrics_repository.py`) mit Tokens, Kosten, Modell und den
  Korrelations-Kennungen des Aufrufers. Aufbewahrung: 30 Tage (TTL-Index).
- Korrelations-Header gibt es schon (`src/utils/correlation.py`): `X-Job-Id`,
  `X-Source-Item-Id`, `X-Library-Id`, `X-Query-Id`, `X-Chat-Id`. KS sendet sie
  bei Fragen und bei der Bildanalyse, bei den übrigen Wegen der Erschließung
  nicht (in V0 je Weg bestätigen).
- `0.0` bedeutet im Secretary an mehreren Stellen „Preis unbekannt“. Nur die
  Chat-Route übersetzt das nach außen in `cost: null` (`_chat_usage`).

## 2. Wege der Erschließung

Stand aus dem Lesen beider Repos; **V0 prüft jede Zeile an einem echten Lauf.**

| Schritt | KS ruft | Antwort | Secretary kennt Tokens | Secretary kennt Preis | Kommt heute bei KS an |
|---|---|---|---|---|---|
| PDF-Extraktion (nativ, OCR) | `/api/pdf/process*` | Rückruf | je nach Methode | Seitenpreis bei Mistral OCR | nur `usage_info.pages_processed` |
| Office | `/api/office/process` | Rückruf | je nach Inhalt | wie PDF | `process` im Rückruf, ungelesen |
| Audio, Video | `/api/audio/*`, `/api/video/process` | Rückruf | ja | ja, sofern der Anbieter ihn meldet | nein |
| Transformation mit Vorlage | `/api/transformer/*` | synchron | ja (`process.llm_info`) | ja (`total_cost`) | ja, wird aber nicht gelesen |
| Übersetzung | `/api/transformer/*` | synchron | ja | ja | ja, wird aber nicht gelesen |
| Bildanalyse (Composite) | `/api/image-analyzer/process` | synchron | ja | ja | ja, wird aber nicht gelesen |
| Einbettung (Ingest) | in V0 klären | in V0 klären | ja | geschätzt | in V0 klären |
| Web-Quellen, Playlists | in V0 klären | in V0 klären | – | – | in V0 klären |

## 3. Zielbild

Auf der Verbrauchsseite steht neben „Fragen“ ein zweiter Bereich
„Erschließung“:

- **Summe der Library insgesamt** (seit Beginn der Aufzeichnung) und **je
  Monat**: Kosten in Euro, Tokens, Energie (obere Grenze), Zahl der Läufe.
- **Aufteilung nach Schritt**: Extraktion, Transformation, Übersetzung,
  Einbettung, Bildanalyse.
- **Ehrliche Lücken**: Läufe ohne Preis zählen als „ohne Preis“, die Summe
  heißt dann Untergrenze, wie bei den Fragen. Schritte ohne Tokens (OCR nach
  Seiten) zeigen Seiten statt Tokens und gehen nicht in die Energie ein.
- **Beginn der Aufzeichnung** steht sichtbar auf der Seite. Was davor
  erschlossen wurde, ist nicht enthalten.
- Wie bisher nur Zahlen: kein Dateiname, kein Titel, keine Person.

## 4. Wellen

### V0 · Messen (beide Repos, kein Code)

Je Zeile aus Abschnitt 2 einen Lauf an einer Test-Library fahren und
festhalten: welcher Endpunkt, synchron oder Rückruf, was steht in der Antwort,
was in `request_metrics`. Ergebnis ist die korrigierte Tabelle in diesem Plan.
Erst danach wird der Vertrag in V1 festgelegt.

### V1 · Secretary: einheitlicher Block `usage`

Ein Block, überall gleich, im Abschluss-Rückruf aller Handler und in den
synchronen Antworten der Erschließung:

```json
"usage": {
  "total_tokens": 18234,
  "prompt_tokens": 17020,
  "completion_tokens": 1214,
  "cost": 0.0213,
  "cost_currency": "USD",
  "requests": [
    { "purpose": "transcription", "model": "…", "tokens": 9120, "cost": 0.011, "unit": "tokens" },
    { "purpose": "ocr", "model": "mistral-ocr-latest", "pages": 12, "cost": 0.012, "unit": "pages" }
  ]
}
```

- Derselbe Aufbau wie `usage` der Chat-Route (`_chat_usage`); diese Funktion
  wird zur gemeinsamen Quelle.
- `cost: null`, wenn für einen Aufruf kein Preis bekannt ist. Die Summe ist
  dann `null` **oder** eine ausgewiesene Untergrenze (`cost_incomplete: true`);
  in V1 entscheiden, nicht beides mischen.
- Antworten aus dem Cache des Secretary: `usage` mit `from_cache: true` und
  ohne Kosten, damit KS sie nicht doppelt zählt.
- Fehlgeschlagene Jobs melden den bis dahin angefallenen Verbrauch im
  Fehler-Rückruf.
- Die Routen der Erschließung lesen `X-Library-Id` und `X-Job-Id` und legen
  sie an der Metrik ab (heute nur Chat und Bildanalyse).
- Doku unter `docs/` des Secretary nachziehen; die Kopie in KS
  (`docs/_secretary-service-docu/`) ebenfalls.

Abwärtskompatibel: Der Block ist zusätzlich. KS vor V2 ignoriert ihn.

### V2 · KnowledgeScout: speichern

- **Ablage**: eigene Sammlung (Arbeitsname `erschliessung_verbrauch`), ein
  Eintrag je Job und Phase: `libraryId`, `jobId`, `phase`, `zeit`, `tokens`,
  `kostenUsd`, `seiten`, `modell`, `ausSpeicher`, `ohnePreis`. Kein Dateiname,
  keine `fileId` in der öffentlichen Antwort. Repository nach
  [`mongodb-repository-pattern.md`](../../architecture/mongodb-repository-pattern.md).
  Grund für die eigene Sammlung: Job-Dokumente werden aufgeräumt
  (`jobs_aufraeumen`), der Verbrauch soll bleiben.
- **Lesen**: eine Funktion neben `usageAusSecretaryAntwort`, die den Block aus
  V1 liest. Fehlt er, wird ein Eintrag „ohne Angabe“ geschrieben, kein
  geschätzter Wert (Contract `no-silent-fallbacks`).
- **Schreibstellen**: Rückruf-Route (Extraktion), `phase-template.ts`,
  `phase-translations.ts`, `phase-ingest.ts`, Bildanalyse im Composite-Lauf.
  Idempotent je `jobId` + `phase` + Versuch: ein wiederholter Rückruf zählt
  nicht doppelt, ein echter Neustart zählt neu.
- **Korrelation**: `X-Library-Id`, `X-Job-Id`, `X-Source-Item-Id` an allen
  Aufrufen der Erschließung senden (`src/lib/secretary/korrelation.ts`
  erweitern). Das ist die Voraussetzung für V4 und für spätere Abgleiche.
- Contracts vor dem Bauen: `contracts-pipeline` (External Jobs, kein Fehler
  als Artefakt), ADR 0001 (`event-job` und `external-jobs` bleiben getrennt).

### V3 · KnowledgeScout: zeigen

- `GET /api/chat/[libraryId]/verbrauch` bekommt einen zweiten Teil
  `erschliessung` oder eine Schwester-Route; die Zugriffsregel bleibt (anonym
  lesbar bei öffentlicher Library).
- `src/lib/verbrauch/rechnen.ts`: Auswertung der Erschließung als reine
  Funktion mit Tests, gleiche Regeln für Kurs, Untergrenze und Energie.
- Seite: Umschalter „Fragen | Erschließung | Gesamt“, Kacheln und Aufteilung
  nach Schritt; „Meine Sitzung“ gilt nur für Fragen.
- Zeitraum: zusätzlich zu den Monaten eine Sicht „seit Beginn“.
- Texte in allen fünf Sprachen (`packages/i18n`).

### V4 · Vergangenheit (Owner-Entscheid)

Vor V2 ist in KS nichts gespeichert. Drei Wege:

1. **Nachtrag aus `request_metrics`** des Secretary: reicht 30 Tage zurück und
   nur so weit, wie die Aufrufe eine Library-Kennung tragen. Für Läufe ohne
   Kennung bleibt die Zuordnung über Zeitfenster und Job-Kennung zu prüfen.
   Dazu braucht der Secretary eine Lese-Route für Summen je Library.
2. **Als Lücke ausweisen**: Die Seite nennt den Beginn der Aufzeichnung.
3. **Neu erschließen**: liefert Zahlen, kostet aber noch einmal.

Empfehlung: 1 einmalig für die laufenden Libraries versuchen, sonst 2.

## 5. Offene Fragen an den Owner

- **O1**: Soll die Erschließung wie die Fragen anonym lesbar sein, sobald die
  Library öffentlich ist, oder nur für Mitglieder?
- **O2**: Aufbewahrung der Metriken im Secretary über 30 Tage hinaus
  verlängern, oder reicht die Ablage in KS ab V2?
- **O3**: Energie für Schritte ohne Tokens (OCR, Transkription nach Minuten):
  weglassen oder eine eigene obere Grenze je Einheit festlegen?
- **O4**: Zählen Testläufe und abgebrochene Jobs zur Summe der Library?

## 6. Reihenfolge und Abnahme

V0 → V1 (Secretary ausrollen) → V2 → V3; V4 nach Entscheid, am besten gleich
nach V0, weil die 30 Tage laufen.

Abnahme: An einer Test-Library ein PDF, eine Audiodatei und eine Webseite
erschließen; die Summe auf der Verbrauchsseite stimmt mit der Summe der
zugehörigen Einträge in `request_metrics` des Secretary überein.

## 7. Nachtrag 29.11.2026: drei Kostenarten, Schätzungen, zwei Sichten

Owner-Entscheide vom 29.11.2026. Wo sie den Abschnitten 3 bis 5 widersprechen,
gilt dieser Nachtrag. Entwurf der Ansichten in Figma, Seite „Speicher und
Kosten (29.11.) · Entwurf“:
https://www.figma.com/design/FInDApMvDabGeVXbA7DXte?node-id=12-217

### 7.1 Entschieden

- **O1 ist entschieden: öffentlich.** Der Owner legt den Verbrauch offen. Die
  Erschließung ist wie die Fragen anonym lesbar, sobald die Library
  öffentlich ist.
- **Drei Kostenarten statt zwei.** Die Seite unterscheidet *Erstellen*
  (einmalig je Dokument, dieser Plan), *Befragen* (je Frage, besteht) und
  *Datenhaltung* (jeden Monat: Server und Datenbank, V5).
- **Schätzungen sind erlaubt, wenn sie als solche gekennzeichnet sind.** Das
  ändert Abschnitt 3 („Ehrliche Lücken“) und V4: Der Altbestand wird
  hochgerechnet und abgelegt, statt nur als Lücke zu erscheinen. Jeder
  Eintrag trägt seine `herkunft`:
  - `gemessen` — vom Secretary für genau diesen Lauf gemeldet,
  - `hochgerechnet` — aus gemessenen Läufen gleicher Art abgeleitet,
  - `verteilt` — Anteil an einem festen Betrag (Datenhaltung).
  Eine Summe, die hochgerechnete Einträge enthält, wird mit „≈“ gezeigt und
  nennt den gemessenen Anteil. Ein hochgerechneter Wert wird nie zu einem
  gemessenen; kommt später eine Messung, ersetzt sie den Eintrag sichtbar.
  Für LAUFENDE Jobs bleibt V2 unverändert: fehlt der Block `usage`, steht
  „ohne Angabe“ da, es wird nicht still geschätzt (`no-silent-fallbacks`).
  Hochgerechnet wird nur im ausdrücklichen Nachtrag-Lauf.

### 7.2 V2, ergänzt

Die Sammlung `erschliessung_verbrauch` bekommt zusätzlich `herkunft`,
`menge` und `einheit` (Stunden Aufnahme, Seiten, Tokens, Bilder) und bei
`hochgerechnet` einen Verweis auf den Nachtrag-Lauf (Datum, Stichprobe,
Preis je Einheit). Ohne Menge lässt sich nichts hochrechnen und kein Preis
je Einheit zeigen.

### 7.3 V4, neu gefasst: nachtragen und hochrechnen

1. Messwerte des Secretary holen (`request_metrics`, 30 Tage). Dazu braucht
   der Secretary eine Lese-Route und KS ein Brücken-Werkzeug; beides gibt es
   noch nicht.
2. Je Schritt einen Preis je Einheit bilden.
3. Den Altbestand über die Twins auszählen (Dauer, Seiten, Zeichen, Bilder)
   und mit dem Preis malnehmen.
4. Als `hochgerechnet` ablegen.

**Die 30 Tage laufen.** O2 wird deshalb vorgezogen: Die Aufbewahrung im
Secretary (`METRICS_TTL_SECONDS`) zuerst verlängern, dann V0 messen. Sonst
fehlt die Stichprobe, aus der hochgerechnet wird.

### 7.4 V5 · Datenhaltung

- Je Sammlung liefert MongoDB Einträge, Rohgröße, belegten Platz und
  Indexgröße (`$collStats`), ohne Dokumente zu lesen. Die Zuordnung zur
  Library folgt aus dem Namen (`<praefix>__<libraryId>`) und der
  Vektor-Sammlung aus der Config. Entwurf dazu: `src/lib/speicher/**` mit der
  Admin-Seite „Speicher“ (Branch `ccr-dd687b48-ldfr2d`, nur aktueller Stand,
  kein Verlauf).
- Einmal im Monat ein Schnappschuss je Library; die Monatskosten werden im
  Verhältnis des belegten Platzes verteilt (`herkunft: verteilt`).
- Nicht messbar: der Vektor-Suchindex (liegt ausserhalb der Sammlungen) und
  Dateien im Speicher des Owners, die nie erschlossen wurden.

### 7.5 V6 · Zwei Sichten

- **Technisch, nur Plattform-Admin** (`KS_ADMIN_EMAIL`): alle Libraries mit
  Erstellen, Befragen, Datenhaltung und gemessenem Anteil; je Library die
  Schritte mit Menge, Kosten, Preis je Einheit und Herkunft, dazu die
  Zusammensetzung des Speichers.
- **Öffentlich, auf der Verbrauchsseite**: drei Beträge (Aufbauen, Fragen,
  Aufbewahren), ein Jahresvergleich und ein Satz, was im Archiv steckt.
  Gerundet, ohne Technikbegriffe; „≈“ wird erklärt. Ersetzt den Umschalter
  „Fragen | Erschließung | Gesamt“ aus V3.

### 7.6 Neu offen

- **O5**: entschieden am 29.11., siehe 7.7 (Kostenbelege).
- **O6**: Zeigt die öffentliche Sicht nur die drei Summen oder auch die
  Schritte der Erschließung?
- **O7**: Gemeinsame Sammlungen (Aufträge, Fragen-Log) anteilig auf die
  Libraries umlegen oder als eigenen Posten zeigen?
- **O8**: Betreuung (Arbeitszeit) als vierte Kostenart zeigen oder in die
  Datenhaltung einrechnen? Und nach welchem Schlüssel verteilen: gleich je
  Library oder nach belegtem Platz?
- **O9**: entschieden am 29.11.: vorerst nein. Betreuungskosten (Art
  „Arbeit“) stehen nur in der Sicht des Plattform-Admins; die öffentliche
  Sicht zeigt und verteilt sie nicht. Der Owner entscheidet später neu.
- **O2**: entschieden am 29.11.: ein Jahr. Im Secretary umgesetzt
  (`METRICS_TTL_SECONDS`, Branch `ccr-dd687b48-ldfr2d`); der bestehende
  TTL-Index wird beim Start per `collMod` umgestellt. Wirksam erst nach
  Merge und Deployment des Secretary.

### 7.7 Kostenbelege (O5, Owner 29.11.2026)

Der Plattform-Admin führt eine Tabelle der tatsächlichen Kosten des Betriebs.
Sie ist die einzige Quelle der Monatskosten, die V5 verteilt; eine freie
Eingabe auf der Kosten-Seite gibt es nicht mehr.

- **Ein Beleg**: Bezeichnung, Art (Datenbank, Server, Speicher, Sprachmodelle,
  Arbeit, Sonstiges), Zeitraum von–bis, Betrag mit Währung, Verteilung,
  optional die Rechnung als Datei. Bei „Arbeit“ wahlweise Stunden mal
  Stundensatz.
- **Zeitraum**: Ein Beleg über mehrere Monate (Quartal, Jahr) wird
  gleichmäßig auf seine Monate verteilt.
- **Verteilung je Beleg**: nach belegtem Platz, gleich je Library, oder „nur
  Abgleich“.
- **Sprachmodelle nur als Abgleich.** Ihre Kosten sind schon je Frage und je
  Dokument gezählt; ein umgelegter Beleg zählte sie doppelt. Die Rechnung des
  Anbieters dient als Gegenprobe: Die Differenz zur Summe der Messwerte
  zeigt, was die Messung nicht erfasst.
- **Monat ohne Beleg**: Die Datenhaltung dieses Monats heißt „kein Beleg“,
  nicht 0 € und nicht der Wert des Vormonats (`no-silent-fallbacks`).
- Sichtbar nur für den Plattform-Admin (`KS_ADMIN_EMAIL`). Rechnungsdateien
  sind nie öffentlich; die öffentliche Sicht zeigt nur die verteilten
  Beträge.
- Gehört zu V5 und wird vor der Verteilung gebaut.
