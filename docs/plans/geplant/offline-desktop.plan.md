---
name: offline-desktop
overview: "Desktop-App offline: Start ohne Anmeldung und ohne Einrichtungsfenster, alle Daten in einer PostgreSQL-Datenbank auf dem Gerät. Die Verbindung zu Clerk und einem Server wird optional und steht unter Einstellungen. Baut auf der Analyse MongoDB → PostgreSQL vom 30.09.2026 auf."
status: geplant
todos:
  - id: o0-probe
    content: "O0 — Probe ohne Produktcode: PGlite in der Desktop-App mit pgvector (halfvec 2048 und vector 1024), pg_trgm, unaccent, citext, btree_gin; eine echte Library laden; Größe, Arbeitsspeicher, Suchzeit und Index-Aufbau messen; ein Drizzle-Schema auf beiden Treibern. Ergebnis: PGlite oder native PostgreSQL-Dateien im Installer."
    status: completed
  - id: o1-anmeldung
    content: "O1 — Anmeldung als eigene Schicht: src/lib/auth mit denselben Namen wie Clerk (auth, currentUser, getAuth, useUser, useAuth, Provider, Middleware); Modus KS_AUTH_MODE=clerk|lokal ausdrücklich, unbekannt = Fehler; Importe per Codemod umstellen, nach Bereichen in Commits; Modus lokal liefert einen festen lokalen Besitzer."
    status: completed
  - id: e9-hauptversion-pruefen
    content: "Hauptversion vor P7 und O3 neu prüfen (19.x?): Gibt es eine Fehlerbehebungs-Version von PostgreSQL 19 und eine PGlite-Linie dazu (0.6.x), mit denselben Erweiterungen? Bis zur Datenübernahme (P7) und zum ersten lokalen Datenordner (O3) ist ein Wechsel ohne Datenübernahme möglich; danach nicht mehr."
    status: pending
  - id: o2-medienablage
    content: "O2 — Medienablage als eigene Schicht: Bilder und Medien, die heute nach Azure Blob gehen (14 Dateien), über eine Schnittstelle; zweite Umsetzung legt sie im Datenordner der App ab und liefert sie über eine Route aus."
    status: completed
  - id: p0-p6-postgres
    content: "P0–P6 — Umzug der Datenhaltung auf PostgreSQL nach docs/analysis/mongodb-zu-postgresql-analyse-und-empfehlung.md, mit einer Zusatzregel: jedes Schema und jede Abfrage läuft auf PostgreSQL 18 (Server) UND auf PGlite (Desktop); Tests laufen gegen PGlite im Testprozess."
    status: pending
  - id: o3-desktop-lokal
    content: "O3 — Desktop startet lokal: Datenbank im Datenordner, Schema-Migration beim Start, Modus lokal, kein Einrichtungsfenster; erster Start führt zur Anlage der ersten Library (Speicher lokal); Funktionen ohne Sinn im lokalen Modus ausgeblendet; Verarbeitung meldet fehlende Verbindung laut."
    status: pending
  - id: o4-verbindung-optional
    content: "O4 — Verbindung zu einem Server unter Einstellungen (optional): das heutige Einrichtungsfenster wird zum Dialog „Mit Server verbinden…“; Wechsel des Modus mit Neustart; Rückweg in den lokalen Modus jederzeit."
    status: pending
  - id: p7-uebernahme
    content: "P7 — Datenübernahme des Servers, Cutover, Mongo-Skripte archivieren, Docs und Contracts umschreiben (aus der Analyse)."
    status: pending
---

# Offline-Desktop: ohne Anmeldung, mit Datenbank auf dem Gerät

Stand 05.12.2026. **E1 entschieden: Weg A** (Owner 04.12.2026, festgehalten in
[ADR 0013](../../adr/0013-datenhaltung-postgresql.md)). **E9 entschieden:
PostgreSQL 18** (Owner 05.12.2026). Erledigt: O0 (Probe,
[`pglite-probe.md`](../../analysis/pglite-probe.md), Empfehlung PGlite), O1
(Anmelde-Schicht `src/lib/auth`). P0 (Fundament `src/lib/db/`, Drizzle,
Migrationen, CI-Dienst) liegt als PR vor. Die übrigen Entscheide in
Abschnitt 8 stehen beim Owner.

