> Harte technische Invarianten fuer das Modul `secretary` (HTTP-Wrapper zum externen Secretary-Service)
>
> **Gilt für:** `src/lib/secretary/**/*.ts`, `tests/unit/secretary/**/*.ts`

# Contracts: `secretary`

Diese Regel definiert **harte technische Invarianten** auf Code-Ebene
fuer das Modul `src/lib/secretary/`. Sie ist der Vertrag, gegen den
`tests/unit/secretary/**` und kuenftige Helper implementiert werden.

Das Modul `secretary` ist die **TypeScript-Wrapper-Schicht** zu einem
externen Python-Service (siehe `docs/_secretary-service-docu/`). Die
**Vertraege des externen Service sind nicht Teil dieser Rule** — sie
sind Spiegelung dessen, was der Service liefert. Diese Rule beschreibt
NUR den TS-Wrapper.

## Quellen der Wahrheit (zuerst lesen)

- HTTP-Client (high-level, typisierte Responses):
  `src/lib/secretary/client.ts`
- Adapter (low-level, `Response`-Roh-Objekte):
  `src/lib/secretary/adapter.ts`
- Image-Analyzer-Wrapper:
  `src/lib/secretary/image-analyzer.ts`
- Pure Funktionen:
  - `src/lib/secretary/extract-audio-text.ts`
  - `src/lib/secretary/response-parser.ts`
- Konstanten: `src/lib/secretary/constants.ts`
- Typen-DTOs: `src/lib/secretary/types.ts`
- Externer Service-Vertrag: `docs/_secretary-service-docu/`
  (Spiegel — wird NICHT von dieser Welle veraendert)

## §1 Determinismus

Pure Helper sind **strikt seiteneffekt-frei** und idempotent fuer
gleiche Eingabe:

- `extractSecretaryAudioText(response)` aus `extract-audio-text.ts`
  ist deterministisch: gleiches Response-Objekt → gleicher Text.
- `parseSecretaryMarkdownStrict(markdown)` aus `response-parser.ts`
  ist deterministisch.
- Funktionen in `client.ts` und `adapter.ts` sind **NICHT** pure (HTTP-
  I/O). Sie duerfen aber keine versteckten Globals mutieren — der
  Token-Refresh-Block in `client.ts` (Zeilen ~700-730) ist die einzige
  dokumentierte Ausnahme (mutiert `localStorage`, siehe §6).
- Kuenftige Helper-Extracts (Schritt 4 in Welle 2.1: `client-helpers.ts`)
  muessen pure sein — keine versteckten Side-Effects.

## §2 Fehler-Semantik

**Kein silent fallback.** Jeder gefangene Fehler muss entweder geworfen
werden oder bewusst stehen bleiben mit:

1. Kommentar mit Begruendung
2. Logging via `src/lib/logging/` ODER `console.warn` mit Kontext

Konkrete Verpflichtungen:

- `SecretaryServiceError` ist die kanonische Fehler-Klasse fuer alle
  HTTP-Fehler aus `client.ts`. Andere Wrapper-Funktionen koennen
  `Error` werfen, sollten aber bevorzugt `SecretaryServiceError`
  benutzen, damit Aufrufer eine einheitliche Fehler-Hierarchie haben.
- **Kein `catch {}`** ohne Begruendungs-Kommentar. Verstoss wird in
  Welle 2.1 Schritt 4 fuer `client.ts:731` (Token-Persist) explizit
  gefixt.
- Zeitueberschreitungen via `fetchWithTimeout` (siehe `utils/fetch-with-timeout.ts`)
  sind verpflichtend bei langen Operationen (Audio/Video/PDF-Process).
- HTTP-Fehler (Status >= 400) muessen geparst und als
  `SecretaryServiceError` mit aussagekraeftiger Message rethrown werden.

## §3 Erlaubte / verbotene Abhaengigkeiten

Das Modul `src/lib/secretary/` DARF abhaengen von:

- `src/lib/utils/fetch-with-timeout` — fuer alle HTTP-Calls
- `src/lib/env` — fuer `getSecretaryConfig()`, `buildSecretaryServiceApiUrl()`,
  `getSecretaryImageAnalyzerRelativePath()`
- `src/lib/templates/template-service` — nur fuer
  `serializeTemplateWithoutCreation` (in `image-analyzer.ts`)
- `src/lib/logging/` — fuer Logger-Aufrufe

Das Modul DARF **NICHT** abhaengen von:

- `src/components/**` (UI)
- `src/app/**` (Next.js-Routen)
- `src/lib/storage/**` (Storage-Backends — gehoert in Service-Layer
  darueber)
- `src/lib/shadow-twin/**` (Persistenz — gehoert in Service-Layer
  darueber)
- `src/lib/external-jobs/**` (Pipeline — Aufrufer-Richtung)

UI-Komponenten, die heute direkt aus `src/lib/secretary/` importieren
(z.B. `src/components/event-monitor/batch-list.tsx`,
`src/components/creation-wizard/steps/collect-source-step.tsx`,
`src/components/library/file-preview.tsx`) sind **Drift** und gehoeren
in einen Service-Layer-Refactor (Welle 3 UX). Welle 2.1 dokumentiert
das, behebt es nicht.

## §4 Skip- / Default-Semantik

- **Fehlende `extractionMethod`**: Wenn kein Wert uebergeben wird,
  faellt `transformPdf` auf `'docling'` zurueck (siehe Implementation).
  Wert ist Teil des HTTP-FormData-Vertrags — Default ist explizit, kein
  silent fallback.
