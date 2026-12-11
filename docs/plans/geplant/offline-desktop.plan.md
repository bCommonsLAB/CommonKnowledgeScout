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
    content: "O4 — Mit einer Web-Instanz verbinden (Form des Zielbilds, Owner 07.12.2026): App bleibt lokal; Datenort je Library (H0); Geräte-Schlüssel, Fern-Route mit Rechteprüfung je Aufruf, Geräte-Seite (H1); Dialog unter Einstellungen, Anmeldung im Fenster, Schlüssel verschlüsselt auf dem Gerät; verbundene Libraries sichtbar, Öffnen erst H2. Kein Moduswechsel, kein Neustart. Gebaut 07.12.2026."
    status: completed
  - id: h2-lesen-ueber-web-instanz
    content: "H2 — Verbundene Library lesen und öffnen: lesende Fern-Aufrufe mit Rechteprüfung je Aufruf, dritte Umsetzung webInstanz für Index, Twin-Index, Vorlagen, Modelle, Chats, Sterne; Öffnen in der App, sichtbar nur lesen; Datenort in der Verbindungsdatei über Neustarts. Gebaut 07.12.2026."
    status: completed
  - id: l6-server-code-aus-browser
    content: "L6 — Server-Code aus dem Browser-Bündel: Speicher-Fabrik in Browser- und Server-Teil (getServerStorageFactory), server-only an Treibern, Repositories, db und Verbindung, Sonderregeln für MongoDB/PostgreSQL/PGlite in next.config.js gestrichen, Gewichts-Test des Grundstocks (Regel 4). Gebaut 07.12.2026."
    status: completed
  - id: h6-bruecke-ueber-das-geraet
    content: "H6 — Brücke über das Gerät: MCP-Aufrufe einer Büro-Library an ein verbundenes Gerät weiterleiten und dort ausführen (E22). Plan bruecke-ueber-das-geraet."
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
  (mit O4 entfernt); Menü „Einrichtung ändern…“ entfällt,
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

### O4 — Mit einer Web-Instanz verbinden

Zuschnitt vom 07.12.2026, nach den Entscheiden des Owners vom selben Tag
(Zielbild [`zielbild-betriebsarten`](zielbild-betriebsarten.plan.md)
freigegeben; E4 entschieden als dritte Form; Weg (ii) und Geräte-Schlüssel aus
[`helfer-schnittstelle-pruefung`](../../analysis/helfer-schnittstelle-pruefung.md)
§9). Der alte Text „Moduswechsel mit Neustart“ ist ersetzt: **Die App bleibt
lokal. Verbinden ist ein zweiter, freiwilliger Schritt.** Danach sieht die
Person zusätzlich die Libraries, an denen sie an der Web-Instanz mitarbeitet.
O4 umfasst H0 und H1 der Prüfung (§6) und ein erstes sichtbares Ergebnis.

**Begriffe.** *Web-Instanz*: KnowledgeScout mit Anmeldung (Clerk) und
gemeinsamer Datenbank, z. B. der Server. *Gerät*: die Desktop-App im Modus
`lokal`. *Geräte-Schlüssel*: Ausweis eines Geräts bei einer Web-Instanz.

**Datenmodell (Web-Instanz).** Neue Domäne `geraete_schluessel`, ein Eintrag
je Gerät, in MongoDB (Sammlung) und SQL (Tabelle, Migration `0007`) hinter
einem Repo mit Vertragstest:

| Feld | Bedeutung |
|---|---|
| `kennung` | öffentliche Kennung (16 Hex-Zeichen), zum Anzeigen und Widerrufen |
| `user_email` | die Person, für die das Gerät handelt |
| `geraet_name` | Name des Geräts (Rechnername), höchstens 60 Zeichen |
| `schluessel_hash` | SHA-256 des Schlüssels; leer, solange das Gerät noch nicht eingelöst hat |
| `code_hash`, `challenge`, `code_gueltig_bis` | Einmal-Code der Anmeldung (fünf Minuten), danach leer |
| `angelegt_am`, `zuletzt_benutzt` | Zeitpunkte für die Geräte-Seite |

Klartext gibt es nie in der Datenbank. Getrennt vom MCP-Kontoschlüssel:
eigenes Format (`ksg_…`, ohne Signatur des MCP-Geheimnisses), eigene
Sammlung, eigene Route; die Brücke kennt ihn nicht.

**Datenmodell (Gerät).** Die Verbindung (Adresse, Kennung, Gerätename,
Schlüssel) liegt als eine Datei im Datenordner der App, verschlüsselt mit
dem Schlüsselbund des Betriebssystems (Electron `safeStorage`). Ist er nicht
verfügbar, verbindet die App nicht und sagt warum. Keine Spalte in der
lokalen Datenbank.

**Datenort je Library (H0).** `src/lib/db/datenort.ts`: Eine Library liegt
in der **eigenen Datenbank** dieser Instanz oder bei einer **Web-Instanz**
(Adresse). Alles, was die eigene Datenbank hält, liegt dort; was die
Verbindung liefert, trägt die Adresse; eine Kennung, die an beiden Orten
vorkommt, ist ein Fehler (`doppelt`), kein Vorrang. Ein gespeicherter oder
übertragener Datenort ohne bekannten Wert ist ein Fehler. Die Wahlstelle
`waehleUmsetzung` nimmt optional die Library mit und kennt eine dritte,
benannte Umsetzung `webInstanz`; eine Domäne ohne sie wirft für verbundene
Libraries („kommt mit H2“). Außerhalb von `src/lib/db/` verzweigt niemand nach
dem Datenort. Fähigkeiten je Library: lokal ohne mehrere Nutzer, verbunden
mit (`faehigkeitenDerLibrary`).

**Routen der Web-Instanz** (alle im Modus `lokal` gesperrt):

| Route | Zugang | Zweck |
|---|---|---|
| `GET /api/geraete/info` | offen | Kennzeichen „hier antwortet eine Web-Instanz, die Geräte verbindet“ |
| `POST /api/geraete/anfrage` | Anmeldung (Clerk) | Einmal-Code für ein Gerät ausstellen, gebunden an eine Prüfsumme der App (PKCE, S256) |
| `POST /api/geraete/einloesen` | Einmal-Code + Prüfwort | Schlüssel ausstellen; Code ist danach verbraucht |
| `GET /api/geraete`, `DELETE /api/geraete/[kennung]` | Anmeldung | Geräte-Seite: Liste, Widerruf |
| `POST /api/geraete/fern` | Geräte-Schlüssel | **Fern-Route**: `{ aufruf, argumente }`; je Aufruf Schlüssel prüfen, dann die Rechte der Person über die bestehende Prüfung (eigene Libraries, Mitgliedschaften, Leserechte). O4 kennt zwei Aufrufe: `libraries.meine`, `geraet.trennen`. H2–H4 tragen hier ihre Aufrufe ein. |

Seiten der Web-Instanz: `/geraet-verbinden` (Bestätigen nach der
Anmeldung), `/geraet-verbinden/fertig`, Einstellungen → Mein Konto →
„Verbundene Geräte“.

**Ablauf des Verbindens.**

1. Einstellungen → „Web-Instanz“ (nur sichtbar mit der Fähigkeit
   `webInstanzVerbinden`, also im Modus `lokal`) → Adresse eingeben.
2. Die App prüft die Adresse (`/api/geraete/info`; nur `https`, `http` nur
   für `localhost`). Antwortet dort keine Web-Instanz, bricht sie mit Klartext
   ab.
3. Die App erzeugt ein Prüfwort und öffnet ein eigenes Fenster (eigene,
   flüchtige Sitzung) auf `/geraet-verbinden`. Die Person meldet sich dort
   normal an und bestätigt „Dieses Gerät verbinden“. Die Web-Instanz stellt
   einen Einmal-Code aus und leitet auf `/geraet-verbinden/fertig` weiter.
4. Die App fängt diese Adresse ab, schließt das Fenster und löst den Code mit
   dem Prüfwort ein. Den Schlüssel bekommt nur der Prozess der App; er wird
   verschlüsselt abgelegt. Die Person sieht ihn nie.
5. Die App zeigt zusätzlich die Libraries der Person an der Web-Instanz,
   gekennzeichnet „verbunden“ und getrennt von den lokalen. Öffnen ist
   gesperrt („kommt mit H2“).
6. **Trennen** widerruft den Schlüssel an der Web-Instanz (`geraet.trennen`)
   und löscht ihn auf dem Gerät. Ist die Web-Instanz nicht erreichbar, löscht
   die App ihn trotzdem und sagt, dass das Gerät an der Web-Instanz noch
   unter „Verbundene Geräte“ steht.
7. Widerruft die Person das Gerät an der Web-Instanz, lehnt die Fern-Route den
   nächsten Aufruf ab; die App zeigt „Dieses Gerät ist an der Web-Instanz
   nicht mehr zugelassen“ und keine verbundenen Libraries mehr.

**Electron.** `electron/geraete-bruecke.js` stellt dem eingebetteten
Next-Server zwei Dienste bereit: verschlüsselte Ablage und das
Anmelde-Fenster. Die Oberfläche fragt nie nach Electron, sondern nach der
Fähigkeit; ohne Brücke (Development ohne Electron) meldet das Verbinden laut,
dass dieses Gerät den Schlüssel nicht sicher ablegen kann. Das alte
Einrichtungsfenster (`electron/setup-*`, `desktop-startup.js`) fragte nach
Clerk- und Datenbank-Zugangsdaten, also Form (a) aus E4, und entfällt.

**Was O4 liefert:** H0 (Gerüst), H1 (Schlüssel, Fern-Route, Geräte-Seite,
Verbinden, Trennen), die Liste verbundener Libraries.

**Was bleibt (H2–H5):** H2 lesende Domänen über die Fern-Route (Index,
Twin-Index, Vorlagen, Modelle, Chats, Sterne) und das Öffnen einer
verbundenen Library; Datenort beim Neustart ohne Abruf merken (gebaut
07.12.2026, Abschnitt „Gebaut (H2)“ unten). H3 schreibende
Domänen (gebaut 07.12.2026, Abschnitt „Gebaut (H3)“ unten). H3b Speichertyp
„Dateien bei den Helfern“, Pfad je Rechner, Vorlagen schreiben (gebaut
08.12.2026 mit Kennungsprüfung, Messung Z2 am Ende). H4
Aufträge über die Web-Instanz (gebaut 08.12.2026, Abschnitt „Gebaut (H4)“
unten); Pool je Rechner und Secretary vom Gerät: E10 entschieden (Tickets,
T1–T2), dazu die Freigabe je Datei (E16, F1–F4). H5 Messung.
Geräte-Schlüssel nur für bestimmte Libraries: später (Frage 4).

**Gebaut (07.12.2026):**

- Web-Seite: Tabelle `geraete_schluessel` (Migration 0007, beide Treiber
  hinter `src/lib/repositories/geraete-schluessel-repo.ts`, Vertragstest);
  `src/lib/geraete/**` (Format, Dienst, Fern-Route, Libraries der Person);
  Routen unter `src/app/api/geraete/**`; Seiten `/geraet-verbinden` und
  `/settings/account/geraete`; Middleware lässt nur Info, Einlösen und
  Fern-Route ohne Sitzung zu (`src/lib/geraete/routen-ohne-sitzung.ts`).
- App-Seite: `src/lib/verbindung/**` (Adresse, Ablage, Fern-Client,
  Verbinden/Trennen, verbundene Libraries), Routen `src/app/api/verbindung/**`,
  Seite `/settings/verbindung` (Raum „Verbindung“, nur mit der Fähigkeit
  `webInstanzVerbinden`), `electron/geraete-bruecke.js`.
- Datenort: `src/lib/db/datenort.ts`, Wahl je Library in
  `waehleUmsetzung(…, { libraryId })`, `faehigkeitenDerLibrary`.
- Entfernt: `electron/setup-window.html`, `setup-window.js`,
  `setup-window-main.js`, `setup-preload.js`, `setup-logic.js`,
  `desktop-startup.js` samt Test; `electron/desktop-config.js` hält nur noch
  die öffentlichen Build-Werte.
- Bewusst offen: Der Datenort verbundener Libraries lebt nur im Arbeitsspeicher
  und entsteht beim Abruf der Liste (Neustart ohne Abruf: H2). Die Liste steht
  unter Einstellungen → Verbindung, nicht in der Library-Auswahl.

**Gebaut (H2, 07.12.2026):**

- **Fern-Aufrufe** (`src/lib/geraete/fern-aufrufe.ts` und
  `fern-lesen-*.ts`): Library-Steckbrief (`library.lesen`), Index
  (`index.*`: Galerie, Gruppen, Facetten, Ansichtstypen, Feldsummen,
  Meta-Dokumente), Twin-Index (`twins.*`), Vorlagen und Modelle,
  Chats mit Fragenverlauf, Sterne. Jeder Eintrag nennt sein Recht
  (`fern-eintrag.ts`): `person`, `geraet` (die zwei O4-Aufrufe) oder
  `library-lesen`. Für `library-lesen` prüft die Fern-Route bei jedem
  Aufruf über `LibraryService.getLibrary`, ob die Person des Schlüssels die
  Library lesen darf; sonst 403 „kein-zugriff“. Ein Wächter-Test hält fest,
  dass kein Eintrag ohne Recht auskommt. Argumente werden vor der Abfrage
  geprüft (keine `$`-Schlüssel, keine Prototyp-Namen, Feldnamen nach Muster,
  Galerie-Optionen nach Liste).
- **Leitungsformat** (`fern-daten.ts`): Datumswerte als Marke
  `{"@datum": …}`; die Adresse der Person geht nie über die Leitung, die
  Web-Instanz setzt `@person`, das Gerät die lokale Person ein.