**Erweiterung 05.12.2026 (angenommen):** Die Datei ist die Wahrheit. Jede
Instanz (Server mit MongoDB, Desktop mit PGlite) hat ihre eigene Datenbank als
abgeleiteten Index und baut sie aus dem Library-Ordner, ohne Sprachmodell;
Abgleich nur über das Dateisystem. Lebenszyklus als Anwendungsfälle und
Stufen in [`library-lebenszyklus.plan.md`](library-lebenszyklus.plan.md),
Entscheid in [ADR 0015](../../adr/0015-datei-ist-die-wahrheit.md). Wo dieser
Plan von „Umzug“ und P7 spricht, gilt die Erweiterung: Der Desktop braucht P1–P6 (Stufe 3), der Server bleibt auf MongoDB.
Welche Sammlungen P1–P6 für den Desktop umfassen (15 von 37, freigegeben 06.12.2026), steht in
[`library-lebenszyklus.plan.md` §11](library-lebenszyklus.plan.md#11-domänen-der-desktop-instanz-stufe-3).

## 1. Ziel

Die Desktop-App ist für die Arbeit auf dem eigenen Gerät gedacht (Szenarien P6
und P7 in [`einsatz-szenarien.md`](../../architecture/einsatz-szenarien.md),
Hülle `electron` × `local-first` in ADR 0008). Dafür soll sie:

1. **ohne Anmeldung** starten: Wer die App öffnet, ist ihr Besitzer;
2. **ohne Einrichtung** starten: kein Fenster, das nach Clerk- und
   Datenbank-Zugangsdaten fragt;
3. ihre Daten in einer **PostgreSQL-Datenbank auf dem Gerät** halten;
4. die Verbindung zu Clerk und einem Server **optional** anbieten, unter
   Einstellungen.

## 2. Ausgangslage

- Die Desktop-App betreibt den Next.js-Server im Electron-Prozess
  (`next-electron-rsc`, `electron/main.js`). Sie spricht direkt mit Clerk und
  mit der MongoDB des Servers. Seit #552 fragt sie beim ersten Start nach
  diesen Zugangsdaten (`electron/desktop-config.js`, Einrichtungsfenster).
- „Offline-Modus“ heißt im Code heute nur: Der Secretary antwortet direkt,
  statt die App per Rückruf zu erreichen (`src/lib/external-jobs/offline-callback.ts`).
  Das bleibt nützlich und wird weiterverwendet.
- Abhängigkeiten (gezählt am 04.12.2026):

| Was | Umfang |
|---|---|
| Clerk | 229 Dateien; Importe `currentUser` 186, `auth` 156, `getAuth` 39, `useUser` 17, dazu Middleware, `clerkClient`, Provider, Anmelde-Knopf |
| MongoDB | 79 Dateien; Inventur, Probleme und Lösungen in der [Analyse vom 30.09.](../../analysis/mongodb-zu-postgresql-analyse-und-empfehlung.md) |
| Azure Blob (Bilder, Medien, Wartekorb) | 14 Dateien; für den Wartekorb gibt es schon eine Schnittstelle (`InboxBlobStore`) |
| Secretary, Sprachmodelle, Embeddings | über den Secretary, also über das Netz |

## 3. Was „offline“ hier heißt

| Schicht | Offline-Desktop | Bemerkung |
|---|---|---|
| Anmeldung | keine; ein fester lokaler Besitzer | Entscheid E3 |
| Daten (Libraries, Twins, Index, Jobs, Fragen) | PostgreSQL auf dem Gerät | Kern dieses Plans |
| Dateien des Archivs | Speicher `local` (Ordner auf dem Gerät); OneDrive bleibt wählbar | Storage-Abstraktion unverändert |
| Bilder und Medien der Galerie | Datenordner der App statt Azure Blob | O2 |
| Verarbeitung (Transkription, Transformation, Embeddings) | braucht weiter den Secretary und damit das Netz | Entscheid E2 |

Ohne Netz bleiben Lesen, Suchen, Galerie und Fragen an schon erschlossene
Inhalte möglich, soweit sie keinen Sprachmodell-Aufruf brauchen. Die Frage an
die Library („Story“) braucht ein Sprachmodell; ohne Netz meldet die App das,
statt still nichts zu tun.

## 4. Kernentscheid: ein Datenmodell oder zwei

Die Offline-Version braucht in PostgreSQL alle Kerndaten: Libraries, Vorlagen,
Jobs, Shadow Twins, Index mit Vektoren, Fragen. Das ist fast die ganze
Datenhaltung.

| Weg | Was | Urteil |
|---|---|---|
| **A** | Server und Desktop ziehen gemeinsam auf PostgreSQL um (Wellen P0–P7 der Analyse). Ein Schema, zwei Treiber: PostgreSQL 18 auf dem Server, PGlite auf dem Gerät. | **Empfohlen.** Ein Codepfad; die Analyse empfiehlt PostgreSQL ohnehin für den Server. |
| B | Server bleibt auf MongoDB, der Desktop bekommt eigene Postgres-Repos | Jedes Repo doppelt, auf Dauer. Jede Änderung an der Datenhaltung zweimal; die beiden Stände laufen auseinander. |
| C | Desktop mit lokaler MongoDB | Widerspricht dem Ziel „Postgres“; die Vektorsuche braucht neben `mongod` einen zweiten Dienst (`mongot`). Verworfen. |

Mit Weg A ist die Offline-Version der Umzug der Datenhaltung plus vier eigene
Bausteine (O1–O4). Sie ist erst nach P6 voll nutzbar, weil vorher Kerndaten
noch in MongoDB liegen.

## 5. Datenbank auf dem Gerät: PGlite

**PGlite** ist PostgreSQL als WebAssembly, das im Node-Prozess läuft und seine
Daten in einen Ordner schreibt. Für die Desktop-App heißt das: nichts
installieren, kein zweiter Dienst, die Datenbank liegt im Datenordner der App
(`%APPDATA%\@bcommonslab\common-knowledge-scout\daten\`).

Stand der Recherche, in O0 zu bestätigen:

- pgvector gibt es als Erweiterung, seit Version 0.5 als eigenes Paket
  `@electric-sql/pglite-pgvector`; PostGIS seit Version 0.4 (März 2026).
- Neuere Versionen laufen auf der PostgreSQL-18-Linie, wie der Server.
- PGlite kennt nur **eine** Verbindung, seit 0.4 mit Multiplexing. Für einen
  Nutzer reicht das. Lange Transaktionen halten aber den Jobs-Worker auf, der
  im selben Prozess läuft. Regel: kurze Transaktionen.
- Der Aufbau eines HNSW-Index dauert in WebAssembly deutlich länger als nativ
  (Beispielmessung: 45 s statt 2 s für 10.000 Zeilen). Für Libraries in
  Desktop-Größe kann die Suche ohne Index schnell genug sein; das misst O0.
- WebAssembly hat eine Obergrenze beim Arbeitsspeicher. Große Libraries
  (Zehntausende Abschnitte mit 2048 Dimensionen) können daran stoßen. Darum
  misst O0 auch `vector(1024)` (Entscheid 1 der Analyse).

Alternative, falls O0 scheitert: native PostgreSQL-Dateien im Installer
(`embedded-postgres`) mit selbst gebautem pgvector. Echte Verbindungen, aber
ein großer Installer und Build je Betriebssystem.

## 6. Bausteine

### O1 — Anmeldung als eigene Schicht

- `src/lib/auth/` exportiert dieselben Namen wie Clerk (`auth`, `currentUser`,
  `getAuth`, `clerkClient`, Middleware) und für den Client `useUser`,
  `useAuth`, Provider, Anmelde-Knopf. Ein Codemod stellt die Importe um; an
  der Logik der 184 API-Routen ändert sich nichts.
- Modus `KS_AUTH_MODE`: `clerk` oder `lokal`, **ausdrücklich gesetzt**; ein
  fehlender oder unbekannter Wert ist ein Fehler, kein stiller Rückfall
  (`no-silent-fallbacks.md`).
- `lokal` liefert einen festen Besitzer mit der E-Mail
  `lokal@knowledgescout.invalid` (die Endung `.invalid` ist reserviert und
  gehört niemandem). Die Regel „E-Mail statt User-ID“ gilt weiter.
- Der Server bleibt auf `clerk`; O1 ändert dort kein Verhalten. Unabhängig vom
  Umzug der Datenhaltung, kann sofort beginnen.

### O2 — Medienablage als eigene Schicht

Die Schnittstelle des Wartekorbs (`InboxBlobStore`) wird zur allgemeinen
Medienablage. Azure bleibt die Umsetzung auf dem Server; die zweite Umsetzung
schreibt in den Datenordner und liefert über eine Route aus. Galerie-Bilder
tragen dann keine Azure-Adresse, sondern einen Pfad der Ablage
(`media-lifecycle.md` prüfen). Unabhängig vom Umzug.

Gebaut (Welle O2): `src/lib/media/` mit `MediaStore`, `AzureMediaStore`,
`LocalMediaStore`; Modus `KS_MEDIA_MODE` (`azure` | `lokal`, ausdrücklich),
Ordner `KS_MEDIA_DIR`; Auslieferung `GET /api/media/{library}/…` mit den
Leserechten der Library, Inbox nie öffentlich. Lokale Adressen sind relativ
(`/api/media/…`). Server, CI, Vitest und Desktop stehen auf `azure`; O3 setzt
`lokal` und den Ordner im Datenordner der App.

Keine gemeinsame Desktop-Variable (geprüft in O2): Anmeldung, Medien und
Datenbank sind getrennte Achsen, die O4 („mit Server verbinden“) einzeln
umstellt; eine Sammelvariable wäre eine zweite Quelle mit Vorrangregeln. Das
Gemeinsame ist der Start der App: `electron/main.js` setzt in O3 alle drei
Werte an einer Stelle.

### P0–P6 — Umzug der Datenhaltung

Wie in der Analyse, mit einer Zusatzregel: **Jedes Schema und jede Abfrage
läuft auf beiden Treibern.** `src/lib/db/` wählt den Treiber nach
`DATABASE_URL` (`postgres://…` → postgres.js, `pglite:<ordner>` → PGlite);
unbekannt = Fehler. Die Unit-Tests der Repos laufen gegen PGlite im
Testprozess, ohne Docker; CI prüft zusätzlich gegen PostgreSQL 18.

### O3 — Desktop startet lokal

- Die App setzt beim Start `KS_AUTH_MODE=lokal` und
  `DATABASE_URL=pglite:<datenordner>`, spielt die Schema-Migrationen ein und
  öffnet das Hauptfenster. Kein Einrichtungsfenster.
- Beim ersten Start führt sie zur Anlage der ersten Library mit Speicher
  `local` (bestehender Anlage-Assistent).
- Ausgeblendet im lokalen Modus: Mitglieder und Einladungen, Mails,
  öffentliches Publizieren und Website, MCP-Kontoschlüssel. Das entscheidet
  eine Fähigkeit aus der Anmelde-Schicht („mehrere Nutzer“), nicht eine
  Abfrage „läuft das in Electron?“.
- Der Jobs-Worker bekommt einen eigenen Pool je Installation.
- Verarbeitung: Secretary-Adresse und -Schlüssel unter Einstellungen; der
  Offline-Rückruf-Weg bleibt. Fehlt die Verbindung, meldet der Job das
  sichtbar.
- Sicherung: Ordner kopieren, solange die App geschlossen ist; ein
  Export-Knopf ist ein späterer Schritt.

Gebaut (Welle O3, 07.12.2026):

- **Start an einer Stelle:** `electron/start-umgebung.js` setzt in der
  paketierten App `KS_AUTH_MODE=lokal`, `KS_DB_MODE=postgres`,
  `DATABASE_URL=pglite:<userData>/daten/datenbank`, `KS_MEDIA_MODE=lokal`,
  `KS_MEDIA_DIR=<userData>/daten/medien`. Setzt die Systemumgebung einen davon
  anders, startet die App nicht. Development liest wie bisher die `.env` im
  Projektordner.
- **Migrationen vor dem ersten Fenster:** `electron/datenbank-start.js` spielt
  `drizzle/0000…` im Main-Prozess ein, schließt PGlite wieder, erst dann legt
  `next-electron-rsc` den Server an (der über `instrumentation.ts` sofort den
  Worker startet). Der Drizzle-Migrator läuft in einer Transaktion; ein zweiter
  Start spielt nichts doppelt ein. Fehler (Paket unvollständig, andere
  Hauptversion, Migration scheitert) zeigen einen Dialog mit Klartext und Pfad
  des Protokolls, dann beendet sich die App. Weil der Handler nun nach
  `app.ready` entstehen kann, registriert `electron/schema-vorab.js` das
  http-Schema vorab mit genau den Rechten, die `next-electron-rsc` 0.3 verlangt.
- **Installer:** `drizzle/**` gepackt, `node_modules/@electric-sql/**` entpackt
  (WebAssembly und Erweiterungen), neue Electron-Dateien in `files`; das
  Einrichtungsfenster startet nicht mehr und liegt nicht mehr im Installer
  (Dateien bleiben für O4 im Repo); Menü „Einrichtung ändern…“ entfällt,
  „Account wechseln“ nur im Modus `clerk`.
- **Erste Library:** `/` leitet ohne mehrere Nutzer auf `/library`; die
  lokale Besitzerin ist Creator; der Anlage-Assistent bietet als Quelle nur
  „Ordner auf diesem Gerät“ (`local`) und lädt keine Konto-Zugänge.
- **Ausgeblendet** über `multipleUsers` (`useAuthCapabilities`,
  `getAuthCapabilities`): Räume weSpace, usSpace und Konto in den
  Einstellungen, Wartekorb in der Navigation, Einladungs-Abfrage, geteilte
  Libraries in `GET /api/libraries`, Startseite aus `app_config`. Die
  Middleware weist die Pfade dazu ab (`src/lib/auth/mehrere-nutzer-pfade.ts`,
  404 mit Klartext): Mitglieder, Einladungen, Zugriffsanfragen, öffentlicher
  Auftritt und Website, Kontaktformular, MCP und Kontoschlüssel, Zugänge am
  Konto, Wartekorb (`/api/submissions`).
- **Pool je Installation:** `electron-<uuid>` in
  `<userData>/jobs-worker-pool-id.txt`, einmal erzeugt; lässt sie sich nicht
  speichern, startet die App nicht.
- **Secretary:** Adresse und Schlüssel standen schon unter Einstellungen →
  Erweitert → Verarbeitung. Neu: Fehlt eins davon, scheitert der Auftrag mit
  Klartext, was fehlt und wo man es einträgt (`verlangeSecretaryVerbindung`).
- **Index-Ort:** Unter `postgres` braucht `indexOrtFuer` keinen
  MongoDB-Sammlungsnamen mehr (`sammlung: null`); die MongoDB-Umsetzung liest
  ihn über `mongoSammlung` und wirft wie bisher.
- **Befund bei der Probe behoben:** Die Ansichtstypen-Abfrage der Galerie
  (`ansichtsTypenSql`) sortierte mit `ORDER BY 1 COLLATE "C"` nach der Zahl 1
  und brach ab; Galerie und Facetten liefen unter `postgres` nicht.
- **Befund im Installer behoben:** `react` und `react-dom` standen nur unter
  `devDependencies`; der eingebettete Next-Server fand sie in der gepackten
  App nicht (`Cannot find module 'react'`). Jetzt unter `dependencies`, mit
  Riegel im Test `laufzeit-pakete-im-installer`.

Offen nach O3 (nicht gebaut):

- **Bibliothek prüfen** (`/api/library/[id]/verify`, Status in der Galerie)
  liest unter `postgres` noch MongoDB und antwortet mit 500.
- **Erfassungs-Assistent** reicht immer in den Wartekorb ein
  (`wizard_submissions`, Nein-Domäne). Im Modus `lokal` ist `/api/submissions`
  jetzt laut gesperrt; ein direkter Weg für die Besitzerin fehlt (Nachtrag
  ADR 0004).
- **Sprachmodell-Liste** (`llm_models`) ist auf dem Gerät leer; wie sie dorthin
  kommt (mitgeliefert, aus der Datei, von Hand), ist offen.
- **Angenäherter Vektorindex:** nur exakte Suche, die Spalte `embedding` hat
  keine feste Größe. Erst mit einer großen Library auf dem Gerät messen; ist
  die Suche zu langsam, je Library einen Teilindex mit fester Größe nachrüsten
  (keine Datenübernahme nötig). Steht dem Chat über mehrere Libraries nicht im
  Weg, siehe ADR 0009, „Offener Gedanke".
- **E9** (Hauptversion) vor der ersten Auslieferung an Nutzer neu prüfen;
  danach braucht ein Wechsel eine Datenübernahme auf dem Gerät.
- **Monatlicher Speicher-Schnappschuss** (`speicher_schnappschuesse`) läuft
  im Worker auch auf dem Desktop und scheitert dort an MongoDB (nur ein
  Fehler im Protokoll, kein Absturz).
- Nach der Anlage ist die neue Library nicht ausgewählt; man wählt sie einmal
  auf der Startseite (wie auf dem Server, bewusst ohne Auto-Auswahl). Für
  die erste und einzige Library auf dem Desktop wäre Auswählen naheliegend.
- Hinweis zur Sicherung beim ersten Start, eigene Diagnose für den Desktop,
  Einleitungstext der Einstellungen nennt noch „drei Räume".

### O4 — Verbindung zu einem Server, optional

Das Einrichtungsfenster aus #552 wird zum Dialog „Mit Server verbinden…“ unter
Einstellungen (Menü „Einrichtung ändern…“ gibt es schon). Der Moduswechsel
startet die App neu, der Weg zurück in den lokalen Modus bleibt offen. Was
„verbunden“ heißt, ist Entscheid E4.

## 7. Reihenfolge und Umfang

| Welle | Hängt an | Umfang | Modell |
|---|---|---|---|
| O0 Probe | — | 1 Sitzung, kein Produktcode | Opus |
| O1 Anmeldung | — | Schicht ~300 Zeilen, Codemod ~230 Dateien in Bereichs-Commits | Sonnet |
| O2 Medienablage | — | mittel | Sonnet |
| P0–P6 | O0 (Treiberwahl) | 6–10 Wellen laut Analyse | je Welle |
| O3 Desktop lokal | P6, O1, O2 | 1–2 Wellen | Opus |
| O4 Verbindung optional | O3 | 1 Welle | Sonnet |
| P7 Übernahme Server | P6 | 1 Welle plus Umstellungsfenster | Opus |

O0, O1 und O2 können parallel laufen. Insgesamt rund 11 bis 16 Wellen. Ohne
den Umzug des Servers (Weg B) wäre es nicht billiger, nur verschoben in die
doppelte Pflege.

## 8. Offene Entscheide (Owner)

| # | Frage | Empfehlung |
|---|---|---|
| E1 | Weg A (Server zieht mit um) oder B (nur Desktop auf PostgreSQL)? | **entschieden: A** (Owner 04.12.2026, ADR 0013); **erweitert 05.12.2026**: Server bleibt auf MongoDB, Datenbank je Instanz aus dem Ordner abgeleitet (ADR 0015, akzeptiert 05.12.2026) |
| E2 | Reicht Verarbeitung über den Secretary mit Netz, oder sollen Sprachmodelle lokal laufen (z. B. Ollama, eigenes Vorhaben)? | Netz reicht zunächst; lokale Modelle später |
| E3 | Lokaler Besitzer fest (`lokal@knowledgescout.invalid`) oder Name/E-Mail beim ersten Start? | fest, änderbar unter Einstellungen |
| E4 | „Verbunden“ heißt: (a) wie heute direkt Clerk und Datenbank des Servers, mit Zugangsdaten auf dem Gerät, oder (b) das Fenster zeigt die Server-Instanz, die Anmeldung läuft normal über Clerk? | (b) als Standard; (a) nur für den Owner |
| E5 | Abgleich lokaler Daten mit einem Server? | nicht jetzt; Vorrat |
| E6 | Embedding-Dimension (Entscheid 1 der Analyse) | 1024 für neue Libraries; entlastet den Desktop |
| E7 | Bis O3: Soll die App schon jetzt ohne Einrichtungsfenster starten und die Server-Instanz zeigen, mit der lokalen Instanz nur nach Einrichtung unter Einstellungen? | ja, als kleiner Zwischenschritt |
| E8 | Einordnung in `STAND.md`: eigenes Vorhaben, Umzug der Datenhaltung eingeschlossen | ja |
| E9 | Hauptversion: PostgreSQL 18 (Server) mit PGlite 0.5.x, oder 19 mit PGlite 0.6.x? (Probe, Abschnitt 9) | **entschieden: 18** (Owner 05.12.2026): Server PostgreSQL 18 (Image `pgvector/pgvector:0.8.7-pg18-bookworm`), Gerät PGlite 0.5.17 (PostgreSQL 18.7) mit `@electric-sql/pglite-pgvector` 0.0.18, Versionen fest gepinnt. Grund: 19.0 ist erst seit 19.11.2026 draußen, ohne Fehlerbehebungs-Version. Vor P7 und O3 neu prüfen (Todo `e9-hauptversion-pruefen`); bis dahin ist ein Wechsel ohne Datenübernahme möglich. |

## 9. Risiken

- **Grenzen von PGlite** (Arbeitsspeicher, Index-Aufbau, eine Verbindung):
  O0 misst sie vor jeder Produktarbeit; Ausweg siehe Abschnitt 5.
- **Zwei Treiber, kleine Unterschiede**: Erweiterungen und Versionen müssen
  auf beiden gleich sein; Tests laufen auf beiden. Gefunden in P0: postgres.js
  kodiert einen String-Parameter an einer `jsonb`-Stelle noch einmal als
  JSON-String, PGlite nicht. Drizzle schaltet das ab; Abfragen laufen deshalb
  nur über die Drizzle-Instanz aus `src/lib/db/postgres.ts`, nie über den
  rohen Client (Probe, Abschnitt 9).
- **Hauptversion**: Ein Datenordner von PostgreSQL 18 lässt sich mit 19 nicht
  öffnen. `src/lib/db/pglite.ts` prüft `PG_VERSION` und meldet einen Wechsel
  laut; ein Wechsel nach O3 braucht eine Datenübernahme auf dem Gerät.
- **Codemod über 229 Dateien**: mechanisch, aber groß. Bereichsweise Commits
  unter 1.000 Zeilen (Batch-Regel), eine PR.
- **Installer-Größe**: PGlite mit pgvector und PostGIS vergrößert das Paket;
  PostGIS erst mitnehmen, wenn eine Tabelle es braucht.
- **Datenverlust auf dem Gerät**: Es gibt keine Server-Sicherung. Hinweis beim
  ersten Start und Export-Knopf als frühe Folgeaufgabe.

## 10. Quellen

- Analyse MongoDB → PostgreSQL: [`docs/analysis/mongodb-zu-postgresql-analyse-und-empfehlung.md`](../../analysis/mongodb-zu-postgresql-analyse-und-empfehlung.md)
- Betrieb PostgreSQL: [`docs/handover/2026-09-30-postgresql-administrator.md`](../../handover/2026-09-30-postgresql-administrator.md)
- PGlite: [Erweiterungen](https://pglite.dev/extensions/),
  [Dateisysteme](https://pglite.dev/docs/filesystems),
  [Ankündigung v0.4 (PostGIS, Multiplexing)](https://electric-sql.com/blog/2026/03/25/announcing-pglite-v04),
  [Anleitung mit pgvector-Paket und Messung](https://www.issoh.co.jp/md/tech/6351)
- Desktop-App: `electron/main.js`, `electron/desktop-config.js`,
  [`docs/guides/desktop-app-einrichten.md`](../../guides/desktop-app-einrichten.md)
