# PGlite-Probe (Welle O0): Trägt PGlite die Datenbank der Desktop-App?

> Stand: 04.12.2026. Welle O0 des Plans `docs/plans/geplant/offline-desktop.plan.md`
> (mit ADR 0013 in PR #554). Kein Produktcode: Die Skripte liegen unter
> [`scripts/probe-pglite/`](../../scripts/probe-pglite/), die Rohwerte unter
> `scripts/probe-pglite/ergebnisse/`. Grundlage für Tabelle und Abfragen ist die
> [Analyse MongoDB → PostgreSQL](mongodb-zu-postgresql-analyse-und-empfehlung.md),
> Abschnitte 4.3 und 9. Alle Daten sind synthetisch; die Probe hat keine
> Datenbank des Servers gelesen.

## 1. Ergebnis in Kürze

**Empfehlung: PGlite.** Es trägt eine Library in Desktop-Größe (5.000
Dokumente, 200.000 Abschnitte) mit allen fünf Erweiterungen, Suche in
Millisekunden und einem Drizzle-Schema, das unverändert läuft. Native
PostgreSQL-Dateien im Installer (`embedded-postgres`) braucht es dafür nicht.
Fünf Bedingungen gehören in die Umsetzung (P0 und O3):

1. **PGlite läuft in einem eigenen Thread** (`worker_thread` oder
   `utilityProcess`), nicht im Electron-Hauptprozess. Dort läuft auch der
   Next-Server, und PGlite hält ihn während jeder Abfrage an: beim Aufbau eines
   Suchindex für 5.000 Zeilen 9,6 Sekunden, bei 200.000 Zeilen sechs Minuten
   (mit `halfvec(2048)` 42 Minuten).
   Im Worker blieb der Hauptprozess frei (längste Pause 17 ms).
2. **Eine PostgreSQL-Hauptversion für Server und Gerät.** PGlite 0.6 bringt
   PostgreSQL 19.0 mit, PGlite 0.5.17 PostgreSQL 18.7. Der Datenordner einer
   Hauptversion lässt sich mit einer anderen nicht öffnen; ein Update der App,
   das die Hauptversion wechselt, braucht eine Datenübernahme. **Entschieden
   (E9, 05.12.2026): PostgreSQL 18**, PGlite 0.5.17 (Abschnitt 9.4).
3. **Embedding-Dimension 1024 als `vector(1024)`** (Entscheid E6, Abschnitt 8).
   Bei 2048 Dimensionen (`halfvec`) dauert der Index-Aufbau in WebAssembly
   sieben- bis zwölfmal so lange (50.000 Zeilen: 584 s statt 46 s; 200.000
   Zeilen: 42 statt 6 Minuten), bei gleichem Platz und ähnlich schneller
   Suche mit Index (21 statt 15 ms).
4. **Die Suche wählt ihren Weg selbst.** Mit Filter verliert der HNSW-Index
   Treffer (Region-Filter: 72 % der richtigen Treffer); die exakte Suche über
   den GIN-Index ist dort genau und schnell genug. Facetten zählen aus einer
   Tabelle mit einer Zeile je Dokument, nicht aus `doc_chunks` (27 ms statt
   2,8 s bei 5.000 Dokumenten). Beides gilt auch auf dem Server.
5. **Betrieb selbst regeln**: PGlite schreibt ohne `fsync`, hat kein
   Autovacuum, hält rund 1 GB Schreibprotokoll (WAL) im Datenordner und gibt
   Arbeitsspeicher erst beim Schließen zurück. Die harte Grenze liegt bei
   2 GB je Instanz; dort scheitert die Abfrage, nicht die App (Abschnitte 4.6
   und 7).

**Nachtrag P0 (05.12.2026):** Der Vergleich gegen PostgreSQL 18.7 ist
nachgeholt (Abschnitt 9). Schema, Migration und Abfragen laufen dort
unverändert und liefern dieselben Treffer; nativ ist alles Rechnen ein
Vielfaches schneller. Zwei neue Befunde für den Server: Ein **paralleler**
Aufbau des HNSW-Index verlor in der Messung Treffer (Trefferquote 0,55–0,73
statt 0,96 seriell), und postgres.js kodiert JSON-Parameter anders als PGlite
(nur über Drizzle abfragen).

## 2. Aufbau der Probe

| | |
|---|---|
| Rechner | Windows 11, x64; Node 22.23.1; Electron 40.6.1 (Node 24.13.1) |
| Pakete | `@electric-sql/pglite` 0.6.1, `@electric-sql/pglite-pgvector` 0.1.1, `drizzle-orm` 0.45.4, `drizzle-kit` 0.31.11, `postgres` 4.2.0; Vergleich PGlite 0.5.17 mit pgvector-Paket 0.0.18 |
| Ablage | PGlite mit Datenordner im Dateisystem (`dataDir`) |
| Daten | 5.000 Dokumente × 40 Abschnitte = 200.000 Zeilen; je Dokument zwei Kapitel-Zusammenfassungen (`chapterSummary`), sonst `chunk`; Text je Abschnitt rund 1.000 Zeichen |
| Metadaten | `doc_meta_json` mit `region` (12 Werte), `tags` (30 Themen), `authors`, `docType` (5), `year` |
| Vektoren | um 256 Themen-Zentren gestreut, also gebündelt wie echte Embeddings, nicht gleichverteilt; deterministisch erzeugt |
| Varianten | `halfvec2048` (Spalte `halfvec` ohne Typangabe, Ausdrucks- und Teil-Index je Library, Weg 1 der Analyse), `vector1024` (eine Spalte, ein Index, Weg 2), dazu `halfvec1024` |
| Größen | 10.000, 50.000 und 200.000 Zeilen |
| Abfrage | Muster 4.3 der Analyse: 20 nächste Abschnitte einer Library, `kind IN ('chunk','chapterSummary')`; `hnsw.ef_search = 100`, `hnsw.iterative_scan = relaxed_order`; drei Filterstufen: keiner, `region` (rund 1/16 der Zeilen), `region` und Thema (rund 1/100) |
| Trefferquote | Anteil der 20 exakten Treffer (ohne Index), die die Indexsuche auch findet |

Die Läufe liefen teilweise gleichzeitig auf demselben Rechner (bis zu drei
Prozesse). Absolute Zeiten sind deshalb eher zu hoch als zu niedrig.

## 3. Versionen und Erweiterungen

| | PGlite 0.6.1 | PGlite 0.5.17 |
|---|---|---|
| PostgreSQL | **19.0** | **18.7** |
| pgvector (eigenes Paket) | 0.8.7 (`@electric-sql/pglite-pgvector` 0.1.1) | 0.8.7 (Paket 0.0.18) |
| pg_trgm | 1.6 | 1.6 |
| unaccent | 1.1 | 1.1 |
| citext | 1.8 | 1.8 |
| btree_gin | 1.4 | 1.3 |

- **pgvector ist ein eigenes Paket**, wie im Plan vermutet. Die übrigen vier
  Erweiterungen kommen mit PGlite (`@electric-sql/pglite/contrib/*`). Alle
  fünf lassen sich anlegen und bestehen einen Rauchtest (Ähnlichkeit,
  Akzente entfernen, Vergleich ohne Groß-/Kleinschreibung, GIN über
  `text` + `jsonb`).
- **HNSW-Grenzen** wie auf dem Server: `halfvec(2048)` geht, `vector(2048)`
  scheitert mit „column cannot have more than 2000 dimensions for hnsw index“.
- PGlite startet PostgreSQL im Einzelnutzer-Modus (`--single`) mit festen
  Parametern, darunter `-F` (**`fsync` aus**), `max_worker_processes=0` und
  `max_parallel_workers=0`. Es gibt also keine Hintergrundprozesse: kein
  Autovacuum, keine parallelen Abfragen. Weitere Werte: `shared_buffers`
  128 MB, `work_mem` 4 MB, `maintenance_work_mem` 64 MB.
- Der Speicher ist 32-Bit-WebAssembly: Er wächst bei Bedarf, höchstens auf
  2 GiB, und schrumpft nicht wieder, solange PGlite offen ist. `work_mem` und
  `maintenance_work_mem` sind deshalb auf 2.097.151 kB begrenzt.
- **Start**: erster Start mit Anlage des Datenordners 2,3–3,0 s, danach
  0,2 s bei leerer Datenbank und 0,3 s mit 200.000 Zeilen und Index. Leerer
  Datenordner 39,5 MB. Nach dem Start belegt der Prozess rund 290 MB
  (davon 190 MB WebAssembly-Speicher).

## 4. Messwerte

### 4.1 Platz auf der Festplatte

| Zeilen | Variante | Ordner ohne Index | davon Tabelle + Text | HNSW-Index | Ordner mit Index |
|---|---|---|---|---|---|
| 10.000 | halfvec2048 | 169 MB | 66 MB | 78 MB | 248 MB |
| 10.000 | vector1024 | 169 MB | 66 MB | 78 MB | 248 MB |
| 10.000 | halfvec1024 | 111 MB | 40 MB | 26 MB | 137 MB |
| 50.000 | halfvec2048 | 658 MB | 329 MB | 391 MB | 1.050 MB |
| 50.000 | vector1024 | 658 MB | 329 MB | 391 MB | 1.050 MB |
| 50.000 | halfvec1024 | 414 MB | 197 MB | 130 MB | 546 MB |
| 200.000 | vector1024 | 2.370 MB | 1.315 MB | 1.563 MB | 3.939 MB |
| 200.000 | halfvec2048 | 2.370 MB | 1.315 MB | 1.563 MB | 3.939 MB |

- `halfvec(2048)` und `vector(1024)` brauchen gleich viel Platz: beide 4 KB je
  Vektor. Nur `halfvec(1024)` halbiert ihn.
- Rund 1 GB des Ordners bei 200.000 Zeilen ist Schreibprotokoll (`pg_wal`,
  Voreinstellung `max_wal_size` 1 GB). Kleinere Werte für `max_wal_size` und
  `min_wal_size` sparen diesen Platz auf dem Gerät.
- Der HNSW-Index ist größer als die Vektoren selbst, weil auf einer 8-KB-Seite
  nur ein 4-KB-Element mit seinen Nachbarn Platz findet.

### 4.2 Einfügen

Einfügen in Stapeln zu 200 Zeilen, ohne Suchindex (der Index entsteht danach):

| Variante | 10.000 | 50.000 | 200.000 |
|---|---|---|---|
| vector1024 | 722 Zeilen/s | 726 Zeilen/s | 714 Zeilen/s (4,7 min) |
| halfvec1024 | 724 Zeilen/s | 671 Zeilen/s | – |
| halfvec2048 | 368 Zeilen/s | 224 Zeilen/s | 293 Zeilen/s (11,4 min) |

Ein Stapel hält den Prozess 0,3 bis 1,8 s an.

**Nachtragen in eine Library mit fertigem Index** (der Alltag nach dem
Erstaufbau): ein Dokument mit 40 Abschnitten in einem Zug.

| Bestand | Variante | je Dokument |
|---|---|---|
| 200.000 Zeilen | vector1024 | 0,27–0,38 s |
| 50.000 Zeilen | halfvec2048 | 1,9–2,5 s |

Löschen der fünf Dokumente 0,3 s; `VACUUM` danach 25 ms. Bei so wenigen
gelöschten Zeilen überspringt PostgreSQL die Bereinigung des Index; wie lange
`VACUUM` nach dem Löschen einer ganzen Library dauert, ist nicht gemessen.

### 4.3 Aufbau des Suchindex (HNSW)

| Zeilen (`maintenance_work_mem`) | vector1024 | halfvec1024 | halfvec2048 |
|---|---|---|---|
| 10.000 (64 MB) | **11 s** | 67 s | 136 s |
| 50.000 (512 MB) | **46 s** | 263 s | 584 s |
| 200.000 (1 GB) | **353 s** | – | 2.550 s (42,5 min) |

- Während des Aufbaus ist PGlite vollständig belegt; im selben Thread steht
  alles andere still (Abschnitt 6). Bei `halfvec(2048)` mit 200.000 Zeilen
  stand der Prozess die ganzen 42,5 Minuten.
- `halfvec(2048)` braucht bei 10.000 und 50.000 Zeilen rund zwölfmal so lange
  wie `vector(1024)`, bei 200.000 Zeilen siebenmal. Warum der Abstand mit der
  Größe schrumpft, ist nicht untersucht; die Läufe liefen teils gleichzeitig
  (Abschnitt 2).
  `halfvec` ist in WebAssembly sechsmal so langsam wie `vector` gleicher
  Dimension. Jeder Abstand rechnet die Halbwerte erst in Gleitkommazahlen um;
  native Builds nutzen dafür einen Prozessorbefehl (F16C), WebAssembly hat
  keinen.
- Der Plan nannte als Beispiel „45 s statt 2 s für 10.000 Zeilen“. Gemessen:
  11 s mit `vector(1024)`, 136 s mit `halfvec(2048)`.
- Beim Aufbau mit 200.000 Zeilen wuchs der WebAssembly-Speicher bei beiden
  Varianten auf 1.055 MB, der Prozess auf 1,3 GB. Nach einem Neustart sind es wieder 190 MB.

### 4.4 Vektorsuche (Muster 4.3 der Analyse)

Median über fünf Fragen; „exakt“ heißt ohne Index (Trefferquote 1).

**200.000 Zeilen, vector1024**

| Filter | exakt (ohne HNSW, Filter über GIN) | Wahl des Planers mit Index | HNSW erzwungen |
|---|---|---|---|
| keiner | 6,8 s | HNSW, **15 ms**, Trefferquote 0,92 | 4 ms, 0,92 |
| Region (≈ 1/16) | 308 ms | HNSW, 28 ms, **Trefferquote 0,72** | 7 ms, 0,72 |
| Region + Thema (≈ 1/100) | 44 ms | exakt, 24 ms, 1,0 | 92 ms, 0,68 |
| keiner, nach Neustart | | HNSW, 28 ms (erste Abfrage 36 ms), 0,93 | |

**200.000 Zeilen, halfvec2048**

| Filter | exakt (ohne HNSW, Filter über GIN) | Wahl des Planers mit Index |
|---|---|---|
| keiner | 7,4 s | HNSW, **21 ms**, Trefferquote 0,92 |
| Region (≈ 1/16) | 522 ms | HNSW, 16 ms, **Trefferquote 0,73** |
| Region + Thema (≈ 1/100) | 62 ms | exakt, 63 ms, 1,0 |
| keiner, nach Neustart | | HNSW, 23 ms (erste Abfrage 31 ms), 0,98 |

**50.000 Zeilen, ohne Filter**: exakt 0,8 s (vector1024), 1,1 s
(halfvec1024), 2,8 s (halfvec2048); mit HNSW 5, 6 und 13 ms, Trefferquote
1,0, 0,98 und 1,0.

**10.000 Zeilen** (Trefferquote in Klammern)

| Filter | vector1024 exakt | vector1024 HNSW erzwungen | halfvec1024 exakt | halfvec1024 HNSW erzwungen | halfvec2048 exakt | halfvec2048 HNSW erzwungen |
|---|---|---|---|---|---|---|
| keiner | 91 ms | 11 ms (1,0) | 176 ms | 9 ms (1,0) | 297 ms | 23 ms (1,0) |
| Region | 15 ms | 12 ms (0,93) | 23 ms | 20 ms (0,93) | 36 ms | 28 ms (0,91) |
| Region + Thema | 9 ms | 24 ms (0,99) | 12 ms | 58 ms (0,99) | 15 ms | 116 ms (0,98) |

Was daraus folgt:

- **Ohne Index wird es bei 200.000 Zeilen zu langsam** (7 s). Mit Index
  antwortet die Suche in 15–30 ms, auch direkt nach einem Neustart.
- **Bei kleinen Libraries nimmt der Planer den Index nicht.** Bei 10.000 Zeilen
  hielt er die exakte Suche für billiger (vector1024, halfvec2048) und brauchte
  dann 90–300 ms statt 10–25 ms. Bei Desktop-Größe ist das noch erträglich,
  aber unnötig.
- **Mit Filter verliert HNSW Treffer.** Der Index sucht erst die nächsten
  Nachbarn und filtert danach. Beim Region-Filter (jede 16. Zeile) wählte der
  Planer bei 200.000 Zeilen den Index und fand nur 72 % der richtigen 20
  Treffer (`halfvec(2048)`: 73 %). Die exakte Suche über den GIN-Index brauchte 308 ms und fand alle.
  Das ergänzt Abschnitt 4.2 der Analyse: `iterative_scan = relaxed_order`
  sorgt dafür, dass die Suche 20 Treffer liefert (das tat sie immer), aber
  nicht, dass es die besten sind; und der Planer entscheidet nach Kosten,
  nicht nach Güte.
- **Bei engen Filtern ist die exakte Suche schneller und genauer.** Mit
  Region und Thema findet der GIN-Index die passenden Zeilen, der Rest ist
  schnell sortiert (9–44 ms, Trefferquote 1). Erzwingt man dort HNSW, sucht
  er lange nach passenden Nachbarn und verliert noch mehr Treffer (0,68).
- Daraus folgt für P0, auf dem Server genauso wie auf dem Gerät: Das
  Repository wählt den Weg bewusst, nicht der Planer allein. Mit Filter →
  exakt über GIN, solange die gefilterte Menge klein genug ist (bei 12.000
  Zeilen noch 0,3 s); ohne Filter → HNSW. Die Schwelle legt P0 fest.

### 4.5 Facetten über `doc_meta_json`

Zählung je Facette (`region`, `tags`, `authors`, `docType`, `year`) in einer
Abfrage mit `UNION ALL`, GIN über `(library_id, doc_meta_json)`:

| Tabelle | 10.000 Zeilen (250 Dok.) | 50.000 (1.250 Dok.) | 200.000 (5.000 Dok.) |
|---|---|---|---|
| eine Zeile je Dokument, ohne Filter | 4 ms | 10 ms | **27 ms** |
| eine Zeile je Dokument, Filter Region | 2 ms | 3 ms | 5 ms |
| `doc_chunks` (40 Zeilen je Dok.), ohne Filter | 67 ms | 480 ms | **2,8 s** |
| `doc_chunks`, Filter Region | 7 ms | 30 ms | 284 ms |

Die Facetten gehören an eine Tabelle mit einer Zeile je Dokument (in der
Analyse die Dokument-Metadaten), nicht an die Abschnitte.

### 4.6 Wo die Grenze beim Arbeitsspeicher liegt

Mit `grenze.mjs`: eine Sortierung, die alles im Speicher hält
(`work_mem` 2047 MB), in Stufen bis über die Grenze.

| Daten in der Sortierung | Ergebnis | WebAssembly-Speicher danach | Prozess (RSS) |
|---|---|---|---|
| 244 MB | ok, 0,3 s | 476 MB | 545 MB |
| 488 MB | ok, 0,5 s | 772 MB | 812 MB |
| 977 MB | ok, 0,9 s | 1.286 MB | 1.338 MB |
| 1.465 MB | ok, 1,3 s | 1.801 MB | 1.862 MB |
| 1.953 MB | **Fehler „out of memory“** | 2.048 MB | 2.137 MB |
| 2.930 MB | Fehler „out of memory“ | 2.048 MB | 2.137 MB |

- **Die Grenze liegt bei genau 2.048 MB WebAssembly-Speicher je
  PGlite-Instanz.** Darin liegen der Grundbedarf (190 MB mit `shared_buffers`
  128 MB) und alles, was Abfragen und Index-Aufbau anfordern.
- **An der Grenze scheitert nur die Abfrage.** PostgreSQL meldet einen
  normalen Fehler; PGlite bleibt benutzbar, der Prozess lebt weiter.
- **Der Speicher schrumpft nicht.** Nach dem Fehler belegt der Prozess
  weiter 2,1 GB, bis PGlite geschlossen wird. Schließen und neu öffnen im
  selben Prozess gab ihn frei (danach 263 MB, Neustart 0,26 s). Für die App:
  Nach großen Arbeiten (Index-Aufbau, Übernahme) PGlite im Worker neu starten.
- `work_mem` und `maintenance_work_mem` sind im 32-Bit-Build auf 2.097.151 kB
  begrenzt; ein höherer Wert scheitert schon beim `SET`.
- Index-Aufbau: Mit 200.000 Zeilen und `maintenance_work_mem` 1 GB belegte er
  1.055 MB; der Graph passte in den Speicher (keine Meldung von pgvector über
  den Wechsel auf den Aufbau über die Festplatte), bei beiden Varianten.
  Gerechnet braucht der Graph bei `vector(1024)` und `halfvec(2048)` rund
  4,5 KB je Zeile; mit 1,5 GB passen rund 330.000
  Zeilen. Darüber baut pgvector weiter, aber über die Festplatte und deutlich
  langsamer.
- Die Suche selbst braucht wenig Speicher: Sie liest nur wenige Seiten des
  Index. Nach dem Neustart mit 3,9 GB Datenordner belegte der Prozess 270 MB.

## 5. Drizzle auf beiden Treibern

Schema `drizzle-schema.mjs` mit `drizzle-orm` 0.45.4:

- `doc_chunks` mit `halfvec` ohne Typangabe (eigener `customType`), GIN über
  `(library_id, doc_meta_json)` und dem HNSW-Teil-Index
  `((embedding::halfvec(2048)) halfvec_cosine_ops) WHERE library_id = …`;
  dazu `doc_chunks_1024` mit `vector({ dimensions: 1024 })`.
- `drizzle-kit generate` erzeugt daraus korrektes SQL, auch für den Ausdrucks-
  und Teil-Index. Die Erweiterungen kommen aus einer eigenen Migration
  (`drizzle-kit generate --custom`), weil Drizzle sie nicht kennt.

| Schritt | drizzle-orm/pglite | drizzle-orm/postgres-js über pglite-socket | PostgreSQL 18.7 (Nachtrag P0) |
|---|---|---|---|
| Migration (`migrate()`) | ok, 0,4 s | ok | ok, 68 ms |
| Einfügen 400 Zeilen | ok, 15 s (Index steht schon) | **Fehler** „unnamed prepared statement does not exist“ | ok, 0,9 s |
| Vektorsuche halfvec2048 mit JSONB-Filter (`sql`-Vorlage) | ok, 31 ms | ok | ok, 4 ms, dieselben Treffer |
| Vektorsuche vector1024 (`cosineDistance`) | ok, 17 ms | ok | ok, 2 ms, dieselben Treffer |
| Facetten, JSONB-Update, Transaktion mit Rückrollen | ok | ok | ok, dieselben Werte |
| `halfvec` lesen (2048 Werte zurück) | ok | ok | ok |
| Aufschlag Drizzle gegenüber Treiber direkt | 55 ms gegenüber 49 ms (10 Zeilen) | 70 ms gegenüber 51 ms | 8 ms gegenüber 3 ms |

- **Drizzle auf PGlite trägt alles, was die Probe braucht.** Der Aufschlag
  gegenüber dem Treiber ist klein.
- **pglite-socket ist kein Weg für die App.** Es reicht alle Verbindungen an
  die eine PGlite-Sitzung durch (acht gleichzeitige Anfragen, eine
  Prozessnummer), und unter postgres.js scheiterte das Einfügen mit vielen
  Parametern. Für Werkzeuge (z. B. `psql` zum Nachsehen) taugt es.
- Für `vector` hat Drizzle eigene Spaltentypen und `cosineDistance`; `halfvec`
  ohne Typangabe braucht einen `customType` und für die Suche eine
  `sql`-Vorlage. Auch das spricht für `vector(1024)`.

## 6. PGlite im Electron-Hauptprozess

Geprüft mit Electron 40.6.1 aus dem Repo (`electron-probe.mjs`): PGlite
startet, legt `vector(1024)` an, fügt 5.000 Zeilen ein, baut den HNSW-Index
und sucht. Gemessen, wie lange der Hauptprozess dabei stillsteht:

| | Start | Einfügen | HNSW | Suche | längste Pause im Hauptprozess |
|---|---|---|---|---|---|
| im Hauptprozess | 2,2 s | 0,8 s | 8,6 s | 6 ms | **9,6 s** |
| in einem `worker_thread` | 3,2 s | 0,8 s | 8,9 s | 6 ms | **17 ms** |

- **PGlite läuft im Hauptprozess**, hält ihn aber an, solange es rechnet.
  `electron/main.js` betreibt den Next-Server über `next-electron-rsc` im
  selben Prozess. Jede längere Abfrage, jeder Index-Aufbau und jedes `VACUUM`
  ließe Fenster und API-Routen warten.
- **Im Worker bleibt der Hauptprozess frei**, bei gleicher Rechenzeit.
- Offen für P0/O3: der Weg von Drizzle im Hauptprozess zu PGlite im Worker.
  Naheliegend ist `drizzle-orm/pg-proxy` (Drizzle übergibt SQL und Parameter
  an eine eigene Funktion) mit einer kleinen Nachrichten-Brücke zum Worker.
  Nicht geprüft.
- Paket: PGlite bringt WebAssembly- und Datendateien mit (`pglite` 27 MB
  entpackt, pgvector 67 KB). `electron-builder.yml` packt heute nur `*.node`,
  sharp, `.next` und `public` aus dem asar-Archiv aus; ob PGlite seine
  Dateien aus dem Archiv laden kann oder `asarUnpack` braucht, prüft O3.

## 7. Bewertung: PGlite oder native PostgreSQL-Dateien

| | PGlite | `embedded-postgres` (native Dateien) |
|---|---|---|
| Erweiterungen | alle fünf vorhanden, pgvector als Paket | pgvector fehlt; selbst bauen je Betriebssystem |
| Paketgröße | 27 MB, ein Paket für alle Systeme | je System: Windows 115 MB, Linux 60 MB, macOS (arm64) 353 MB (Version 19.0.0-beta.20) |
| Verbindungen | eine; ein Thread rechnet | echte Verbindungen, mehrere Prozesse |
| Index-Aufbau 200.000 Zeilen | 6 min (`vector(1024)`), 42 min (`halfvec(2048)`) | nicht gemessen; nativ mit SIMD um ein Vielfaches schneller |
| Arbeitsspeicher | höchstens 2 GiB je Instanz | ohne diese Grenze |
| Betrieb | im Prozess, kein Dienst, Datenordner | eigener Serverprozess, Port, Start und Stopp verwalten |
| Tests | im Testprozess, ohne Docker (Plan P0) | braucht laufenden Server |

PGlite reicht für die Desktop-Größe. Native Dateien lohnen sich erst, wenn
eine Library auf dem Gerät deutlich über 300.000 Abschnitte wächst oder
mehrere Prozesse gleichzeitig schreiben sollen. Beides ist im Plan nicht
vorgesehen.

Betrieb, den die App mit PGlite selbst regeln muss:

- **`fsync` ist aus.** Nach einem Stromausfall oder Absturz des
  Betriebssystems kann der Datenordner beschädigt sein; ein Absturz nur der
  App ist unkritisch. Zu klären: ob sich `fsync` einschalten lässt und was es
  kostet. Bis dahin gilt die Sicherung aus dem Plan (Ordner kopieren, wenn die
  App geschlossen ist).
- **Kein Autovacuum.** Die App muss nach größerem Löschen oder Ändern selbst
  `VACUUM` und `ANALYZE` ausführen, im Worker und in Ruhezeiten.
- **Schreibprotokoll begrenzen** (`max_wal_size`, `min_wal_size`), sonst
  liegen rund 1 GB WAL im Datenordner.
- **Hauptversion festhalten.** Wechselt ein App-Update die Hauptversion von
  PGlite (z. B. 0.5 → 0.6, also PostgreSQL 18 → 19), muss die App den
  Bestand übernehmen (Sicherung, neuer Ordner, Rückspielen). Geprüft:
  PGlite 0.5.17 öffnet einen Ordner von 0.6.1 nicht und meldet nur „PGlite
  failed to initialize properly“, ohne Grund. Die App liest deshalb vor dem
  Öffnen `PG_VERSION` im Datenordner und meldet einen Versionswechsel
  ausdrücklich.

## 8. Empfehlung zu E6: Embedding-Dimension

**1024 Dimensionen als `vector(1024)`**, auf Server und Gerät gleich.

| | vector1024 | halfvec1024 | halfvec2048 |
|---|---|---|---|
| Platz je Vektor | 4 KB | 2 KB | 4 KB |
| HNSW-Aufbau 10.000 Zeilen | 11 s | 67 s | 136 s |
| HNSW-Aufbau 50.000 Zeilen | 46 s | 263 s | 584 s |
| HNSW-Aufbau 200.000 Zeilen | 353 s | – | 2.550 s |
| Nachtragen eines Dokuments | 0,3 s (bei 200.000) | – | 2,1 s (bei 50.000) |
| exakte Suche 50.000 Zeilen | 0,8 s | 1,1 s | 2,8 s |
| exakte Suche 200.000 Zeilen | 6,8 s | – | 7,4 s |
| HNSW-Suche 50.000 Zeilen | 5 ms | 6 ms | 13 ms |
| HNSW-Suche 200.000 Zeilen | 15 ms | – | 21 ms |
| Schema | eine Spalte, ein Index, Drizzle-Typ vorhanden | eine Spalte, ein Index | Ausdrucks- und Teil-Index je Library, `customType` |

- `halfvec(2048)` spart keinen Platz gegenüber `vector(1024)`, ist aber in
  allem, was auf dem Gerät rechnet, langsamer: Index-Aufbau sieben- bis
  zwölfmal, Nachtragen mindestens sechsmal, exakte Suche bis dreimal (bei
  50.000 Zeilen; bei 200.000 kaum noch, weil dort das Lesen überwiegt).
- `halfvec(1024)` halbiert den Platz, kostet aber den sechsfachen Index-Aufbau.
  Auf dem Gerät ist Rechenzeit knapper als Platz.
- Nicht gemessen: die Suchqualität von 1024 gegenüber 2048 Dimensionen.
  Synthetische Vektoren sagen darüber nichts. Die Analyse nennt für die
  verkürzten voyage-Embeddings einen Verlust unter einem Prozent. Bestehende
  Libraries müssen dafür neu eingebettet werden; das gehört in P7.

## 9. Nachtrag P0: PostgreSQL 18 und Hauptversion

Nachgeholt am 05.12.2026 in Welle P0 (ADR 0013). Rohwerte:
`ergebnisse/drizzle-postgres18.json`,
`ergebnisse/messung-postgres-vector1024-5000x40.json`,
`ergebnisse/abfragen-postgres-vector1024-5000x40-seriell.json`.

### 9.1 Aufbau

| | |
|---|---|
| Server | Docker-Image `pgvector/pgvector:pg18` (gleicher Stand wie `0.8.7-pg18-bookworm`), PostgreSQL 18.7, Voreinstellungen des Images (`shared_buffers` 128 MB, `max_parallel_maintenance_workers` 2), Shared Memory 2 GB |
| Erweiterungen | pgvector 0.8.7, pg_trgm 1.6, unaccent 1.1, citext 1.8, btree_gin 1.3 (wie PGlite 0.5.17) |
| Rechner | Linux-Container einer Cloud-Sitzung, 4 Kerne, 15 GB. **Nicht** der Windows-Rechner der PGlite-Messungen: Verhältnisse sind grob, nicht genau |
| Skripte | unverändert bis auf eine Korrektur in `treiber.mjs` (Abschnitt 9.3) |

### 9.2 Ergebnis: Schema und Abfragen gleich, Rechnen nativ schneller

Drizzle (Teil C von `drizzle-probe.mjs`): alle Schritte ok, mit denselben
Treffern und Werten wie auf PGlite (Spalte in Abschnitt 5).

Messung `vector1024`, 5.000 Dokumente × 40 = 200.000 Zeilen:

| | PGlite 0.6.1 (Abschnitt 4) | PostgreSQL 18.7 |
|---|---|---|
| Start bzw. Verbindung | 2,5 s | 35 ms |
| Einfügen (Stapel zu 200) | 714 Zeilen/s | 3.485 Zeilen/s |
| Platz ohne Index | 2.370 MB Ordner (davon rund 1 GB WAL) | 1.331 MB Datenbank |
| HNSW-Index | 1.563 MB | 1.563 MB |
| HNSW-Aufbau (`maintenance_work_mem` 1 GB) | 353 s | **45 s** mit 2 Workern, **104 s** seriell |
| exakte Suche, kein Filter | 6,8 s | 0,7 s (2 Worker) |
| exakte Suche, Region | 308 ms | 100–211 ms |
| exakte Suche, Region + Thema | 44 ms | 15–156 ms |
| HNSW, kein Filter | 15 ms, Trefferquote 0,92 | 5–6 ms, Trefferquote **0,55** (parallel gebaut) bzw. **0,96** (seriell) |
| Planer bei Region | HNSW, 12 ms, 0,72 | HNSW, 10–13 ms, 0,71 |
| Planer bei Region + Thema | exakt, 36 ms, 1,0 | exakt, 17–19 ms, 1,0 |
| Facetten aus einer Zeile je Dokument | 27 ms | 24 ms |
| Facetten aus `doc_chunks` | 2,8 s | 2,7 s |

- **Ein Schema, zwei Treiber trägt.** Migration, Erweiterungen, Vektorsuche,
  JSONB und Transaktionen laufen auf beiden gleich.
- **Bedingung 4 aus Abschnitt 1 gilt auf dem Server genauso.** Mit
  Region-Filter wählt auch PostgreSQL 18 den HNSW-Index und findet 71 % der
  richtigen Treffer; Facetten aus `doc_chunks` dauern auch nativ 2,7 s.
- Die exakte Suche ohne Filter ist auf dem Server mit 0,7 s noch tragbar,
  auf dem Gerät mit 6,8 s nicht.

### 9.3 Zwei neue Befunde für den Server

**Paralleler HNSW-Aufbau verliert Treffer.** Bei gleichen Daten und
`ef_search` 100 lag die Trefferquote ohne Filter nach einem Aufbau mit
2 Workern bei 0,55 (zweiter Lauf: 0,73), nach einem seriellen Aufbau
(`max_parallel_maintenance_workers = 0`) bei 0,96. PGlite baut immer seriell
(0,92). Die Vektoren sind synthetisch und um 256 Zentren gebündelt; ob echte
Embeddings genauso reagieren, ist nicht gemessen. Für P6: Den Index zunächst
seriell bauen (rund doppelt so lange, 104 s statt 45 s bei 200.000 Zeilen)
und die Trefferquote mit echten Embeddings am Golden-Set prüfen, bevor der
parallele Aufbau zugelassen wird.

**postgres.js kodiert JSON-Parameter noch einmal.** Ein String-Parameter an
einer `json`/`jsonb`-Stelle (`$1::jsonb`) wird von postgres.js mit
`JSON.stringify` serialisiert: Aus `{"region":…}` wird der JSON-String
`"{\"region\":…}"`. PGlite tut das nicht. Der erste Messlauf hat so 200.000
Zeilen mit Metadaten als String gespeichert; Filter und Facetten fanden
nichts, ohne Fehler. Drizzle (`drizzle-orm/postgres-js`) schaltet diese
Serialisierung ab, deshalb war Teil C nicht betroffen. `treiber.mjs` macht es
jetzt genauso, die Messung oben ist der zweite Lauf. Regel für P1–P6:
Abfragen nur über die Drizzle-Instanz aus `src/lib/db/postgres.ts`, nie über
den rohen Client; die Repo-Tests laufen auf beiden Treibern.

### 9.4 Hauptversion: entschieden (E9)

Owner 05.12.2026: **PostgreSQL 18** auf dem Server, **PGlite 0.5.x
(PostgreSQL 18.7)** auf dem Gerät, Versionen fest gepinnt. Grund: 19.0 ist
erst seit 19.11.2026 draußen, ohne Fehlerbehebungs-Version. Umgesetzt in P0:

| | Version |
|---|---|
| Server, CI, Compose-Beispiel | `pgvector/pgvector:0.8.7-pg18-bookworm` |
| `@electric-sql/pglite` | 0.5.17 |
| `@electric-sql/pglite-pgvector` | 0.0.18 |
| `drizzle-orm` / `drizzle-kit` / `postgres` | 0.45.4 / 0.31.11 / 4.2.0 |

`src/lib/db/pglite.ts` liest vor dem Öffnen `PG_VERSION` im Datenordner und
meldet eine andere Hauptversion ausdrücklich (Abschnitt 7). Vor P7 und O3
wird neu geprüft (19.x?); bis dahin ist ein Wechsel ohne Datenübernahme
möglich, weil es weder Server-Daten in PostgreSQL noch Datenordner auf Geräten
gibt.

Die Messungen in Abschnitt 3–8 liefen mit PGlite 0.6.1 (PostgreSQL 19.0).
Für 0.5.17 sind Erweiterungen und Versionen geprüft (Abschnitt 3); der
Rauchtest in P0 läuft auf 0.5.17. Die Zeiten sind nicht nachgemessen; beide
Linien haben dieselbe pgvector-Version.

### 9.5 Weiter offen

- **Trefferquote des HNSW-Index mit echten Embeddings**, seriell und parallel
  gebaut (P6, Golden-Set).
- **Brücke Hauptprozess → Worker** (`drizzle-orm/pg-proxy` oder eigene
  Nachrichten): nicht geprüft (O3).
- **`fsync` in PGlite einschalten** und was es beim Einfügen kostet.
- **`VACUUM` nach Löschen einer ganzen Library**, mit Bereinigung des Index.
- **asar und PGlite-Dateien** im gebauten Installer (O3).
- **Einstellungen des Servers** (`shared_buffers`, `maintenance_work_mem`,
  Shared Memory des Containers): gemessen wurde mit den Voreinstellungen des
  Images; die Wahl liegt beim Betreiber.

## 10. Nachmessen

Im Ordner `scripts/probe-pglite` (eigene Abhängigkeiten, nicht Teil des
Workspace):

```bash
pnpm install --ignore-workspace
node erweiterungen.mjs                                   # Versionen, Erweiterungen, Rauchtests
node messen.mjs --variante vector1024 --docs 5000 --mwm 1GB
node messen.mjs --variante halfvec2048 --docs 5000 --mwm 1GB
node messen.mjs --variante vector1024 --docs 5000 --nur-abfragen   # Abfragen auf fertigem Bestand
node nachtragen.mjs --variante vector1024 --docs 5000    # Dokumente in fertigen Index nachtragen
node grenze.mjs                                          # Grenze des Arbeitsspeichers
node drizzle-probe.mjs                                   # Drizzle auf PGlite und pglite-socket
# Electron, vom Repo-Wurzelordner aus:
node_modules/electron/dist/electron scripts/probe-pglite/electron-probe.mjs
```

Ein voller Lauf mit 200.000 Zeilen braucht 15 bis 90 Minuten und bis zu 4 GB
im Ordner `daten/` (nicht im Repo).