- **Dritte Umsetzung** `webInstanz` (`src/lib/repositories/*-web.ts`,
  `src/lib/verbindung/fern-lesen.ts`) für Library-Suche, geteilten Zugang,
  Chats, Fragen, Sterne, Vorlagen, Modelle, Twin-Index und Index
  (`indexLesen` in `index-ort.ts`). Die Fassaden nehmen dafür die Library
  mit. Schreibende Methoden werfen „kommt mit Welle H3“; Verwaltung
  (alle Modelle, Fragen-Verwaltung) bleibt an der Web-Instanz. Eine Domäne
  ohne dritte Umsetzung wirft für eine verbundene Library, statt lokal zu
  lesen. Außerhalb von `src/lib/db/` fragt niemand den Datenort.
- **Datenort merken:** in der verschlüsselten Verbindungsdatei
  (`verbindung-ablage.ts`, Feld `libraries`, mit Steckbrief nach dem
  Öffnen), geladen einmal je Prozess vor der ersten Wahl
  (`datenort-merken.ts`). Nicht in der lokalen Datenbank, weil (a) die
  Zuordnung zur Verbindung gehört und mit ihr entsteht und verschwindet:
  Trennen löscht die Datei und damit beides, ein Widerruf leert die Liste;
  (b) die lokale Datenbank nach ADR 0015 aus dem Library-Ordner aufgebaut
  wird und keinen Bestand einer fremden Instanz trägt; (c) die Datei schon
  verschlüsselt ist und Namen und Steckbriefe der Libraries so mitgeschützt
  sind.
- **Öffnen:** `POST /api/verbindung/libraries/[id]` liest den Steckbrief
  (Leserecht an der Web-Instanz geprüft) und merkt ihn; `GET /api/libraries`
  führt geöffnete verbundene Libraries mit `faehigkeiten` (Vertrag
  `LibraryFaehigkeiten`: lesen, ändern, Aufträge, Dateien, Kennzeichen,
  Hinweis). Die Oberfläche fragt nur diese Fähigkeiten: Einstellungen →
  Verbindung öffnet und führt in die Galerie; Galerie und Archiv zeigen
  „Verbundene Library: nur lesen“ mit dem, was gesperrt ist; das Archiv ist
  gesperrt statt leer, ohne Speicher-Provider; der Erfassen-Knopf der Galerie
  ist gesperrt mit Klartext. „Verbindung prüfen“ sagt,
  ob die Web-Instanz nicht erreichbar oder das Gerät nicht mehr zugelassen
  ist.
- **Ausfälle:** Nicht erreichbar heißt Fehler mit Klartext bei jedem
  Zugriff, der Datenort bleibt, kein Rückgriff auf lokale Daten. Widerrufen
  heißt Meldung „Dieses Gerät ist an der Web-Instanz … nicht mehr
  zugelassen“, alle Libraries der Verbindung sind vergessen (Datei und
  Prozess).
- **Bewusst offen (H3/H4):** Fragen stellen (der Chat schreibt Fragen und
  Antworten), Sterne setzen, Dateien und Archiv, Aufträge. Offene
  Owner-Entscheide (Secretary im Büro-Modus, öffentliche Galerie einer
  Büro-Library) sind nicht berührt.

**Gebaut (H3, 07.12.2026):** Die App schreibt in eine verbundene Library über
die Web-Instanz.

- **Rechte je Aufruf** (`fern-eintrag.ts`, `fern-rechte.ts`): zu
  `library-lesen` kommen `library-eigenes` und `library-mitgestalten`.
  Eigenes (eigene Chats und Fragen) darf jede Person, die die Library lesen
  darf — so wie die Chat-Routen der Web-Instanz heute. Mitgestalten (Sterne,
  Twin-Index, Index mit Vektoren, Verbrauch) dürfen die Besitzerin und
  Co-Creators; Co-Creators nur, wenn die Library den geteilten Zugang erlaubt
  (`geteilterZugang`, ADR 0011/0016). Keine neue Rechte-Logik: die Prüfung
  setzt sich aus `isOwner`, `getActiveMemberRole` und `geteilterZugang`
  zusammen. Nicht `isCoCreatorOrOwner`: die Funktion ließ jede Person durch,
  die die Library lesen darf (Befund, Entscheid E14; geschlossen 07.12.2026,
  seitdem prüft sie dieselben Rollen). Sterne setzen nur
  Mitglieder mit Gestaltungsrecht (ADR 0012); den Anzeigenamen schickt das
  Gerät nicht mit. Jeder Aufruf prüft neu; der Wächter-Test aus H2 verlangt
  ein Recht je Eintrag, ein neuer Test (`tests/unit/geraete/fern-schreiben.test.ts`)
  prüft jeden schreibenden Aufruf auf erlaubt, zu niedrige Stufe 403, fremde
  Library 403, widerrufenes Gerät 401.
- **Was die Web-Instanz selbst setzt:** Library und Person kommen aus der
  Prüfung, nie vom Gerät (Twin-Kopf `userEmail`, Vektor `libraryId`/`user`,
  Chat- und Fragen-Besitz). Kennfelder einer Frage (`queryId`, `userEmail`,
  …) lassen sich nicht ändern. Vektoren: Länge gleich Dimension, höchstens
  100 je Aufruf (das Gerät teilt größere Mengen auf).
- **Keine fremden Abfragen:** Filter für den Index kommen nur als
  Beschreibung aus P6 (`index-filter.ts`); `fern-index-filter.ts` prüft sie
  streng (bekannte Arten, Feldnamen nach Muster, Grenzen für Tiefe und
  Menge, Muster als gültiger Ausdruck). Ein roher MongoDB-Filter oder ein
  `$`-Schlüssel wird abgelehnt.
- **Dritte Umsetzung schreibt:** Sterne, Chats, Fragen (anlegen, Schritt,
  ändern, löschen, Cache-Treffer), Twin-Index, Index (`indexSchreiben`) und
  Verbrauch (`erschliessungVerbrauchSpeicher(libraryId)`, neu je Library).
  Was nicht gebaut ist, wirft laut mit der Welle, die es bringt: Vorlagen
  schreiben → H3b, Aufträge → H4; Modelle und Fragen-Verwaltung bleiben an
  der Web-Instanz. `doppelt` bleibt ein Fehler.
- **Oberfläche:** `LibraryFaehigkeiten` hat `sterneSetzen` und
  `fragenStellen`. Bei einer verbundenen Library sind Sterne für
  Besitzerin und Co-Creators frei; Fragen stellen bleibt gesperrt, das
  Eingabefeld im Chat und in der Story ist grau mit Klartext. Der Hinweis
  sagt „lesen und Sterne setzen“ oder „nur lesen“ und nennt, was gesperrt
  ist. Die Library-Auswahl ist nicht angefasst.
- **Warum Fragen stellen gesperrt bleibt:** Die Antwort braucht den
  Secretary (offener Entscheid Q2, hier E10) und eine Vektorsuche über die
  Web-Instanz. Dazu kommt eine Voraussetzung im Code: Der Fragen-Protokollierer
  (`query-logger`, `appendRetrievalStep`, `updateQueryLogPartial`) holt den
  Speicher ohne Library und würde für eine verbundene Library in die lokale
  Datenbank schreiben. Das muss vor dem Freischalten die Library mitgeben.
- **Nicht gebaut:** Library-Datei nachziehen. Das ist eine Dateiarbeit auf
  dem Gerät und hängt an den Dateien der Library (H3b).
- **Bewusst offen:** Dateien und Archiv, Vorlagen schreiben, Aufträge;
  offene Owner-Entscheide E10–E14 unten.

**H3b: Dateien bei den Helfern, Pfad je Rechner (gebaut 08.12.2026, nicht
live geprüft).** Owner-Entscheid 08.12.2026 zu Z2/E12: bauen mit der heutigen
Kennung, die Messung auf dem NAS folgt am Ende im Büro; die Kennungsprüfung
(Baustein 3) ist Pflicht und hält die Annahme sichtbar.

- **Befund zur Kennung (beim Bau):** Es gibt heute zwei Kennungen im lokalen
  Speicher. Die Datei-Route `/api/storage/filesystem`, über die das Archiv
  arbeitet, bildet sie als Base64 des Pfads relativ zum Library-Ordner; diese
  Kennung tragen Twins und Index, wenn eine Datei im Archiv gewählt wurde.
  Der `FileSystemProvider` nimmt sie an, bildet beim Auflisten (Server,
  Aufträge) aber eine eigene aus Name, Größe, Zeiten, Inode und Dateianfang.
  Die Pfad-Kennung ist zwischen Rechnern gleich, solange beide die Namen
  gleich sehen (Unicode-Normalform, Groß-/Kleinschreibung über SMB);
  die Hash-Kennung hängt an Inode und Zeiten und ist zwischen Rechnern
  fraglich. Geprüft wird darum die Pfad-Kennung; die Bildung steht jetzt an
  einer Stelle (`src/lib/storage/pfad-kennung.ts`, auch von der Route benutzt).
- **1. Speichertyp `helfer`** im Vertrag (`StorageProviderType`,
  `SUPPORTED_LIBRARY_TYPES`), Fabrik (Browser: HTTP-Proxy wie `local`;
  Server: Treiber `helfer` → `FileSystemProvider` auf dem Ordner dieses
  Rechners), `getServerProvider`, Datei-Route (423 `HELFER_ORDNER_GESPERRT`),
  Speicher-Kontext. Einstellungen: Karte „Dateien bei den Helfern“ nur mit
  `multipleUsers` (Web-Instanz), ohne Verbindung, Pfad und Test;
  `PATCH /api/libraries/[id]` prüft den Typ (`grundGegenSpeichertyp`:
  unbekannt, `inbox`, `helfer` ohne mehrere Nutzer = 400). An der
  Web-Instanz wirft jeder Dateizugriff laut („liest sie nicht selbst“);
  „Library-Datei nachziehen“ meldet dort `nicht-geschrieben` mit diesem Grund.
- **2. Pfad je Rechner:** `GemerkteLibrary.dateien` (Pfad, Zeitpunkt,
  Prüfung) in der verschlüsselten Verbindungsdatei; bleibt beim Neuladen der
  Liste, geht mit Trennen. Ordner-Dialog der Brücke (`ordnerWaehlen`,
  `electron/geraete-bruecke.js`), Route
  `POST /api/verbindung/libraries/[id]/ordner`, Anzeige in Einstellungen →
  Verbindung (`helfer-ordner-stand.tsx`; die Oberfläche fragt keinen Typ,
  der Stand kommt mit der Antwort des Öffnens).
- **3. Kennungsprüfung bei jedem Öffnen** (`kennungs-stichprobe.ts`): bis zu
  20 Dokumente, gleichmäßig aus den ersten 200 Meta-Dokumenten des Index der
  Web-Instanz (`index.listMetaDocsForSlugScan`). Je Kennung: Pfad lesen und
  Name für Name im Ordner suchen. Ergebnis `gleich` (frei), `leer` (Index
  leer, frei, nächstes Öffnen prüft wieder), `abweichend` (ein Name nur nach
  Normalform oder Schreibweise gleich), `nicht-gefunden` (falscher Ordner?),
  `nicht-pruefbar` (nur Kennungen ohne Pfad). Alles außer `gleich`/`leer`
  sperrt mit Klartext; die Prüfung liest nur. Ein neuer Ordner ist
  ungeprüft und damit gesperrt.
- **4. Dateizugriff:** Fähigkeit `dateien` (und Sterne, Aufträge steuern)
  für Besitzerin und Co-Creators, sobald die Prüfung für diesen Ordner
  bestanden ist (`faehigkeitenAmDatenort(…, dateienHier)`); der
  Speicher-Kontext nimmt die Library dann in die Fabrik. Archiv über die
  Datei-Route. Library-Datei nachziehen beim Öffnen nach bestandener Prüfung
  (`helferBeimOeffnen`). Vorlagen schreiben: Fern-Aufrufe `vorlagen.legeAn`,
  `.aendere`, `.loesche` (Mitgestalten; Kennung, Library und Person setzt die
  Web-Instanz; Felder aus fester Liste), dritte Umsetzung in
  `template-web.ts`; die Datei schreibt der Schreibweg vorher in den Ordner.
- **Nicht gebaut:** Neue Aufträge vom Gerät (H4b), Einstellungen ändern über
  die Leitung (`aendern` bleibt aus), Prüfung der Hash-Kennung des
  `FileSystemProvider` (bräuchte eine Suche über den ganzen Ordner).
- **Wenn die Messung (E12) abweicht:** eigene Welle mit einer Kennung aus
  dem Pfad relativ zum Library-Ordner, die zwischen Rechnern normalisiert
  (Unicode-Normalform, Trenner) und auch dort gilt, wo heute die Hash-Kennung
  des `FileSystemProvider` entsteht; dazu eine Umschreibung bestehender
  Twins und Index-Einträge. Bis dahin hält Baustein 3 jeden Rechner gesperrt,
  der die Dateien anders sieht.

**Gebaut (H4, 08.12.2026):** Die App sieht und steuert die Aufträge einer
verbundenen Library; ausgeführt werden sie vom Worker der Web-Instanz mit
deren Secretary, wie im Browser.

- **Bestand vorher:** Die Auftragsliste (`external_jobs`) wählte ihre
  Umsetzung ohne Library. Für eine verbundene Library las die App darum
  still die lokale Datenbank (leere Liste im Auftrags-Panel), und ein
  Auftrag wäre lokal angelegt worden, wo kein Worker die Dateien erreicht.
  Kein Weg warf „→ H4“; das tat nur die Wahlstelle für Domänen ohne dritte
  Umsetzung.
