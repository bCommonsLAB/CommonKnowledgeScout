---
name: verbrauch-der-erschliessung
overview: "Was eine Library kostet, in drei Arten: Erstellen (einmalig je Dokument), Befragen (je Frage) und Datenhaltung (jeden Monat). Heute speichert KnowledgeScout nur die Kosten der Fragen. Der Plan macht den Verbrauch der Erschließung messbar, speichert ihn, rechnet den Altbestand gekennzeichnet hoch, verteilt die tatsächlichen Betriebskosten aus Belegen und zeigt alles in zwei Sichten: technisch für den Plattform-Admin, in Größenordnungen für die Öffentlichkeit. Braucht beide Repos (KnowledgeScout und Secretary)."
vorhaben: []
status: geplant
todos:
  - id: k0-aufbewahrung
    content: "K0 Aufbewahrung: Metriken des Secretary ein Jahr statt 30 Tage. Code liegt auf dem Secretary-Branch ccr-dd687b48-ldfr2d; wirksam erst nach Merge und Deployment."
    status: in_progress
  - id: k1-messbar
    content: "K1 Messbar machen: KS sendet Library-, Job- und Quell-Kennung an ALLEN Aufrufen der Erschließung; Secretary legt sie auch bei Jobs mit Rückruf an der Metrik ab und bekommt eine Lese-Route für Metriken; Brücken-Werkzeug zum Lesen."
    status: pending
  - id: k2-messen
    content: "K2 Messen (kein Code): je Aufrufweg einen echten Lauf fahren, über das Werkzeug aus K1 auslesen, Tabelle in Abschnitt 3 berichtigen."
    status: pending
  - id: k3-secretary-usage
    content: "K3 Secretary: einheitlicher Block usage im Abschluss-Rückruf aller Job-Handler und in den synchronen Antworten; Preis null statt 0, wenn keiner bekannt ist."
    status: pending
  - id: k4-ks-speichern
    content: "K4 KnowledgeScout speichern: Verbrauch je Job und Schritt in der Sammlung erschliessung_verbrauch, mit Menge, Einheit und Herkunft."
    status: pending
  - id: k5-nachtragen
    content: "K5 Altbestand: Metriken des Secretary nachtragen (gemessen) und den Rest aus Preisen je Einheit hochrechnen (hochgerechnet)."
    status: pending
  - id: k6-belege-datenhaltung
    content: "K6 Kostenbelege und Datenhaltung: Belege-Tabelle für den Plattform-Admin; monatlicher Schnappschuss der Sammlungsgrößen; Monatskosten nach belegtem Platz verteilen."
    status: pending
  - id: k7-sichten
    content: "K7 Sichten: Admin-Sicht (alle Libraries, eine Library technisch, Belege) und öffentliche Sicht auf der Verbrauchsseite; fünf Sprachen für die öffentliche."
    status: pending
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

Stand aus dem Lesen beider Repos; **K2 prüft jede Zeile an einem echten Lauf.**

| Schritt | KS ruft | Antwort | Secretary kennt Preis | Kommt heute bei KS an |
|---|---|---|---|---|
| PDF-Extraktion (nativ, OCR) | `/api/pdf/process*` | Rückruf | Seitenpreis bei Mistral OCR | nur Seitenzahl |
| Office | `/api/office/process` | Rückruf | wie PDF | `process` im Rückruf, ungelesen |
| Audio, Video | `/api/audio/*`, `/api/video/process` | Rückruf | ja, sofern der Anbieter ihn meldet | nein |
| Transformation mit Vorlage | `/api/transformer/*` | synchron | ja | ja, ungelesen |
| Übersetzung | `/api/transformer/*` | synchron | ja | ja, ungelesen |
| Bildanalyse | `/api/image-analyzer/process` | synchron | ja | ja, ungelesen |
| Einbettung (Ingest) | in K2 klären | in K2 klären | Listenpreis | in K2 klären |
| Web-Quellen, Playlists | in K2 klären | in K2 klären | – | in K2 klären |

## 4. Wellen

### K0 · Aufbewahrung (Secretary) — Code fertig, nicht ausgerollt

`METRICS_TTL_SECONDS` steht auf einem Jahr; ein bestehender TTL-Index wird
beim Start per `collMod` umgestellt (`_ensure_ttl_index`), weil `create_index`
ihn sonst ablehnt und die alte Dauer still bliebe. Branch
`ccr-dd687b48-ldfr2d` im Secretary-Repo. **Bis zum Deployment gelten 30 Tage.**

### K1 · Messbar machen (beide Repos) — erste Umsetzung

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

### K2 · Messen (kein Code)

Je Zeile aus Abschnitt 3 einen Lauf fahren, über das Werkzeug aus K1
auslesen, die Tabelle berichtigen. Dazu je Schritt die Einheit festlegen, in
der hochgerechnet wird (Stunde Aufnahme, Seite, Dokument, Token, Bild).

### K3 · Secretary: einheitlicher Block `usage`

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

### K4 · KnowledgeScout: speichern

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

### K5 · Altbestand nachtragen und hochrechnen

1. Metriken des Secretary je Library holen (K1) und als `gemessen` ablegen,
   soweit sie eine Library- oder Job-Kennung tragen.
2. Aus den gemessenen Läufen je Schritt einen Preis je Einheit bilden.
3. Den Rest des Bestands über die Twins auszählen (Dauer, Seiten, Zeichen,
   Bilder) und mit dem Preis malnehmen.
4. Als `hochgerechnet` ablegen, mit Datum, Stichprobe und Preis je Einheit.

Ein wiederholter Nachtrag ersetzt die hochgerechneten Einträge seines
Vorgängers, nie gemessene.

### K6 · Kostenbelege und Datenhaltung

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

### K7 · Sichten

- **Admin** (`KS_ADMIN_EMAIL`), Figma A, B, E: alle Libraries mit Erstellen,
  Befragen, Datenhaltung und gemessenem Anteil; eine Library mit Schritten
  (Menge, Kosten, Preis je Einheit, Herkunft) und Zusammensetzung des
  Speichers; Belege mit Betreuung.
- **Öffentlich**, Figma C, auf `/explore/<slug>/verbrauch`: drei Beträge
  (Aufbauen, Fragen, Aufbewahren), Jahresvergleich, ein Satz zum Inhalt.
  Gerundet, ohne Technikbegriffe, „≈“ erklärt. Fünf Sprachen. Nur Zahlen:
  kein Dateiname, kein Titel, keine Person.

## 5. Offen

- **O3**: Energie für Schritte ohne Tokens (OCR nach Seiten, Transkription
  nach Minuten): weglassen oder eigene obere Grenze je Einheit?
- **O4**: Zählen Testläufe und abgebrochene Jobs zur Summe der Library?
- **O6**: Zeigt die öffentliche Sicht nur die drei Summen oder auch die
  Schritte der Erschließung?
- **O7**: Gemeinsame Sammlungen (Aufträge, Fragen-Log) anteilig umlegen oder
  als eigenen Posten zeigen?
- **O8**: Betreuung später als vierte Kostenart, und nach welchem Schlüssel?

## 6. Reihenfolge und Abnahme

K0 ausrollen → K1 → K2 → K3 → K4 → K5 → K6 → K7. K6 hängt nicht an K1–K5
und kann parallel laufen.

Abnahme gesamt: An einer Test-Library ein PDF, eine Audiodatei und eine
Webseite erschließen; die Summe „Erstellen“ stimmt mit der Summe der
zugehörigen Einträge in `request_metrics` des Secretary überein.
