# ADR 0013 — Datenhaltung in PostgreSQL, auf dem Server und auf dem Gerät

- **Status**: Akzeptiert (Owner 04.12.2026), Umsetzung geplant; in zwei Punkten
  geändert durch [ADR 0015](0015-datei-ist-die-wahrheit.md) (05.12.2026): Server
  bleibt vorerst auf MongoDB, keine Pflicht-Datenübernahme P7
- **Datum**: 2026-12-04
- **Kontext**: Analyse [`../analysis/mongodb-zu-postgresql-analyse-und-empfehlung.md`](../analysis/mongodb-zu-postgresql-analyse-und-empfehlung.md)
  (30.09.2026), Plan [`../plans/geplant/offline-desktop.plan.md`](../plans/geplant/offline-desktop.plan.md)
  (Entscheid E1); Hülle `electron` × `local-first` aus [ADR 0008](0008-deployment-ziele.md).

## Entscheidung

- **PostgreSQL statt MongoDB.** KnowledgeScout hält seine Daten künftig in
  PostgreSQL: auf dem Server in PostgreSQL 18, in der Desktop-App in PGlite
  (PostgreSQL im App-Prozess, Daten im Datenordner der App).
- **Ein Schema, zwei Treiber.** `src/lib/db/` ist der einzige Einstieg und
  wählt den Treiber nach `DATABASE_URL` (`postgres://…` → postgres.js,
  `pglite:<ordner>` → PGlite). Ein unbekanntes Format ist ein Fehler, kein
  Rückfall. Jedes Schema und jede Abfrage muss auf beiden Treibern laufen.
- **Kein Dauer-Doppelbetrieb.** Während des Umzugs liegt jede Domäne entweder
  in MongoDB oder in PostgreSQL, nie in beiden; ein Dual-Write gibt es nicht.
  Mit Welle P7 entfällt MongoDB.
- **Schema und Indizes als Migrationen im Repo** statt lazy `createIndex`
  im Code. Werkzeug nach der Analyse: Drizzle; bestätigt in der Probe O0.
- **Weg B ist verworfen**: Ein Desktop auf PostgreSQL neben einem Server auf
  MongoDB hieße jedes Repo zweimal, auf Dauer.

## Begründung

- Die Offline-Version der Desktop-App braucht fast die ganze Datenhaltung auf
  dem Gerät: Libraries, Vorlagen, Jobs, Shadow Twins, Index mit Vektoren,
  Fragen. Ein gemeinsames Schema hält Server und Gerät auf einem Stand.
- Die Analyse vom 30.09. empfiehlt PostgreSQL ohnehin für den Server:
  pgvector statt der Atlas-Vektorsuche, PostGIS für das Geo-Retrieval aus
  [ADR 0010](0010-retrieval-profile.md), Transaktionen für die Job-Queue,
  keine proprietären Atlas-Kommandos.
- PGlite spricht dasselbe SQL wie der Server und braucht auf dem Gerät keine
  Installation. Seine Grenzen (eine Verbindung, Arbeitsspeicher, Aufbau des
  Vektor-Index) misst die Probe O0 vor jeder Produktarbeit.

## Konsequenzen

- Der Umzug folgt den Wellen P0–P7 der Analyse (Abschnitt 10). P0 legt
  `src/lib/db/`, Migrationen, `DATABASE_URL`, das Docker-Image und den
  CI-Dienst an.
- Unit-Tests der Repos laufen gegen PGlite im Testprozess; CI prüft
  zusätzlich gegen PostgreSQL 18. Tests, die heute Mongo-Filterobjekte
  wörtlich prüfen, werden ersetzt.
- Umzuschreiben: `docs/architecture/mongodb-repository-pattern.md`,
  `mongodb-vector-search.md`, `mongodb-indexes.md`, Contract
  `ingest-mongo-only.md` (wird `ingest-db-only.md`; die Aussage „kein
  Rückfall aufs Dateisystem“ bleibt).
- Betrieb: Sicherungen, Updates und Überwachung der Datenbank liegen beim
  Betreiber ([Handover](../handover/2026-09-30-postgresql-administrator.md)).
- Die Desktop-App braucht im lokalen Modus keine Zugangsdaten zu einer
  Server-Datenbank mehr (Plan, Wellen O3/O4).
- Offen, im Plan bzw. in der Analyse: Embedding-Dimension (`halfvec` oder
  1024), Umstellungsfenster, Betriebsform des Servers, Einordnung in
  `STAND.md`.

## Nachtrag 05.12.2026

[ADR 0015](0015-datei-ist-die-wahrheit.md) (akzeptiert 05.12.2026) ändert zwei Punkte:
Die Datei im Library-Ordner ist die Wahrheit, jede Instanz leitet ihre
Datenbank daraus ab; der Server bleibt auf MongoDB, und P7 entfällt als
Pflicht-Datenübernahme (ein späterer Wechsel wäre ein Neuaufbau aus dem Ordner). Innerhalb der SQL-Familie
gilt diese Entscheidung weiter. P1–P6 werden für die Desktop-App gebaut
(Stufe 3 des Plans `library-lebenszyklus`); ob der Server wechselt,
entscheidet der Owner nach Stufe 3.