- **Naht `auftraegeDerLibrary`** (`src/lib/repositories/auftraege-der-library*.ts`):
  die eigenen Aufträge einer Person in einer Library — Liste, Zähler,
  Batch-Namen, ältester wartender, jüngster zu einer Quelle, einer nach
  Kennung, abbrechen, neu einreihen. Drei Umsetzungen: MongoDB und SQL
  (eigene Datenbank, eigener Pool) und `webInstanz`. Die Fassade
  `ExternalJobsRepository` fragt für eine Library über die Naht; ohne
  Library (Worker, Pool, Auftrags-ID) bleibt alles in der eigenen
  Datenbank. Einen Auftrag anlegen und aktive Aufträge aller Personen suchen
  wirft für eine verbundene Library laut mit Verweis auf H3b und E10
  (`verlangeEigeneAuftraege`).
- **Fern-Aufrufe** (`fern-lesen-auftraege.ts`, `fern-schreiben-auftraege.ts`):

  | Aufruf | Recht | Was |
  |---|---|---|
  | `auftraege.liste` | `library-lesen` | eigene Aufträge, Filter Status (Liste bekannter Status), Batch, Suchtext (≤ 200 Zeichen), Seite |
  | `auftraege.lesen` | `library-lesen` | ein eigener Auftrag; fremd oder unbekannt = `null` |
  | `auftraege.zaehlen`, `.batchNamen`, `.aeltesteWartende` | `library-lesen` | Zähler und Namen für das Panel |
  | `auftraege.neuester` | `library-lesen` | jüngster eigener Auftrag zu Quelle, Quellname oder Datei |
  | `auftraege.abbrechen` | `library-mitgestalten` | eigener wartender oder laufender Auftrag → `failed` mit dem Code des Abbruch-Wächters; den Grund (Gerät mit Kennung) schreibt die Web-Instanz |
  | `auftraege.neuEinreihen` | `library-mitgestalten` | eigener gescheiterter oder fertiger Auftrag → Warteschlange; die Web-Instanz stößt ihren Worker an |

  Lesen eigener Aufträge reicht `library-lesen`, weil die Liste im Browser
  genauso nach Person filtert. Steuern bewegt Arbeit auf Kosten der Library
  und verlangt darum Mitgestalten. Über die Leitung geht eine feste
  Feldauswahl (`fern-auftrag-leitung.ts`): ohne `jobSecretHash`,
  `parameters`, Start-Sperre, Prozess- und Worker-Kennung,
  `correlation.options`; vom Protokoll die letzten 50 Einträge. Ein
  `$`-Schlüssel, ein unbekannter Status oder eine Kennung außerhalb des
  Musters ist 400. „Gibt es nicht“ und „gehört dir nicht“ sind dieselbe
  Antwort.
- **Oberfläche:** `LibraryFaehigkeiten.auftraege` heißt jetzt „neue Aufträge
  anlegen und hier ausführen“; neu sind `auftraegeSehen` und
  `auftraegeSteuern`. Verbundene Library: ansehen ja, steuern für
  Besitzerin und Co-Creators, neu anlegen nein; der Hinweis nennt es im
  Klartext. Das Auftrags-Panel zeigt dann statt des Worker-Banners (der
  Worker dieses Geräts ist hier nicht zuständig) einen Hinweis, reiht „Neu
  starten“ an der Web-Instanz neu ein, bietet „Abbrechen“ für wartende und
  laufende Aufträge und blendet Löschen, Trace und Markdown aus. Neue Route
  `POST /api/external/jobs/[jobId]/steuern` (Mitgestalten, nur eigene);
  `GET /api/external/jobs/[jobId]` nimmt `?libraryId=`; die Liste meldet
  den Fehlergrund statt „Unerwarteter Fehler“.
- **Nicht gebaut, mit Grund:** Neue Aufträge aus der App für eine verbundene
  Library. Alle Einstiege dafür liegen heute im Archiv, im
  Verarbeitungs-Dialog oder in den Einstellungen (brauchen die Dateien auf
  dem Gerät, H3b) oder im Publizieren (hängt an E15). Und wer sie bei einer
  Büro-Library ausführt, ist E10. Ebenso nicht: Löschen, Trace und
  Markdown-Export eines Auftrags an der Web-Instanz, Live-Meldungen über die
  Leitung (das Panel fragt die Liste neu, wenn es keine Meldungen bekommt).
- **Offen, ohne Owner-Entscheid lösbar:** Die Web-Instanz vergleicht die
  Person der Aufträge genau; Aufträge, die eine Route mit einer anders
  geschriebenen Adresse (Großbuchstaben, nicht die Haupt-Adresse) angelegt
  hat, sieht das Gerät nicht. Nicht live geprüft.

### T1–T2 — Secretary mit Tickets der Web-Instanz (E10, entschieden 08.12.2026)

Die Web-Instanz bleibt Treuhänderin: Sie hält alle Zugänge (Datenbank,
Medienablage, Secretary, Speicher), ein Gerät nur seinen Geräte-Schlüssel.
Für jeden Auftrag, den ein Gerät ausführt, stellt sie ein kurzlebiges Ticket
aus, das sie mit ihrem Secretary-Schlüssel unterschreibt. Das Gerät schickt
die Datei damit direkt an den Secretary und holt das Ergebnis ab. Die
Web-Instanz sieht die Datei nie.

- **T1 (Secretary-Repo):** Tickets annehmen (Unterschrift, Ablauf, genau ein
  Routen-Pfad, Höchstgröße, Einmal-Nummer), Abholschlüssel je Auftrag statt
  Dienst-Schlüssel, auf Wunsch kein Zwischenspeicher und Löschen von Eingabe
  und Ergebnis nach dem Abholen. Geprüft 08.12.: Heute nimmt der Secretary
  nur seinen einen Dienst-Schlüssel an; das Realtime-Ticket
  (`secretary/realtime-ticket.ts`) ist ein Ticket des Sprachmodell-Anbieters,
  keines, das der Secretary prüft.
- **T2 (hier):** Fern-Aufruf „Ticket ausstellen“ mit Rechteprüfung
  (Mitgestalten), Aufruf des Secretary mit Ticket und Abholen auf dem Gerät
  (`offline-callback.ts` als Vorbild). Fragen stellen in einer verbundenen
  Library geht später über ein Ticket je Frage.
- **PR #598** (Weg (c), Secretary-Zugang aufs Gerät) wird nicht gemergt.
  Brauchbar bleiben die Wiederaufnahme über die Secretary-Job-Id und ein von
  Hand eingetragener eigener Secretary; der Fern-Aufruf `secretary.zugang`
  entfällt.

**Gebaut (T2, 08.12.2026).** Zweig `claude/t2-tickets-841c0a`.

- **Web-Instanz, Fern-Aufruf `secretary.ticket`** (`fern-secretary-ticket.ts`,
  `secretary-ticket-ausstellen.ts`), Recht Mitgestalten. Eingabe: Library,
  Auftrag (`[A-Za-z0-9._:-]{1,200}`), Route, Dateigröße (1 Byte bis 2 GiB).
  Erlaubt sind genau die Routen, die der Secretary seit T1 mit Ticket annimmt
  (`secretary-ticket-format.ts`): mit Auftrag PDF, Mistral-OCR, Office;
  sofort Audio, Video, Bild-OCR, Bildanalyse. Text (`/api/transformer/*`)
  nicht, bis T1b. *(Seit H4b-3 nach T1b: Audio und Video mit Auftrag,
  `/api/transformer/template|chat|text` sofort.)* Falsche Angaben und eine
  Library ohne Secretary an der Web-Instanz sind 400 mit Klartext, fehlendes Mitgestalten 403. Den
  Schlüssel nimmt sie wie für eigene Aufträge (`resolveLibrarySecretaryConfig`,
  sonst Umgebung). `max_bytes` = Dateigröße + 64 KiB; `kein_cache` und
  `loeschen_nach_abholen` immer an. Zurück gehen Ticket, Adresse, Ablauf.
  Lebensdauer `SECRETARY_TICKET_TTL_SECONDS` (Vorgabe 300, 30–900, sonst
  Fehler). Protokoll ohne Ticket und Schlüssel.
- **Gerät, `secretaryVomGeraet`** (`src/lib/external-jobs/secretary-vom-geraet.ts`):
  Weg wählen (`src/lib/verbindung/secretary-weg.ts`), Ticket über die Leitung
  holen, die Datei als ein Block mit fester `Content-Length` senden
  (`secretary-geraet-anfrage.ts`). Routen ohne Auftrag: Ergebnis direkt.
  Routen mit Auftrag: Nummer und Abholschlüssel an den Auftrag
  (`beiAuftragsnummer`), Status abfragen bis zum Ende, jeden Teil aus
  `abholung.teile` holen, `DELETE` (`secretary-auftrag-abholen.ts`). Hat der
  Secretary nach dem Abholen schon selbst gelöscht (401), steht das im
  Ergebnis. Ablehnungen (401, 403, 409, 411, 413) kommen als
  `SecretaryGeraetFehler` mit Code und Klartext. `callback_url` und `wait_ms`
  sind vor dem Senden verboten. Eine aufrufbare Funktion mit Tests, kein Worker.
- **Aus PR #598 übernommen:**
  - Wiederaufnahme (`secretary-wiederaufnahme.ts`, `-start.ts`, Test; die
    Änderung an der Start-Route): Der Merker trägt bei Aufträgen mit Ticket den
    Abholschlüssel; `geraetAuftragWiederaufnehmen` holt damit ab statt mit dem
    Dienst-Schlüssel. Ein Merker mit Abholschlüssel passt nie zum
    Dienst-Schlüssel und umgekehrt (`anderer-zugang`, neu senden mit Grund).
  - Eigener Secretary von Hand (`secretary-hand.ts`, Route
    `/api/verbindung/secretary`, `geraet-secretary.tsx` unter Einstellungen →
    Verbindung; Ablage `secretary.hand` in der Verbindungsdatei). Er gilt für
    alle verbundenen Libraries des Geräts statt der Tickets. Welcher Weg lief,
    steht im Ergebnis (`weg`) und als `secretaryWegVermerk` am Auftrag; kein
    Wechsel, wenn der gewählte scheitert.
  - Nicht übernommen: `secretary.zugang`, `secretary-zugang*.ts`,
    `fern-secretary.ts`, `secretary-geraet.ts`, `secretary-config-der-library.ts`,
    die Doku aus #598.
- **Nicht gebaut, mit Grund:** der Worker je Rechner, der Aufträge über die
  Leitung holt und `secretaryVomGeraet` ruft (H4b; braucht F1 und H3b); die
  Freigabe je Datei (F1–F4). Die Start-Route ruft `secretaryVomGeraet` noch
  nicht; Rückruf-Route und Archiv-Download kennen Abholschlüssel und
  `abholung.teile` noch nicht (H4b).