- **Fehlende `targetLanguage`**: Aufrufer sind **verpflichtet** einen
  Wert zu setzen. Wrapper validiert nicht; falscher Wert fuehrt zu
  Secretary-Service-Fehler 400.
- **Fehlende API-Konfiguration** (`getSecretaryConfig`): wirft
  Konfigurations-Fehler vor jedem HTTP-Call. Kein Fallback auf leere
  URL.
- **Token-Refresh-Pfad** (`client.ts` Z. 700-730): Token-Persist via
  PATCH `/api/libraries/{id}/tokens` ist **best-effort**. Fehler beim
  Persist sind nicht kritisch, weil `localStorage` schon gefuellt ist.
  Pflicht: Logging des Fehlers, kein `catch {}`. Begruendung muss als
  Kommentar im Code stehen.

## §5 Streaming-Vertrag

Funktionen, die Server-Sent-Events oder Chunked Responses lesen
(z.B. `transformPdf`, `transformAudio`, `transformVideo`):

- Verwenden `Response.body?.getReader()` direkt, nicht `Response.json()`.
- Senden Reader-Daten an `onProgress`-Callback weiter, falls definiert.
- Brechen bei Fehler im Stream sauber ab und werfen
  `SecretaryServiceError` mit dem letzten gelesenen Teil-Status.
- Test-Mocks fuer Streaming-Pfade muessen ein lesbares
  `ReadableStream`-Object liefern.

## §6 Externer-Service-Vertrag

- Aenderungen am externen Service (`docs/_secretary-service-docu/`)
  sind **nicht Scope** dieses Wrappers. Wenn der externe Service eine
  neue API liefert, erfolgt das via Folge-Initiative (eigener Plan,
  eigener PR).
- Der Wrapper darf **keine API-Vertraege erfinden**, die der externe
  Service nicht kennt. Wenn ein neuer Endpunkt benoetigt wird, ist die
  Reihenfolge: erst externer Service erweitern, dann Wrapper.
- Browser-API-Zugriffe (`localStorage` in `client.ts:720-721`) sind
  Drift und gehoeren langfristig in eine UI-Schicht. Welle 2.1
  dokumentiert das als Watchpoint, behebt es nicht (kein Inline-
  Refactor ohne Aufrufer-Migration).

## §6a Kennungen an jedem Aufruf (Welle K1, 29.11.2026)

Jeder Aufruf an den Secretary, der zu einer Library gehoert, traegt deren
Kennungen als Kopfzeilen, damit der Secretary den Verbrauch an seiner Metrik
(`request_metrics.correlation`) zuordnen kann.

- **Eine Funktion**: `korrelationsHeader()` aus `src/lib/secretary/korrelation.ts`
  (`X-Library-Id`, `X-Job-Id`, `X-Source-Item-Id`, `X-Query-Id`, `X-Chat-Id`,
  Worker-Kennungen). Fuer External-Jobs `jobKorrelationsHeader(job)` aus
  `src/lib/external-jobs/job-korrelation.ts`. Kein Aufrufer baut diese Kopfzeilen
  von Hand.
- **Nur Kennungen, nie Inhalt.** Ein Wert, der keine Kennung ist, wird nicht
  gesendet und mit dem Header-Namen gemeldet. Eine fehlende Kennung bleibt weg —
  kein Platzhalter.
- **Reihenfolge**: Korrelation zuerst, Pflicht-Kopfzeilen (`Authorization`,
  `X-Secretary-Api-Key`, `Accept`) danach. Der Aufrufer kann Auth nicht
  ueberschreiben.
- **Neuer Aufrufweg ⇒ Kennungen mitgeben.** Wer einen neuen Aufruf der
  Erschliessung baut, reicht `correlationHeaders` bzw. `korrelation` durch.
- **Lesen**: `leseSecretaryMesswerte()` (`src/lib/secretary/metrics.ts`) ruft
  `GET /api/metrics`. `cost: null` heisst „kein Preis bekannt" und bleibt `null`;
  passt die Antwort nicht zum erwarteten Aufbau, wirft die Funktion.

Noch ohne Library-Kennung (die Route kennt die Library nicht; Stand K1):
`/api/secretary/process-audio`, `/api/secretary/process-video`,
`/api/secretary/text2image/generate`, `/api/stream-ingest/complete`, der
Korrekturvorschlag (`src/lib/transkript-korrektur/vorschlag.ts`) sowie die
Event-/Session-/Track-Routen (ADR 0001, eigene Domaene).

## §7 Test-Vertrag

- Alle Tests unter `tests/unit/secretary/**` MUESSEN `fetchWithTimeout`
  via `vi.mock('@/lib/utils/fetch-with-timeout')` mocken.
- `getSecretaryConfig` MUSS via `vi.mock('@/lib/env')` gemockt werden
  — keine Live-Konfigurations-Aufrufe.
- **Kein Live-HTTP-Call** an den echten Secretary-Service, niemals.
- Tests fuer pure Funktionen (`extract-audio-text`, `response-parser`)
  brauchen keine Mocks.
- API-Route-Tests (`process-video-job-defaults.test.ts` und Folgende)
  gehoeren nach `tests/unit/api/secretary/` — NICHT
  `tests/unit/secretary/`. Diese Trennung wird in Welle 2.1 Schritt 4
  hergestellt.