- **Nicht live geprüft:** Der Secretary mit T1 läuft noch nirgends (PR
  bCommonsLAB/CommonSecretaryServices#61 offen). Geprüft ist das Format gegen
  die Beschreibung `docs/tickets-web-instanz.md` aus T1 (Felder, HMAC,
  base64url) und der Ablauf gegen einen nachgebauten Secretary.
- **Offen:** Der Abholschlüssel liegt im Merker des Auftrags
  (`parameters.timings.secretary.wiederaufnahme`) in der Datenbank des Geräts;
  er öffnet nur diesen Auftrag und verfällt mit dem Löschen. Beim eigenen
  Secretary löscht das Gerät nichts (der Secretary nimmt `DELETE` nur für
  Ticket-Aufträge an). Ein laufender Ticket-Auftrag, den niemand mehr abholt,
  bleibt beim Secretary liegen, bis er endet (Grenze aus T1).

### H4b — Aufträge auf dem Gerät (Pool je Rechner, Secretary per Ticket)

Zuschnitt 08.12.2026: zwei Hälften. Die erste ist gebaut, die zweite
beschrieben.

**Ort der Aufträge.** Ein Auftrag, den das Gerät für eine verbundene Library
ausführt, liegt in der **Datenbank des Geräts** und im Pool dieser
Installation (`electron-<uuid>`, O3). Der Worker des Geräts holt ihn wie
jeden lokalen Auftrag; der Worker der Web-Instanz sieht ihn nie (anderer
Pool, andere Datenbank). An die Web-Instanz gehen nur die Ergebnisse über die
bestehenden Fern-Aufrufe der jeweiligen Domäne (Twins, Verbrauch; H3). Damit
braucht es keine neuen Fern-Aufrufe für Holen, Herzschlag und Protokoll; das
Gerät führt ohnehin selbst aus und hält die Datei selbst. Gegenüber der
Prüfung (`helfer-schnittstelle-pruefung` §6, „H4: holen, Herzschlag,
Protokoll über die Web-Instanz“) ist das der kleinere Weg; Folge: Im Browser
der Web-Instanz sind diese Aufträge nicht zu sehen, nur ihr Ergebnis.

**Gebaut (H4b-1, 08.12.2026).** Zweig `claude/h4b-auftraege-geraet`.

- **Anlegen nur im erlaubten Fall** (`verbindung/geraet-auftrag-pruefen.ts`,
  aufgerufen von `ExternalJobsRepository.create` über `verlangeAnlegenHier`):
  Library aus der Verbindung bekannt, Rolle Besitzerin oder Co-Creator,
  Dateien bei den Helfern mit gewähltem Ordner und bestandener
  Kennungsprüfung (H3b), Auftragsart Audio oder Video, Phasen `template` und
  `ingest` ausdrücklich aus. Alles andere wirft mit Grund und ohne Netz:
  PDF, Office, Bild, Text → H4b-2; Transformation oder Index im Auftrag → T1b;
  Speicher der Web-Instanz → im Browser; nur lesen, kein Ordner, Prüfung
  nicht bestanden. Für Libraries der eigenen Datenbank ändert sich nichts.
- **Ausführen** (`external-jobs/ausfuehrungs-ort.ts`,
  `geraet-start-zweig.ts`, `geraet-auftrag-ausfuehren.ts`,
  `geraet-formular.ts`): Die Start-Route arbeitet wie immer (Datei im Ordner
  lesen, Freigabe entscheiden, bei „intern“ `useCache: false`, Schritte,
  Gate). Erst vor dem Senden fragt sie `ausfuehrungsOrt`; bei „geraet“ baut
  sie das Formular mit `prepareSecretaryRequest` im direkten Weg (dieselben
  Felder wie bisher, Platzhalter-Adresse unter `.invalid`, die nie gesendet
  wird), wählt den Weg (`secretaryWegFuer`: eigener Secretary von Hand oder
  Ticket der Web-Instanz), ruft `secretaryVomGeraet` und gibt das Ergebnis
  wie im direkten Weg an die eigene Rückruf-Route (`postToSelfCallback`). Die
  Rückruf-Route schreibt Transkript und Twin; Twins und Verbrauch gehen über
  die dritte Umsetzung an die Web-Instanz. Weg am Auftrag
  (`secretaryWegVermerk`), Trace `geraet_secretary_weg`. Scheitert etwas,
  steht der Auftrag auf `failed` mit Code `geraet_secretary_fehler` und
  Klartext; kein Wechsel auf einen anderen Secretary.
- **Freigabe:** „intern“ → Secretary ohne Zwischenspeicher (F3) und Löschen
  nach dem Abholen (Ticket, T1). Medienablage: Für eine verbundene Library
  wirft jeder Upload laut (`media/medienablage-der-library.ts`, Wächter in
  `ShadowTwinService.uploadBinaryFragment`); die Ablage des Geräts erreicht
  sonst niemand. Audio und Video laden beim Transkribieren nichts hoch.
- **Auftragsliste:** `auftraegeDerLibrary` führt für eine verbundene Library
  beide Orte zusammen (`auftraege-der-library-beide.ts`): Liste nach
  `updatedAt` gemischt, Seiten über beide Orte, Summen; Lesen und Steuern
  dort, wo der Auftrag liegt (zuerst das Gerät). Ein Fehler an einem Ort ist
  ein Fehler der Antwort. Das Panel bleibt im Steuern-Modus (`auftraege`
  bleibt `false`): Neu einreihen eines Geräte-Auftrags reiht ihn auf dem
  Gerät ein; Löschen, Trace und Markdown sind ausgeblendet. Hinweis der
  Library nennt „Audio und Video transkribieren“.
- **Online-Verhalten unverändert:** Auf der Web-Instanz nimmt kein Auftrag den
  Geräte-Zweig; Anlegen, Medienablage, Liste und Fähigkeiten wie vorher
  (`tests/unit/external-jobs/h4b-online-unveraendert.test.ts`).

**Gebaut (H4b-2, 08.12.2026).** Zweig `claude/h4b2-auftraege-geraet`; Punkte
1, 2 und 4 der Beschreibung, Punkt 3 bleibt offen (siehe unten).

- **PDF und Office auf dem Gerät** (`geraet-auftrag-ausfuehren.ts`,
  `geraet-teile-zuordnen.ts`): Routen mit Auftrag laufen wie Audio und Video
  über Ticket oder eigenen Secretary; Nummer und Abholschlüssel stehen am
  Auftrag (Wiederaufnahme), nach angenommenem Rückruf wird der Merker
  vergessen. Die abgeholten Teile gehen als eingebettete Daten an die eigene
  Rückruf-Route, in Feldern, die sie schon kennt; Adressen kommen nicht mit.
  Zuordnung nach `docs/tickets-web-instanz.md` des Secretary (T1, §4, PR
  bCommonsLAB/CommonSecretaryServices#61) und dem SSE-Endereignis des
  Secretary: `…/mistral-ocr-raw` → `mistral_ocr_raw` (JSON),
  `…/download-pages-archive` → `pages_archive_data`, `…/mistral-ocr-images` →
  `images_archive_data` (`mistral_ocr_images.zip`), `/api/jobs/<id>/download-archive`
  → `images_archive_data` nur ohne Mistral-Bilder, `…/office/…/markdown`
  ungenutzt (Text aus `results.structured_data.data`). Unbekannter Pfad,
  Pfad eines anderen Auftrags, doppelter Teil, fehlender Text: laut. Kein ZIP
  (leere Bilder-Antwort): ungenutzt mit Grund. Genutzt und ungenutzt stehen
  im Trace (`geraet_secretary_teile`). Der Prüfer gibt `pdf` und `office`
  frei; Bild und Text bleiben gesperrt.
- **Bilder öffentlicher Dateien** (`medien.bildHochladen` in `FERN_AUFRUFE`,
  `fern-medien-bild.ts`, Form `medien-bild-format.ts`): Recht Mitgestalten;
  nur `quelle`, `bereich`, `inhaltsTyp`, `daten`; Inhaltstyp JPEG, PNG,
  WebP, GIF (kein SVG), erste Bytes müssen passen; 1 Byte bis 5 MiB,
  base64 streng. Den Pfad setzt die Web-Instanz (`uploadImageToScope` mit
  Library aus der Rechteprüfung, Hash aus dem Inhalt, Endung aus dem Typ);
  gleicher Inhalt gibt die vorhandene Adresse. Auf dem Gerät eine Weiche an
  den beiden Stellen, die Bilder hochladen (`uploadBinaryFragment`,
  `ImageProcessor.uploadImageWithDeduplication`): `bildAblageDerLibrary`
  fragt nur den Datenort; verbundene Library → Leitung
  (`verbindung/bild-an-web-instanz.ts`, prüft vor dem Senden mit denselben
  Grenzen). Bei „intern“ geht nichts hoch: Die Extraktion lässt die Bilder
  im Twin-Ordner (F2), und der Freigabe-Wächter in `uploadBinaryFragment`
  steht vor der Weiche. Alles andere für die Medienablage (PDF, Text) bleibt
  für verbundene Libraries laut gesperrt (`verlangeMedienablageDieserInstanz`).
- **Panel:** Die Liste einer verbundenen Library nennt die Aufträge dieses
  Geräts (`aufDiesemGeraet`, aus `beideAuftraege`); für sie zeigt das Panel
  Trace und Löschen (nach Auftrags-ID in der Datenbank des Geräts).
  Markdown bleibt ausgeblendet; Aufträge der Web-Instanz wie bisher.
- **Online-Verhalten unverändert:** `h4b2-online-unveraendert.test.ts`
  (MongoDB und PGlite: Anlegen, Liste ohne Markierung, Bilder in der eigenen
  Ablage, ohne Netz) und `media/bild-ablage-web-instanz.test.ts` (Upload in
  die eigene Ablage, Wächter bei „intern“).

**Offen nach H4b-2:**

- **Punkt 3, Transformation und Index auf dem Gerät:** braucht
  `/api/transformer/*` und Einbettungen mit Ticket (T1b im Secretary-Repo);
  danach die Phasen im Prüfer freigeben und `secretary.ticket` um die
  Text-Routen erweitern. *(Transformation mit H4b-3 gebaut; Index mit
  H4b-4 nach E17 (a).)*
- Verbrauch: Der Status des Secretary trägt keinen Block `usage`; bei PDF und
  Office auf dem Gerät kommt der Verbrauch der Extraktion wie im direkten
  Weg (SSE) nicht an.
- Teile werden im Speicher gehalten und als base64 an die eigene
  Rückruf-Route geschickt; sehr große PDFs belasten den Speicher des Geräts.
- Lehnt die Rückruf-Route ab, ist das Ergebnis beim Secretary schon gelöscht;
  der nächste Start sendet neu (Grund `nicht-mehr-da` im Trace).
- Ein Auftrag, der per Ereignis neu ins Panel kommt, trägt die Markierung
  erst nach dem nächsten Laden der Liste.
- Die Web-Instanz prüft beim Bild-Upload die Freigabe der Datei nicht selbst
  (ihr Twin entsteht erst nach den Bildern); sie vertraut dem Wächter des
  Geräts.

**Nicht live geprüft (H4b-2):** Der Secretary mit T1 läuft noch nirgends.
Geprüft gegen Attrappen: Zuordnung der Teile, Ablauf mit Abholen, Fern-Aufruf
mit Grenzen, Weiche an beiden Upload-Stellen. Im Büro zu prüfen: PDF (Mistral
mit Seiten) und DOCX öffentlich und intern, Bilder in der Galerie der
Web-Instanz, Trace und Löschen im Panel; siehe Hand-off der PR.

**Nicht live geprüft (H4b-1):** Der Secretary mit T1 läuft noch nirgends. Geprüft
gegen Attrappen: Anlegen mit echter PGlite, Formular, Ablauf mit Ticket-
Attrappe und Rückruf-Attrappe. Im Büro mit zwei Rechnern zu prüfen: siehe
Hand-off der PR (Ticket holen, Transkript im Ordner, Twin und Verbrauch an
der Web-Instanz, zweiter Rechner sieht das Transkript, „intern“ ohne
Zwischenspeicher, Fehler bei verweigertem Ticket).

**Gebaut (H4b-3, 09.12.2026).** Zweig `claude/h4b3-transformation-geraet-d1e562`;
Transformation auf dem Gerät, Index bleibt gesperrt (E17).

- **Routen nach Secretary T1b** (`secretary-ticket-format.ts`, geprüft gegen
  `docs/tickets-web-instanz.md` §3 und `src/api/ticket_auth.py` des
  Secretary): Audio und Video sind mit Ticket ein Auftrag (202,
  Abholschlüssel); `/api/transformer/template`, `/chat`, `/text` kommen als
  „sofort“ dazu. Die Web-Instanz stellt Tickets dafür mit derselben Prüfung
  aus wie bisher (Library aus der Fern-Route, Recht Mitgestalten; der
  Auftrag selbst liegt in der Datenbank des Geräts und ist für sie nicht
  prüfbar, er steht nur im Ticket). `/api/rag/*`, `/api/text2image/*` und
  die übrigen Text-Routen bekommen kein Ticket (400).
- **Audio und Video mit Ticket als Auftrag** (`secretary-vom-geraet.ts`,
  `routenArtAufWeg`; `geraet-medien-ergebnis.ts`): Nummer und
  Abholschlüssel am Auftrag (Wiederaufnahme), Status abfragen, löschen. Das
  Ergebnis steht ganz im Status (`results.structured_data` = Antwort der
  synchronen Route) und geht wie im synchronen Weg an die eigene
  Rückruf-Route. Teile, fehlendes Ergebnis oder ein Fehler darin: laut. Beim
  eigenen Secretary (Dienst-Schlüssel) bleiben Audio und Video sofort.
- **Transformation (Vorlage) auf dem Gerät** (`transformer-vom-geraet.ts`,
  Weiche in `template-run.ts`, Haken `geraetSenden` in
  `callTemplateTransform`): `runTemplateTransform` fragt `ausfuehrungsOrt`.
  Bei „geraet“ geht der JSON-Körper an `/api/transformer/template` mit
  Ticket der Web-Instanz (oder dem eigenen Secretary des Geräts), feste
  `Content-Length`, ohne `callback_url`, `callback_token`, `wait_ms`, `url`
  (auch nicht als `null`; steht eins im Körper, wirft es vor dem Ticket),
  ohne Schlüssel dieser Instanz oder der Library und ohne
  Korrelations-Kopfzeilen (die Kennung der Quelldatei ist oft ihr Pfad; das
  Ticket trägt Library und Auftrag). Der Verbrauch wird wie im direkten Weg
  erfasst (geht über H3 an die Web-Instanz). Trace
  `geraet_secretary_weg` im Span `template`. Alles danach (Twin mit
  Frontmatter-Stempel samt `freigabe`, Medien-Prüfung, Speichern) läuft
  unverändert; die Twins gehen wie bei H4b-1/2 über die dritte Umsetzung an
  die Web-Instanz. Gilt für die Transformation nach der Extraktion
  (Rückruf-Route) und für eine Transformation allein auf einem vorhandenen
  Transkript (Start-Route).
- **Prüfer beim Anlegen** (`geraet-auftrag-pruefen.ts`): Transkribieren
  und Transformation erlaubt, auch Transformation ohne Extraktion. Laut
  gesperrt bleiben Index (`ingest` nicht ausdrücklich aus, Grund E17) und ein
  erzeugtes Cover-Bild (`generateCoverImage`: `/api/text2image/*` nimmt kein
  Ticket an). Bild-Aufträge bleiben gesperrt. Der Hinweis der Library nennt
  „transkribieren und transformieren“.
- **Freigabe:** Bei „intern“ geht nichts in die Medienablage; die
  Transformation erzeugt kein Cover (F3, `cover-freigabe.ts`), und die
  Freigabe der Datei steht im Stempel der Transformation wie online.
- **Online-Verhalten unverändert:** Auf einer Web-Instanz nimmt die Vorlage
  den direkten Weg mit Adresse und Schlüssel wie vorher
  (`template-run-geraet.test.ts`, `transformer-vom-geraet.test.ts`).

**Nicht gebaut (H4b-3):**

- **Index auf dem Gerät** (Punkt 3 der Beschreibung, zweite Hälfte): laut
  gesperrt. Die Einbettungen laufen über `/api/rag/embed-text`, das kein
  Ticket annimmt (Secretary T1b, geprüft), und wohin der Index einer
  Büro-Library gehört, ist ein Owner-Entscheid (E17, Abschnitt 8). Beim
  Bau gefunden: Das Schreiben des Index über die Leitung gibt es schon (H3,
  `fern-schreiben-index.ts`); es fehlen die Einbettungen und, bei
  „öffentlich“, das Original für die Medienablage der Web-Instanz.
- Cover-Bild erzeugen auf dem Gerät (`/api/text2image/*` ohne Ticket).
- `/api/transformer/chat` und `/text` sind im Format und an der Web-Instanz
  freigegeben, auf dem Gerät ruft sie noch nichts (Fragen stellen bleibt
  gesperrt, H3; Übersetzungen nach dem Publizieren hängen am Index).
- Verbrauch von Audio und Video mit Ticket: Der Status trägt keinen Block
  `usage` (wie bei PDF und Office, siehe „Offen nach H4b-2“).

**Nicht live geprüft (H4b-3):** Gegen Attrappen geprüft: Körper, Kopfzeilen
und Ticket der Vorlage, Weiche je Ausführungsort, Audio als Auftrag mit
Abholen, Prüfer mit echter PGlite. Im Büro zu prüfen: siehe Hand-off.

**Gebaut (H4b-4, 09.12.2026).** Zweig `claude/h4b4-index-geraet`; Index
einer Büro-Library nach E17 (a). Der Index liegt an der Web-Instanz; das
Gerät teilt den Text und rechnet die Einbettungen per Ticket, die Web-Instanz
schreibt Abschnitte und Vektoren ohne Sprachmodell.

- **Route:** `/api/rag/embed-text` als „sofort“ in `TICKET_ROUTEN` und
  `TEXT_ROUTEN` (JSON-Körper). Übergabe des Tickets wie bei den übrigen
  Routen „sofort“ (Kopfzeile `X-Secretary-Ticket`); Secretary T1c baut die
  Annahme parallel. Andere `/api/rag/*`-Routen bekommen kein Ticket.
- **Einbettungen per Ticket** (`einbettung-vom-geraet.ts`, Haken `senden` in
  `embedTextRag`, `embedDocumentWithSecretary`, `embedQuestionWithSecretary`):
  Der Ingest fragt `ausfuehrungsOrt`; auf dem Gerät gehen Abschnitte und
  Dokument-Vektor über `transformerSenderVomGeraet` (gleicher Weg wie die
  Vorlage: eigener Secretary von Hand oder Ticket; gesperrte Optionen werfen
  vor dem Ticket; ohne Schlüssel und Kennungen). Aufteilen in Abschnitte wie
  heute (der Secretary teilt nach `chunk_size`/`chunk_overlap` der Library).
  Ohne Auftrag (kein `jobId`) gibt es kein Ticket: laut.
- **Modell und Dimension** (Punkt 7): Das Gerät vergleicht Modell, gemeldete
  Dimension und die Länge jedes Vektors mit der Library und bricht laut ab
  (`pruefeEinbettungPasst`). Die Web-Instanz prüft dasselbe gegen IHRE
  Library: `index.upsertVectors` und `index.upsertVectorMeta` verlangen
  `modell` und `dimension` (`fern-index-pruefen.ts`); sonst 400.
- **Kein zweiter Schreibweg:** Die Fern-Aufrufe `index.upsertVectors`,
  `index.upsertVectorMeta`, `index.deleteVectorsByFileId` (H3) sind der
  Schreibweg; der Ingest erreicht sie über die dritte Umsetzung des Index.
  `vorberechnete-einbettung.ts` passt nicht: Es liest eine Embedding-Datei
  aus dem Ordner (Aufbau ohne Sprachmodell), es transportiert nichts. Neu ist
  nur `index.statusSpiegeln` (Mitgestalten, in `FERN_AUFRUFE`).
- **Freigabe wie an der Web-Instanz** (Punkt 5): Dort gilt für „intern“: nur
  Text, Metadaten und Vektoren; `docMetaJson.freigabe = intern`; Abschnitte
  tragen `publicationStatus: draft`, Gäste sehen sie weder in der Galerie
  noch im Chat. Das Gerät läuft denselben Ingest. Die Web-Instanz prüft beim
  Meta-Dokument zusätzlich: Mindest-Freigabe der Library eingehalten, bei
  „intern“ keine Adresse in `url`, `attachments_url`, `coverThumbnailUrl`.
  Abschnitte vom Gerät legt sie immer als Entwurf ab; den Status setzt
  `index.statusSpiegeln` aus dem GESPEICHERTEN Meta-Dokument (das Gerät nennt
  nur die Datei und vergleicht). Bricht der Ingest dazwischen ab, bleiben die
  Abschnitte für Gäste unsichtbar.
- **Befund beim Bau, behoben:** Für eine verbundene Library warf
  `setChunkPublicationStatus` auf dem Gerät (keine dritte Umsetzung), und der
  Ingest verschluckte den Fehler; Abschnitte einer internen Datei wären ohne
  Status geblieben, also sichtbar. Ebenso las `getMetaByFileId` nicht über die
  Leitung: Ein Ingest vom Gerät hätte Entwurfs-Status, Übersetzungen und Cover
  des bestehenden Meta-Dokuments verloren. Beides geht jetzt über die
  Web-Instanz (`index.statusSpiegeln`, `index.getByFileIds`). Lehnt die
  Web-Instanz das Meta-Dokument ab, scheitert der Ingest auf dem Gerät laut
  (an der Web-Instanz bleibt er wie bisher eine Warnung).
- **Medien im Ingest** (`ingest-medien-geraet.ts`): Bilder (Medienfelder,
  Twin-Bilder, einzeln freigegebene Bilder interner Dateien) gehen über
  `medien.bildHochladen` an die Web-Instanz, wie in H4b-2. Original-PDF,
  PDF-Anhänge und Untertitel-Texte haben keinen Weg dorthin: Sie werden nicht
  hochgeladen, der Wert bleibt ein Dateiname, und der Ingest meldet die Liste
  in Protokoll und Trace (`geraet_medien_nicht_hochgeladen`).
- **Prüfer** (`geraet-auftrag-pruefen.ts`): Index erlaubt, in jeder
  Kombination, die etwas tut. „Cover-Bild erzeugen“ bleibt gesperrt. Der
  Hinweis der Library nennt „in den Index der Web-Instanz stellen“.
- **Online unverändert:** Ohne verbundene Library bettet der Ingest wie
  vorher ein; Modell-Vergleich und Medien-Weiche greifen nur auf dem Gerät.

**Nicht gebaut (H4b-4):**

- Original und Anhänge (PDF, Text) einer öffentlichen Datei in die
  Medienablage der Web-Instanz: `medien.bildHochladen` nimmt nur Bilder.
  Braucht einen Fern-Aufruf für PDF und Text mit eigenen Grenzen (Größe über
  die Leitung, 15 s).
- Recht: Die Fern-Aufrufe verlangen Mitgestalten. Die Pipeline-Route der
  Web-Instanz (`/api/pipeline/process`) prüft beim Ingest nur, ob die Person
  die Library lesen darf; ein eigenes Recht „Veröffentlichen“ gibt es nicht.
  Die Leitung bleibt bewusst strenger; ob die Web-Route nachzieht, ist eine
  Frage an den Owner.
- `ensureFacetIndexes` hat keine dritte Umsetzung: Auf dem Gerät steht eine
  Warnung im Protokoll; die Indizes der Web-Instanz legt sie selbst an.
- Auffrischung von Nachbarn und Teppich nach dem Ingest läuft auf dem Gerät
  ins Leere (Fehler im Protokoll, „von Hand berechnen“).
- Abgleich, dass Abschnitte und Kapitel vom Gerät zu einem Meta-Dokument der
  gleichen Datei gehören, prüft die Web-Instanz nicht.

**Nicht live geprüft (H4b-4):** Secretary T1c läuft noch nirgends. Gegen
Attrappen geprüft: Ticket für die Route, Sendefunktion, Körper ohne gesperrte
Optionen, Modell- und Dimensionsprüfung beidseits, Freigabe-Regeln,
Entwurf-Zwang und Status-Spiegel, Prüfer mit echter PGlite. Im Büro zu
prüfen: siehe Hand-off.

### F1–F4 — Freigabe einer Datei: intern oder öffentlich (E16, 08.12.2026)

Bisher geht KnowledgeScout davon aus, dass jede Datei veröffentlicht wird:
Bilder gehen schon beim Transkribieren in die Medienablage (öffentliche
Adressen), beim Publizieren auch das Original. Neu sind zwei Fragen getrennt:

1. **Wer gehört zum Kreis?** Das bestimmt die Library mit ihrer Betriebsart
   (Me, We, Us aus `zielbild-betriebsarten`). Persönliches gehört in eine
   eigene Library, nicht hinter einen Schalter an der Datei.
2. **Darf diese Datei den Kreis verlassen?** Das ist die Freigabe je Datei:
   `freigabe: intern | oeffentlich`, dazu einzeln `freigegebene_bilder`.

Regeln (Owner 08.12.2026):

- Die Freigabe gilt je Datei, nicht je Auftrag; Transkribieren,
  Transformieren und Publizieren lesen denselben Wert. Sie steht flach im
  Frontmatter des Shadow Twins.
- Kein leerer Twin: Der Wert ist ein gut sichtbarer Schalter im Dialog, der
  den ersten Twin erzeugt (meist „Transkription starten“), und wird damit
  gespeichert.
- Vorgabe ist „öffentlich“, also das heutige Verhalten mit frühem Hochladen
  der Bilder (Titelbild-Wahl). Fehlt das Feld (Bestand), gilt „öffentlich“;
  das steht so im Contract und in der Oberfläche.
- „Intern“: nichts in die Medienablage außer einzeln freigegebenen Bildern;
  Fragmente über ihre Datei-Kennung ohne Adresse; Transkript mit relativen
  Bildpfaden; Publizieren nur mit Text, Metadaten und Vektoren; der Secretary
  läuft ohne Zwischenspeicher und löscht nach dem Abholen.
- Die Library kann eine Mindest-Freigabe vorgeben; je Datei nur strenger.
  Wird sie erhöht, listet KnowledgeScout lockerere Dateien auf, statt sie
  still zu ändern.
- Wechsel öffentlich → intern löscht in der Medienablage, nach Rückfrage mit
  dem Hinweis, dass öffentliche Adressen schon kopiert sein können.

Wellen: **F1** Feld, Schalter, Mindest-Freigabe der Library; **F2**
Extrahieren ohne Medienablage bei „intern“ (heute entstehen Fragmente nur
über den Upload, `uploadBinaryFragment`); **F3** Transformation und Ingest
lesen die Freigabe, Freigabe einzelner Bilder; **F4** Wechsel der Stufe.
Mitzuziehen: `docs/contracts/media-lifecycle.md`, Twin-Datei-Contract,
Library-Datei-Format, und der Medien-Aufbau aus Stufe 2 (`aufbau-medien*`)
darf Kopien interner Dateien nicht hochladen.

**Gebaut (F1, 08.12.2026).** Zweig `claude/f1-freigabe-90135b`.

- **Regeln an einer Stelle:** `src/lib/freigabe/freigabe.ts` — Werte,
  Vorgabe `oeffentlich`, Bestandsregel `freigabeDerDatei` (Feld fehlt =
  öffentlich, unbekannt = Fehler), Mindest-Freigabe der Library
  (`mindestFreigabeDerLibrary`, je Datei nur strenger), Sperre
  `INTERN_GEBAUT`. Prüfungen beim Start und beim Speichern
  (`freigabeFuerAuftrag`, `pruefeMindestFreigabeAenderung`):
  `freigabe-auftrag.ts`. Lesen aus dem Twin und Liste lockererer Dateien:
  `freigabe-twin.ts`.
- **Ort:** `freigabe:` flach im Frontmatter des Transkripts und der
  Transformation (Twin-Datei-Contract §3.2c); bei Bildern und Markdown-Quellen
  in der Transformation, weil es dort kein Transkript gibt.
- **Dialog:** Abschnitt „Freigabe der Datei“ oben in „Aufbereiten &
  Publizieren“ (`pipeline-sheet/freigabe-abschnitt.tsx`). Ohne Twin eine
  Auswahl, Vorauswahl = Mindest-Freigabe; mit Twin nur der Wert und ein
  Hinweis, bei fehlendem Feld „nicht gesetzt, gilt als öffentlich“. Leseroute
  `GET /api/library/[id]/freigabe?sourceId=`.
- **Server:** `/api/pipeline/process` entscheidet je Datei
  (`freigabe-start.ts`): Wert des bestehenden Twins (ein anderer Wunsch wird
  abgewiesen, Wechsel = F4), sonst Wunsch oder Mindest-Freigabe; lockerer als
  die Mindest-Freigabe, „intern“ (bis F3, siehe unten) und unbekannte Werte
  werden abgewiesen. Der Wert geht als `parameters.freigabe` durch die Pipeline;
  der Twin-Kern-Stempel schreibt ihn (Transkript im Extract-Only- und im
  Callback-Weg, Transformation über `saveMarkdown`), der Bild-Weg in seine
  Transformation.
- **Library:** `config.mindestFreigabe` (Typ, Client-Steckbrief, Einstellungen
  unter Erweitert · Extraktion). PATCH/PUT der Library prüfen den Wert,
  `library.json` weist einen unbekannten beim Lesen ab (neuer Schlüssel in
  `config`, Formatversion bleibt 1). Ist die Mindest-Freigabe strenger als
  die Vorgabe, zeigt die Seite auf Knopfdruck die lockereren Dateien
  (`GET /api/library/[id]/freigabe/lockerer`), ohne etwas zu ändern.
- **„Intern“ vor F3: gesperrt** statt „wählbar mit Hinweis“. Grund: Der
  Contract sagt, „intern“ gibt es erst, wenn die Verarbeitung es einhält.
  Wäre der Wert wählbar, stünde `freigabe: intern` an Dateien, deren Bilder
  trotzdem in der Medienablage liegen; F4 müsste diesen Widerspruch später
  erkennen und aufräumen. Gesperrt entsteht er nie. Dasselbe gilt für die
  Mindest-Freigabe der Library: Stünde sie auf „intern“, ließe sich keine
  Datei verarbeiten. **F3** setzt `INTERN_GEBAUT` auf `true` (geändert mit
  F2: Nach F2 hält erst das Extrahieren Bilder heraus, Transformation, Cover,
  Original und Ingest gehen noch in die Medienablage); Dialog, Einstellungen
  und Server lesen denselben Schalter.

**Nicht gebaut (F1):**

- Brücke: kein Parameter `freigabe` an `transformation_starten` oder
  `quelle_erschliessen`. Vor F2 gibt es nur „öffentlich“, und Aufträge ohne
  Wert folgen der Bestandsregel; mit F2 nötig. *(Mit F2 gebaut.)*
- Wege außerhalb von `/api/pipeline/process` (Brücke, Erfassungs-Wizard,
  `process-audio/job` u. a., Untertitel) schreiben kein Feld; ein neu
  erzeugtes Transkript auf diesen Wegen verliert ein vorhandenes. Vor F2
  gleichwertig (fehlt = öffentlich); F2 muss dort den Wert des bestehenden
  Twins übernehmen. *(Mit F2 gebaut.)*
- Der Stapel-Dialog (PDF-Stapel) hat keinen Schalter; er bekommt die
  Mindest-Freigabe der Library. *(Seit F2: bei bestehendem Twin dessen Wert,
  entschieden in der Start-Route.)*
- Extract-Only mit Ablage im Dateisystem: Die Kopie neben der Quelle
  (`writeArtifact` in `extract-only.ts`) war schon vorher ohne Stempel; das
  Feld steht dann nur im Twin in der Datenbank und in dessen Spiegel.
  *(Mit F2 gebaut: Die Kopie trägt den Stempel samt Freigabe.)*
- Die Liste lockererer Dateien liest alle Twins der Library; sie ist vor F2
  nur in Tests erreichbar, weil die Mindest-Freigabe „intern“ gesperrt ist.

**Gebaut (F2, 08.12.2026).** Zweig `claude/f2-freigabe-4c3a23` (auf F1).

- **Interner Ort ist der Twin-Ordner.** Seit ADR 0015 schreibt jede Library
  ihre Twins als Dateien (`persistToFilesystem` ist Pflicht), und die
  Bild-Phase der Extraktion legt Bilder und Seitenbilder dort ab. Bei
  „intern“ registriert KnowledgeScout sie als Fragmente mit Datei-Kennung
  (`fileId`) und ohne Adresse; das Transkript bekommt relative Pfade
  `_Quelle.pdf/img-0.jpeg` (`src/lib/freigabe/interne-bilder.ts`,
  `shadow-twin/media-persistence-intern.ts`). Gibt es keinen Twin-Ordner
  (kein Provider, nur ZIP-Archive für den Direkt-Upload), werden die Bilder
  nicht abgelegt und das steht laut im Job-Log
  (`media_persist_intern_ohne_ort`) und im Datei-Log.
- **Schreibstellen:** `persistOcrImages` (Pflichtfeld `freigabe`, Weiche vor
  ImageProcessor und ZIP-Upload); `persistShadowTwinToMongo` (relative Pfade,
  Fragmente mit `fileId`, Stempel); `reconstructPageImages` (Seitenbilder aus
  dem Twin-Ordner, Extraktion und Sync-Engine: registrieren statt
  spiegeln); Wächter in `ShadowTwinService.uploadBinaryFragment` für alle
  übrigen Aufrufer (Upload-Route, Cover, Wizard): Er wirft `FreigabeFehler`.
  Der Mongo-Store reicht `fileId` jetzt durch.
- **Eine Regel für alle Wege:** `freigabeDerQuelle` (`freigabe-start.ts`)
  nutzt `freigabenFuerStart`: Wert des bestehenden Twins, sonst Wunsch,
  sonst Mindest-Freigabe. Die Start-Route `/api/external/jobs/[jobId]/start`
  entscheidet für Aufträge ohne Wert (Wizard, `process-audio/job` und die
  anderen Secretary-Routen, Stapel) und speichert ihn am Auftrag
  (`freigabe-am-auftrag.ts`, Trace `freigabe_entschieden`); bei unlesbarem
  Wert scheitert der Auftrag (`freigabe_ungueltig`). Text-Aufträge ohne
  Start-Route und Wege ohne Auftrag (Untertitel, Speichern eines Twins)
  entscheidet der Writer mit derselben Regel. Die Extract-Only-Kopie im
  Twin-Ordner trägt den Stempel.
- **Brücke 2.116.0:** optionaler Parameter `freigabe` an
  `quelle_erschliessen` und `transformation_starten`
  (`mcp/bruecke-freigabe.ts`), Antwortfeld `jobs[].freigabe`; die Job-Bauer
  geben ihn als `parameters.freigabe` mit (`external-jobs/job-freigabe.ts`).
- **Medien-Aufbau:** Der Schritt `medien` von `bibliothek_aus_verzeichnis`
  lädt Kopien interner Dateien nicht hoch (Zeilenstand `nicht-freigegeben`).
  Den Besitzer erkennt er am Pfad `books|sessions/<Kennung>/…`, die Freigabe
  aus den Twins dieser Instanz (`library/medien/freigabe-der-kopien.ts`).
  Kennt die Instanz keinen Twin (frisch, vor dem Schritt `twins`), lädt er
  nach der Bestandsregel und zählt das in `ohneBekannteFreigabe`.
  `medien-nachziehen` legt nur Website-Bilder ab und bleibt unverändert.
- **`INTERN_GEBAUT` bleibt `false`;** getestet wird der F2-Weg direkt mit
  Aufträgen `parameters.freigabe: 'intern'` und internen Twins in Unit-Tests.

**Nicht gebaut (F2):**

- Transformation und Ingest lesen die Freigabe noch nicht (F3): Cover-Bild
  der Transformation (`uploadCoverImageAndPatchFrontmatter`) und Uploads des
  Wizards laufen bei einer internen Datei in den Wächter und scheitern mit
  Klartext; der Ingest lädt Bilder über seinen ImageProcessor, das Original
  geht beim Publizieren in die Medienablage. *(Mit F3 gebaut.)*
- Einzeln freigegebene Bilder (`freigegebene_bilder`, F3). *(Mit F3 gebaut.)*
- Secretary ohne Zwischenspeicher bei „intern“ (F3). *(Mit F3 gebaut,
  `useCache: false`; Löschen nach dem Abholen ist T1.)*
- Fragmente nur mit `fileId` in der Oberfläche (Bildanzeige über
  `/api/storage/streaming-url`) sind nicht live geprüft; bei „intern“ gibt
  es sie erst, wenn F3 den Wert freigibt.
- Sammeldateien: Ihre Freigabe ist die der Sammeldatei selbst, nicht die
  strengste ihrer Quellen (Frage an den Owner).
- Medien-Aufbau auf einer frischen Instanz prüft Kopien erst nach dem Schritt
  `twins`; Kopien einer Datei, die von öffentlich auf intern wechselt,
  räumt F4 auf. *(Mit F4: Nach dem Wechsel liest der Medien-Aufbau „intern“
  und lädt die Kopien nicht mehr hoch; im Library-Ordner bleiben sie liegen,
  dort sind sie im Kreis.)*

**Gebaut (F3, 08.12.2026).** Zweig `claude/f3-freigabe-transformation`
(auf F1 und F2).

- **Owner-Punkte aus E16, nach Empfehlung entschieden:**
  (1) Interne Dateien einer öffentlichen Library erscheinen **nicht** in der
  Galerie für Besucher. Sie verhalten sich für alle, die keine Entwürfe
  sehen, wie Entwürfe: nicht in Galerie, Facetten, `doc-meta`,
  `doc-by-slug`, `by-fileids` und Chat (`publicationVisibilityFilter` mit
  `docMetaJson.freigabe ≠ intern`; Chunk-Spiegel `publicationStatus` =
  `draft`, auch nach dem Publizieren). Sehen darf sie
  der Kreis der Library (Owner, Mitglieder, freigegebene Leser — wer Entwürfe sieht, `canSeeDrafts`).
  (2) **Kein Bild** in der Galerie bei „intern“: kein erzeugtes Cover, keine
  Adresse aus dem Twin-Ordner. Einzige Ausnahme ist ein Cover, dessen Bild
  einzeln freigegeben ist.
- **Eine Regel für Wächter und Ingest:** `medienFreigabeDerQuelle`
  (`freigabe-start.ts`) liefert Freigabe und einzeln freigegebene Bilder;
  `freigegebene_bilder` ist flach im Frontmatter, eine Liste von
  Dateinamen, Vereinigung über die Twins einer Datei
  (`freigabe/freigegebene-bilder.ts`, Twin-Datei-Contract §3.2c). Der
  Wächter in `ShadowTwinService.uploadBinaryFragment` bleibt die letzte
  Sperre und lässt nur freigegebene Bilder durch.
- **Transformation:** kein erzeugtes Cover bei „intern“
  (`external-jobs/cover-freigabe.ts`, Trace `cover_image_freigabe_gesperrt`);
  die Transformation läuft weiter.
- **Ingest und Publizieren:** Bei „intern“ laufen die drei Upload-Wege
  (Folienbilder; Cover, Anhänge, Medienfelder, Textbilder; Original-PDF)
  nicht. `publiziereInterneMedien` (`ingestion/interne-medien.ts`) lädt nur
  freigegebene Bilder, die Lesersicht oder Text verwenden, aus dem
  Twin-Ordner hoch; Adressen eines früheren Laufs verlassen die Lesersicht,
  laut im Log. Bei „intern“ trägt `docMetaJson.freigabe` den Wert.
- **Online-Verhalten unverändert (Owner 08.12.2026):** Bei „öffentlich“ und
  ohne Feld laufen dieselben Uploads mit denselben Adressen wie vor F3;
  Regressionstests in `chat/ingestion-freigabe-regression.test.ts`,
  `external-jobs/cover-freigabe.test.ts` und
  `shadow-twin/upload-binary-fragment-intern.test.ts`.
- **Secretary:** interne Aufträge mit `useCache: false` (Start-Route,
  Trace `freigabe_ohne_zwischenspeicher`).
- **Freigeschaltet:** `INTERN_GEBAUT = true`; Dialog, Einstellungen, Server
  und Brücke bieten „intern“ an. Brücke 2.117.0: `freigabe: intern` wird
  angenommen, `dokument_felder_setzen` weist das Feld `freigabe` ab (Wechsel
  ist F4) und setzt `freigegebene_bilder` über `listen`.
- **Nachgezogen:** `media-lifecycle` (Abschnitt „Seit Welle F3“),
  Twin-Datei-Contract §3.2c, Library-Datei-Format §8.

**Nicht gebaut (F3):**

- Keine Oberfläche für `freigegebene_bilder` (etwa ein Haken im Reiter
  „Medien“); gesetzt wird das Feld von Hand oder mit
  `dokument_felder_setzen`, wirksam mit dem nächsten Ingest.
- Kein Vorschaubild zu einem freigegebenen Cover: `coverThumbnailUrl` bleibt
  leer. Ein Cover von Hand hochladen (`upload-cover-image`) geht bei
  „intern“ nur, wenn der Dateiname freigegeben ist; das Vorschaubild
  scheitert am Wächter und wird als Warnung protokolliert.
- Der Kreis für interne Dateien ist „wer Entwürfe sieht“ (`canSeeDrafts`:
  Owner, Mitglieder jeder Rolle, freigegebene Leser). Eine feinere Stufe
  „Entwurf nur für Owner und Moderation, intern für alle Mitglieder“ gibt es
  nicht; beide Regeln teilen dieselbe Prüfung.
- Medien-Aufbau: Kopien freigegebener Bilder tragen Hash-Namen und bleiben
  als `nicht-freigegeben` im Ordner; der nächste Ingest lädt sie aus dem
  Twin-Ordner neu hoch.
- Adressen eines früheren öffentlichen Laufs: Die Lesersicht verliert sie,
  die Dateien in der Medienablage bleiben bis F4. Absolute Bildadressen im
  Text einer internen Datei schreibt F3 nicht um. *(Mit F4 gebaut: Der
  Wechsel löscht die Dateien und nimmt ihre Adressen aus Twins und
  Lesersicht.)*
- Bestand mit lockererer Freigabe als die Mindest-Freigabe der Library
  bleibt, wie er ist (Regel aus F1), auch beim Ingest.
- Sammeldateien (Frage aus F2) und der Stapel-Dialog (F1) unverändert.

**Gebaut (F4, 08.12.2026).** Zweig `claude/f4-freigabe-wechsel`.

- **Eigener Weg, eine Stelle:** `wechsleFreigabe`
  (`src/lib/freigabe/freigabe-wechsel-ablauf.ts`) für Dialog, Server-Route
  `POST /api/library/[id]/freigabe/wechsel` und Brücke 2.118.0
  `freigabe_wechseln`; Recht Mitgestalten (`isCoCreatorOrOwner`). Regeln rein
  in `freigabe-wechsel.ts`: kein Twin = nichts zu wechseln; je Datei nur
  strenger als die Mindest-Freigabe; öffentlich → öffentlich ist ein Fehler;
  intern → intern räumt Reste auf. Ein neuer Auftrag wechselt nie
  (Fehlertext verweist auf den Weg), `dokument_felder_setzen` sperrt das Feld
  weiter.
- **Öffentlich → intern** nur nach Rückfrage (`RUECKFRAGE_ZU_INTERN`, Server
  409 ohne `bestaetigt: true`). Reihenfolge: Medienablage planen
  (`freigabe-wechsel-ablage.ts`: alles unter `{library}/{books|sessions}/{quelle}/`,
  einzeln freigegebene Bilder behalten, Pfad aus dem Hash des Bildes im
  Twin-Ordner) → Twins (`freigabe-wechsel-twins.ts`: Wert in Transkript und
  alle Transformationen, tote Adressen aus Frontmatter und Fragmenten,
  Drift-Guard vor dem ersten Schreiben) → Lesersicht
  (`freigabe-wechsel-lesersicht.ts`: Adressen sofort heraus,
  `docMetaJson.freigabe`, Chunks als Entwurf, Ingest-Auftrag aus der jüngsten
  Transformation) → löschen, je Datei, Fehler im Ergebnis.
- **Intern → öffentlich:** Twins auf „öffentlich“, Ingest-Auftrag lädt nach;
  bis dahin bleibt die Lesersicht intern (für Besucher verborgen). Ohne
  Transformation nennt das Ergebnis den nächsten Schritt; ohne Cover den
  Hinweis auf eine neue Transformation.
- **Dialog:** Knopf „Auf ‚Intern‘ stellen“ bzw. „Auf ‚Öffentlich‘ stellen“ im
  Abschnitt „Freigabe der Datei“ (`pipeline-sheet/freigabe-wechsel-knopf.tsx`)
  mit Rückfrage; bei Mindest-Freigabe „intern“ kein Weg zurück, mit
  Begründung. Das Ergebnis (gelöscht, behalten, Auftrag, Hinweise) steht
  danach im Abschnitt.
- **Online-Verhalten unverändert:** Dateien mit „öffentlich“ oder ohne Feld,
  deren Freigabe niemand wechselt, laufen durch keinen neuen Code-Pfad.
- **Nachgezogen:** `media-lifecycle` (Abschnitt „Seit Welle F4“),
  Twin-Datei-Contract §3.2c.

**Nicht gebaut (F4):**

- Die Ordner der Medienablage tragen die bereinigte Kennung der Quelle
  (`sanitizeLibraryId`, nicht umkehrbar). Teilen sich zwei Quellen dieselbe
  bereinigte Kennung, löscht der Wechsel auch Dateien der anderen; das gilt
  ebenso für das Löschen einer Datei (`deleteImagesForOwner`). Nicht
  geprüft, weil es dafür keine Abfrage ohne Vollscan der Twins gibt.
- Bricht der Wechsel nach dem ersten Twin ab (Datenbankfehler), stehen zwei
  Werte an der Datei; jede Verarbeitung scheitert dann laut am Widerspruch.
  Der Drift-Guard läuft vorher für alle Twins, es gibt aber keine
  Wiederherstellung.
- Zwischen dem Sofort-Schritt der Lesersicht und dem Ende des
  Ingest-Auftrags kann `docMetaJson.markdown` noch Bildadressen enthalten;
  sichtbar nur für den Kreis, nicht für Besucher.
- Kopien in `.knowledgescout/medien/` werden nicht gelöscht (siehe F2).
- Der Stapel (mehrere Dateien) wechselt nicht; je Datei ein Aufruf. Die
  Liste lockererer Dateien in den Einstellungen hat keinen Knopf.
- Sammeldateien: Der Wechsel gilt der Sammeldatei, nicht ihren Quellen.
- Nicht live geprüft (Azure, echte Library, Ingest-Auftrag).

### H6 — Brücke über das Gerät (E22, geplant 11.12.2026)

Die MCP-Brücke der Web-Instanz leitet Werkzeug-Aufrufe für eine Büro-Library
(Speichertyp `helfer`) an ein verbundenes Gerät derselben Person weiter; das
Gerät führt sie im eigenen Prozess aus und antwortet mit `ausgefuehrtAuf`.
Ein Connector, die Weiche folgt aus der Library. Zweck: H3b, H4b, T2 und
F1–F4 über die Brücke prüfbar machen. Eigener Plan:
[`bruecke-ueber-das-geraet`](bruecke-ueber-das-geraet.plan.md).

**Gebaut (H6a, 11.12.2026).** Zweig `claude/h6-bruecke-ueber-das-geraet`.
Warteschlange, Abholen und Antworten (E22, Nachtrag ADR 0008), Weiche in der
Brücke, Abholer mit In-Memory-MCP, `ausgefuehrtAuf`, Geräte in `bruecke_info`;
auf dem Gerät laufen die lesenden Speicher-Werkzeuge. Schreibende Werkzeuge
und Aufträge folgen mit H6b. Einzelheiten im Plan, §9. Nicht live geprüft.

**Gebaut (H6b, 11.12.2026).** Zweig `claude/h6b-bruecke-schreiben-auftraege`.
Schreibende Speicher-Werkzeuge, `quelle_erschliessen`, `job_status` (mit
`libraryId`), `job_liste`, `job_abbrechen` über das Gerät; Recht je Werkzeug
vor dem Weiterleiten; Protokoll an der Web-Instanz. Plan §10. Nicht live
geprüft.

**Gebaut (H6c, 11.12.2026).** Zweig `claude/h6c-transformation-geraet`.
`transformation_starten` über den Auftragsbauer des Dialogs (aus der Route
nach `src/lib/pipeline/pipeline-auftrag.ts`), dazu `artefakt_lesen`,
`twins_pruefen`, `index_aktualisieren` über das Gerät. Plan §11. Nicht live
geprüft.

### Leicht bleiben (aus der Ladezeiten-Analyse, 07.12.2026)

Owner-Ziel: Auch mit fünf Betriebsarten bleibt die Anwendung leicht und lädt
keine Funktionen, die an dieser Stelle keinen Sinn ergeben. Grundlage ist
[`ladezeiten-und-nachladen`](../../analysis/ladezeiten-und-nachladen.md)
(§9 Regeln, §10 Wellen, §13 Messung nach L1 und L3). Regeln für jede weitere
Welle der Stufe 3:

1. **Treiber-Code erreicht nie den Browser.** Datenbank-, Speicher-, Medien-
   und Verbindungs-Code nur auf dem Server, mit `server-only`. Heute verletzt:
   Die Speicher-Fabrik liegt im Browser-Code und zieht Treiber als
   nachladbare Teile mit.
2. **Was nur eine Betriebsart braucht, lädt nur sie** (Anmeldung, Speicher-
   Anbieter, Auftrags-Panel, Verbindung).
3. **Die Betriebsart entscheidet der Server**, nicht der Browser nach dem
   Laden.
4. **Die Schale hat ein geprüftes Gewicht:** Ein Test liest nach dem Build
   die Größe des Grundstocks und schlägt bei Überschreitung an.
5. **Keine Sammel-Einstiege in der Schale.**
6. **Der Start der Datenbank liegt nie vor dem ersten Bild.** O3 spielte die
   Migrationen vor dem ersten Fenster ein; seit L7 kommen sie nach dem
   Startfenster.

Zwei Wellen daraus gehören hierher:

- **L6 Server-Code aus dem Browser-Bündel:** Speicher-Fabrik in Browser- und
  Server-Teil trennen, `server-only` an Treibern und Repositories,
  Sonderregeln in `next.config.js` streichen, Gewichts-Test (Regel 4). Vor
  H2, weil H2 eine dritte Umsetzung „über die Web-Instanz“ hinzufügt.
  **Gebaut (07.12.2026):** Die Fabrik (`src/lib/storage/storage-factory.ts`)
  lädt keinen Treiber mehr; die Treiber stehen in
  `storage-factory-server.ts`, Server-Code holt die Fabrik über
  `getServerStorageFactory()`. `server-only` an 181 Dateien (Repositories,
  `src/lib/db` außer `datenort.ts` und Schema, `src/lib/verbindung`,
  `src/lib/storage-connections`, Speicher-Treiber, Medienablagen,
  `mongodb-service`, `LibraryService`); `tsconfig.json` lässt es für Skripte
  auf die leere Fassung zeigen. Die Treiber-Ausnahmen in `next.config.js`
  sind gestrichen. Gewichts-Test `tests/unit/schale/schale-gewicht.test.ts`:
  Grundstock höchstens 1.060 KB (gemessen 1.006 KB), keine Browser-Datei mit
  Treiber-Code (vorher vier, 500 KB). Messung in der Analyse, §13 „Nach L6“.
  Für H2 heißt das: Eine dritte Umsetzung, die Browser-Code erreicht, bricht
  den Build.
- **L7 Desktop-Start:** Fenster sofort mit Startbildschirm, Migrationen und
  Datenbank danach mit klarer Meldung; Anmelde-Bibliothek nicht im Bündel,
  wenn ohne Anmeldung gestartet wird.
  **Gebaut (L7, 08.12.2026):**
  - **Startfenster zuerst** (`electron/start-fenster.js`, `.html`, Preload):
    erscheint nach `app.ready`, bevor irgendetwas die Datenbank berührt.
    Danach laufen in fester Reihenfolge (`electron/start-ablauf.js`):
    Einstellungen prüfen, Migrationen einspielen, Next.js-Handler anlegen
    (startet den Worker), Hauptfenster laden. Jeder Schritt steht im
    Startfenster, dazu die vergangene Zeit; ab 20 Sekunden ein Hinweis, dass
    der erste Start nach einem Update länger dauern kann. Das Hauptfenster
    erscheint erst mit seinem ersten Bild, dann schließt das Startfenster.
    Das Protokoll hält die Dauer jedes Schritts fest.
  - **Klare Meldung statt leerem Fenster:** Scheitert ein Schritt, bleibt das
    Startfenster offen und zeigt Titel, Grund, Ort des Protokolls und die
    Knöpfe „Protokoll öffnen“ und „Beenden“. Das gilt auch, wenn die erste
    Seite nicht lädt (vorher wurde das leere Hauptfenster gezeigt). Nur wenn
    schon das Startfenster nicht erscheint, bleibt der Dialog von O3.
  - **Clerk nicht im Bündel:** Mit `KS_AUTH_MODE=lokal` gebaut (Workflow
    `electron-build`), zeigen `@clerk/nextjs` und `@clerk/nextjs/server` auf
    Ersatzmodule (`src/lib/auth/ohne-clerk/`), die laut scheitern; im Modus
    `lokal` ruft die Anmelde-Schicht sie nie auf. Ohne Wert oder mit `clerk`
    bleibt alles wie bisher. Startet ein Bündel ohne Clerk im Modus `clerk`,
    weist `getAuthMode()` jede Anfrage mit Klartext ab (`KS_AUTH_BUENDEL`).
    Die Middleware gleicht Pfade jetzt selbst ab (`route-matcher.ts`, im Test
    gegen Clerk verglichen); `text-fassungen` holte Clerk direkt und geht nun
    über die Anmelde-Schicht.
  - **Tests:** `start-ablauf`, `start-fenster` (Electron), `ohne-clerk` und
    `route-matcher` (Anmeldung) ohne Build; nach einem Build prüft
    `tests/unit/schale/ohne-clerk-buendel.test.ts`, dass in einem Build ohne
    Clerk keine Browser- und keine Server-Datei Clerk enthält.
  - **Nicht am Gerät geprüft:** Startfenster, Fehleranzeige und die Zeiten
    bis zum ersten Bild auf Windows (siehe Hand-off der PR).

## 7. Reihenfolge und Umfang

| Welle | Hängt an | Umfang | Modell |
|---|---|---|---|
| O0 Probe | — | 1 Sitzung, kein Produktcode | Opus |
| O1 Anmeldung | — | Schicht ~300 Zeilen, Codemod ~230 Dateien in Bereichs-Commits | Sonnet |
| O2 Medienablage | — | mittel | Sonnet |
| P0–P6 | O0 (Treiberwahl) | 6–10 Wellen laut Analyse | je Welle |
| O3 Desktop lokal | P6, O1, O2 | 1–2 Wellen | Opus |
| O4 Mit einer Web-Instanz verbinden | O3 | 1 Welle (gebaut 07.12.2026) | Opus |
| L6 Server-Code aus dem Browser-Bündel | — | 1 Welle, vor H2 (gebaut 07.12.2026) | Opus |
| H2 Verbundene Library lesen und öffnen | O4, L6 | 1 Welle (gebaut 07.12.2026) | Opus |
| H3 Verbundene Library schreiben | H2 | 1 Welle (gebaut 07.12.2026) | Opus |
| H3b Dateien bei den Helfern, Pfad je Rechner | H3 (Z2-Messung am Ende, E12) | 1 Welle (gebaut 08.12.2026, nicht live geprüft) | Opus |
| H4 Aufträge über die Web-Instanz | H3 | 1 Welle (gebaut 08.12.2026) | Opus |
| T1 Secretary nimmt Tickets an (Secretary-Repo) | E10 | 3 Wellen (T1 und T1b gemergt, Secretary #61, #62; T1c `/api/rag/embed-text` in Arbeit, E17 a) | Opus |
| T2 Tickets ausstellen, Secretary vom Gerät rufen | T1, H4 | 1 Welle (gebaut 08.12.2026, nicht live geprüft) | Opus |
| F1 Freigabe je Datei: Feld, Schalter, Mindest-Freigabe | E16 | 1 Welle (gebaut 08.12.2026, „intern“ bis F3 gesperrt) | Opus |
| F2 Extrahieren ohne Medienablage bei „intern“ | F1 | 1 Welle (gebaut 08.12.2026) | Opus |
| F3 Transformation und Ingest lesen die Freigabe | F1, F2 | 1 Welle (gebaut 08.12.2026, „intern“ wählbar) | Opus |
| F4 Wechsel der Freigabe (Löschen in der Medienablage) | F3 | 1 Welle (gebaut 08.12.2026, nicht live geprüft) | Opus |
| H4b Aufträge auf dem Gerät (Pool je Rechner, Secretary) | H4, T2, F1, H3b | 4 Wellen (H4b-1 gemergt #607: Audio/Video; H4b-2 gemergt #609: PDF/Office, Bilder, Panel; H4b-3 gemergt #610: Transformation, Audio/Video mit Ticket als Auftrag; H4b-4 gebaut 09.12.2026: Index an der Web-Instanz nach E17 a, braucht Secretary T1c) | Opus |
| L7 Desktop-Start ohne Warten | O3 | 1 Welle (gebaut 08.12.2026) | Opus |
| H6 Brücke über das Gerät (Plan `bruecke-ueber-das-geraet`) | H3b, H4b, E22 | 1 Welle, notfalls H6a/H6b (geplant 11.12.2026) | Opus |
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
| E4 | „Verbunden“ heißt: (a) wie heute direkt Clerk und Datenbank des Servers, mit Zugangsdaten auf dem Gerät, oder (b) das Fenster zeigt die Server-Instanz, die Anmeldung läuft normal über Clerk? | **entschieden 07.12.2026: (c)** — die App bleibt lokal und verbindet sich als Helfer: einmal im Fenster der Web-Instanz anmelden, danach ein eigener Geräte-Schlüssel; nur Datenbank-Aufrufe gehen an die Web-Instanz (Weg ii, Zielbild `zielbild-betriebsarten` §3). (a) und (b) entfallen. |
| E5 | Abgleich lokaler Daten mit einem Server? | nicht jetzt; Vorrat |
| E6 | Embedding-Dimension (Entscheid 1 der Analyse) | 1024 für neue Libraries; entlastet den Desktop |
| E7 | Bis O3: Soll die App schon jetzt ohne Einrichtungsfenster starten und die Server-Instanz zeigen, mit der lokalen Instanz nur nach Einrichtung unter Einstellungen? | ja, als kleiner Zwischenschritt |
| E8 | Einordnung in `STAND.md`: eigenes Vorhaben, Umzug der Datenhaltung eingeschlossen | ja |
| E9 | Hauptversion: PostgreSQL 18 (Server) mit PGlite 0.5.x, oder 19 mit PGlite 0.6.x? (Probe, Abschnitt 9) | **entschieden: 18** (Owner 05.12.2026): Server PostgreSQL 18 (Image `pgvector/pgvector:0.8.7-pg18-bookworm`), Gerät PGlite 0.5.17 (PostgreSQL 18.7) mit `@electric-sql/pglite-pgvector` 0.0.18, Versionen fest gepinnt. Grund: 19.0 ist erst seit 19.11.2026 draußen, ohne Fehlerbehebungs-Version. Vor P7 und O3 neu prüfen (Todo `e9-hauptversion-pruefen`); bis dahin ist ein Wechsel ohne Datenübernahme möglich. |

| E10 | (Q2, 07.12.2026) Secretary im Büro-Modus: wer ruft ihn, mit wessen Zugang? Hängt daran: Fragen stellen in einer verbundenen Library (H3 gesperrt), Aufträge, die das Gerät selbst ausführt (H4b). Optionen siehe unter der Tabelle. | **entschieden 08.12.2026: (b)** Tickets der Web-Instanz; kein Secretary-Zugang auf Geräten. Der Secretary nimmt Tickets noch nicht an (geprüft), daher Welle T1 im Secretary-Repo, dann T2 (Abschnitt 6) |
| E11 | (Q3, 07.12.2026) Öffentliche Galerie einer Büro-Library: zeigt die Web-Instanz sie, obwohl sie die Dateien nicht hat? Dazu (08.12.2026): Wo liegt der Text einer Büro-Library? In der gemeinsamen Datenbank an der Web-Instanz oder nur auf den Geräten? Das ist eine Frage der Betriebsart, nicht der Freigabe einer Datei (E16) | offen; Owner klärt mit dem Team |
| E12 | (Z2, 07.12.2026) Dateikennungen zwischen Rechnern auf einem NAS messen; danach entscheiden, ob die Kennung so bleibt oder aus dem Pfad entsteht. Hängt daran: H3b. | **bauen mit Prüfung, Messung am Ende** (Owner 08.12.2026): H3b nutzt die heutige Kennung, die Kennungsprüfung beim Öffnen sperrt jeden Rechner, der abweicht; der Owner misst am Ende im Büro. Weicht die Kennung ab, folgt eine eigene Welle mit einer Kennung aus dem Pfad relativ zum Library-Ordner (§6 H3b). Befund beim Bau: Das Archiv vergibt schon heute die Pfad-Kennung (Base64 des relativen Pfads); geprüft wird sie |
| E13 | (Z3, 07.12.2026) Wie zeigt die App, dass eine Library „nur lokal“ bei bestehender Verbindung nichts sendet? | offen |
| E14 | (Befund H3, 07.12.2026) `isCoCreatorOrOwner` lässt jede Person durch, die die Library lesen darf; Routen der Web-Instanz für Sterne, Kommentare, Einreichungen und Medien (24 Stellen) stehen damit auch Leserinnen offen. Die Fern-Route prüft schon enger. Soll die Web-Instanz gleichziehen? | **geschlossen 07.12.2026** (Zweig `claude/e14-rechteluecke-8ddd0b`): `isCoCreatorOrOwner` = Besitz (`isOwner`) oder aktive Rolle `co-creator` über `geteilterZugang` (SQL: nur Besitz; verbundene Library: Web-Instanz prüft); `isLibraryOwner` = echter Besitz. Chat-Loader und `getServerProvider` meinten Lesen und prüfen jetzt ausdrücklich `getLibrary` (Verhalten unverändert). Aufrufer-Tabelle im Commit. |
| E15 | (Befund E14, 07.12.2026) `isModeratorOrOwner` hat denselben Fehler: Der Owner-Teil fragt `getLibrary`, also darf jede lesende Person z. B. Dokumente aus dem Index löschen und publizieren (`docs/delete`, `docs/publish`, ~23 Stellen). Co-Creators kommen heute nur über diesen Fehler durch. Welche Rollen je Stelle (Moderation: Zugriffsanfragen; Mitgestalten: Publizieren, Löschen)? | eigene Welle wie E14: je Stelle Moderation oder Mitgestalten, dann `getLibrary` als Owner-Prüfung entfernen |
| E16 | (08.12.2026) Wozu wird eine Datei verarbeitet? Bisher gilt alles als „wird veröffentlicht“, Bilder und Original gehen in die öffentliche Medienablage. | **entschieden 08.12.2026:** Freigabe je Datei `intern` oder `oeffentlich` (Vorgabe), Schalter im Dialog des ersten Twins, Mindest-Freigabe je Library; der Kreis (Me, We, Us) kommt von der Library. Wellen F1–F4 (Abschnitt 6). Ort des Feldes: Transkript, dazu die Transformation (F1, F2 und F3 gebaut 08.12.2026; „intern“ wählbar seit F3). Nach Empfehlung entschieden mit F3: interne Dateien einer öffentlichen Library erscheinen nicht in der Galerie für Besucher (nur der Kreis der Library, wie Entwürfe); kein Bild in der Galerie bei „intern“ außer einem einzeln freigegebenen Cover |
| E17 | (Befund H4b-3, 09.12.2026) Index einer Büro-Library: Wo entstehen die Einbettungen, und wohin gehört der Index? Der Secretary nahm für `/api/rag/embed-text` kein Ticket an (T1b). Optionen siehe unter der Tabelle. | **entschieden 09.12.2026: (a)** Der Index liegt an der Web-Instanz. Das Gerät rechnet die Einbettungen per Ticket (Secretary T1c, „sofort“) und schickt Abschnitte samt Vektoren über die Leitung; die Web-Instanz schreibt sie ohne Sprachmodell. Gebaut in H4b-4 (Abschnitt 6) |
| E22 | (11.12.2026) Darf die Web-Instanz Aufrufe der MCP-Brücke an ein Gerät weiterleiten? Dafür müsste der Geräte-Schlüssel neben `/api/geraete/fern` zwei Routen der Gegenrichtung erreichen (Abholen, Antworten). | **entschieden 11.12.2026** mit dem Auftrag zu H6: ja, nur für Aufträge an genau dieses Gerät und nur an Geräte der Person des MCP-Schlüssels; Nachtrag zu ADR 0008 in H6. Plan [`bruecke-ueber-das-geraet`](bruecke-ueber-das-geraet.plan.md) |
| E23 | (Funktionstest Desktop, 11.12.2026) Wie kommt eine Me-Library auf einem Gerät an die Verarbeitung? Der Secretary kennt nur einen Schlüssel (Umgebung des Betreibers); Anwender können keinen holen, und die installierte App hat keine Secretary-Umgebung. Optionen: (a) Tickets der Web-Instanz auch für Me-Libraries, Gerät dafür einmal verbinden; (b) persönliche Secretary-Schlüssel über „Mein Konto“; (c) lokale Modelle. | **entschieden 11.12.2026: (a)** Wer verarbeiten will, verbindet das Gerät mit einer Web-Instanz und bekommt deren Secretary-Einstellungen als Vorgabe (Tickets wie E10 b); die Library bleibt lokal. Eigene API-URL und API-Key bleiben ein Weg für Experten unter „Erweitert“. Welle noch nicht zugeschnitten |

**Optionen zu E10 (aus Welle H4, 08.12.2026).** H4 hat gebaut, was nicht
daran hängt: Für eine Library, deren Dateien die Web-Instanz selbst
erreicht, führt sie die Aufträge aus. Für eine Büro-Library (Dateien nur bei
den Helfern, H3b) muss ein Gerät ausführen. Wer ruft dann den Secretary?

| Option | So geht es | Für | Gegen |
|---|---|---|---|
| (a) Alles über die Web-Instanz | Das Gerät lädt die Quelle zur Web-Instanz hoch; ihr Worker ruft den Secretary mit ihrem Zugang | Kein Schlüssel auf Geräten; Kosten und Grenzen an einer Stelle; Secretary unverändert | Große Audio- und Videodateien laufen doppelt (Gerät → Web → Secretary); die Web-Instanz hält Kopien der Dateien, die sie im Büro-Modus gerade nicht haben soll |
| (b) Gerät mit Ticket der Web-Instanz | Ein Worker je Rechner (eigener Pool) holt Aufträge über die Fern-Route, liest die Dateien lokal und schickt sie mit einem kurzlebigen Ticket der Web-Instanz direkt an den Secretary (Vorbild `secretary/realtime-ticket.ts`); Ergebnis per Abholen statt Rückruf (`offline-callback.ts`) | Dateien gehen den kürzesten Weg; der Secretary-Zugang bleibt an der Web-Instanz; Kosten bleiben der Library zugeordnet | Ungeprüft, ob der Secretary Tickets für Aufträge annimmt; braucht Worker-Zugriffe über die Leitung (holen, Herzschlag, Fortschritt, Protokoll; rund 42 Methoden) und eine Fähigkeit am Auftrag für „nur auf Rechnern mit …“ |
| (c) Eigener Secretary-Zugang des Geräts | Das Gerät ruft den Secretary mit einem Zugang aus seinen eigenen Einstellungen; die Web-Instanz verwaltet nur die Liste | Am einfachsten; unabhängig von der Web-Instanz | Zugangsdaten auf jedem Gerät (gegen den Grundsatz „Zugänge bleiben an der Web-Instanz“); Kosten je Gerät statt je Library; der Auftrag muss sichtbar sagen, welcher Zugang lief (kein stiller Wechsel) |

Entschieden (Owner 08.12.2026): (b). Grund: vertrauliche Dateien sollen
weder bei der Web-Instanz noch in der Medienablage landen, und tausende
Geräte sollen keinen Secretary-Zugang tragen, den niemand mehr überblickt.
(a) entfällt, auch als Übergang. Der Secretary nimmt Tickets noch nicht an;
das baut T1 im Secretary-Repo. Fragen stellen (Chat) geht später über ein
Ticket je Frage.

**Optionen zu E17 (aus Welle H4b-3, 09.12.2026; entschieden: (a), 09.12.2026).** Transformation läuft
auf dem Gerät. Für den Index fehlen die Einbettungen; das Schreiben in den
Index der Web-Instanz über die Leitung gibt es seit H3
(`fern-schreiben-index.ts`, Mitgestalten).

| Option | So geht es | Für | Gegen |
|---|---|---|---|
| (a) Index an der Web-Instanz, Einbettungen per Ticket | Secretary-Welle T1c: `/api/rag/embed-text` nimmt Tickets an (sofort, kein Cache). Das Gerät zerlegt, holt die Vektoren mit Ticket und schreibt über die `index.*`-Aufrufe aus H3 | Passt zu E10 (Zugang bleibt an der Web-Instanz); Index-Schreiben gibt es schon; Galerie, Suche und Chat der Web-Instanz funktionieren; ein Index für alle Rechner | Kleine Secretary-Welle T1c; der Text der Abschnitte liegt in der Datenbank der Web-Instanz (das entscheidet E11); bei „öffentlich“ braucht das Original einen Weg in ihre Medienablage (Fern-Aufruf wie `medien.bildHochladen`) oder bleibt aus |
| (b) Index an der Web-Instanz, Einbettungen rechnet sie | Neuer Fern-Aufruf (Mitgestalten): Das Gerät schickt die Abschnitte, die Web-Instanz ruft den Secretary mit ihrem Schlüssel und schreibt den Index | Keine Secretary-Welle | Zweiter Weg neben den Tickets; große Aufrufe über die Leitung; die Web-Instanz verarbeitet den Text selbst |
| (c) Index nur auf den Geräten | T1c wie (a), Index in PGlite je Rechner (P6); andere Rechner bauen ihn aus der Embedding-Datei im Library-Ordner (ADR 0015) | Text bleibt im Büro, wenn E11 das verlangt | Größter Umfang: Fragen stellen auf dem Gerät erst bauen (H3 gesperrt), Galerie der Web-Instanz leer, Twins und Index aus H3 müssten den Ort wechseln |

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
