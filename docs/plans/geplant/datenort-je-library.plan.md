---
name: datenort-je-library
overview: "Register zentral, Inhalte einer Library dort, wo ihr Anwender sie haben will: MongoDB oder PostgreSQL, auf dem Server, auf einem Server seines Vertrauens oder auf dem Gerät. MongoDB bleibt dauerhaft unterstützt. Perspektivisch Austausch zwischen lokalen Datenbanken über das Dateisystem oder einen Spiegel. Erweitert den Plan offline-desktop und ersetzt dort den Pflicht-Umzug P7."
status: geplant
todos:
  - id: d0-entscheide
    content: "D0 — Owner-Entscheide E10–E15 und ADR 0015 (Datenort je Library) annehmen; ADR 0013 entsprechend nachtragen."
    status: pending
  - id: d1-register-schnitt
    content: "D1 — Register und Library-Daten im Code trennen: jede Domäne als Register oder Library-Daten markiert; Library-Daten holen ihre Verbindung über datenFuer(libraryId). Ohne Verhaltensänderung, alles bleibt MongoDB."
    status: pending
  - id: d2-repo-naht
    content: "D2 — Repo-Naht schließen: direkte Mongo-Zugriffe außerhalb der Repos (79 Dateien) hinter Repos; Repo-Signaturen ohne Mongo-Typen; Vertragstests je Domäne, die später gegen beide Familien laufen."
    status: pending
  - id: p1-p6-zweite-familie
    content: "P1–P6 neu — je Domäne eine SQL-Umsetzung NEBEN der Mongo-Umsetzung (PostgreSQL 18 und PGlite); welche gilt, entscheidet der Datenort der Library bzw. der Instanz. Nichts wird entfernt."
    status: pending
  - id: d3-datenbank-verbindungen
    content: "D3 — Datenbank-Verbindungen wie Speicher-Verbindungen: gehören der Person, Geheimnisse verschlüsselt, Library verweist darauf; Prüfen-Knopf; Anlage-Assistent fragt den Datenort."
    status: pending
  - id: d4-library-umziehen
    content: "D4 — Library umziehen: Inhalte einer Library von einem Datenort zum anderen kopieren (Mongo ↔ SQL), mit Stillstand nur dieser Library; ersetzt den Pflicht-Umzug P7."
    status: pending
  - id: s1-austausch-dateisystem
    content: "S1 — Austausch über das Dateisystem: Library aus einem geteilten Ordner in die eigene lokale Datenbank aufnehmen und nachziehen (Twins aus Dateien, Index neu oder mitgeliefert)."
    status: pending
  - id: s2-spiegel
    content: "S2 — Spiegel in eine Datenbank des Vertrauens: zuerst Einweg (Gerät → online), Zweiweg erst mit Änderungsprotokoll je Library."
    status: pending
---

# Datenort je Library: Register zentral, Inhalte beim Anwender

Stand 05.12.2026. Analyse auf Wunsch des Owners, **Vorschlag, Abnahme offen**.
Erweitert [`offline-desktop.plan.md`](offline-desktop.plan.md) und schlägt
[ADR 0015](../../adr/0015-datenort-je-library.md) vor, der ADR 0013 in zwei
Punkten ändert.

## 1. Wunsch (Owner 05.12.2026)

1. **MongoDB bleibt.** Eine Instanz arbeitet mit MongoDB oder mit PostgreSQL;
   bestehende Libraries müssen nicht umziehen.
2. **Je Library wählbar.** Liste der Libraries, Konten und Mitgliedschaften
   werden zentral gepflegt; wo die *Inhalte* einer Library physisch liegen,
   entscheidet ihr Anwender: auf dem Server, auf einem Server seines
   Vertrauens, auf dem Gerät.
3. **Lokal mit Online-Konto.** Die Desktop-App ist mit einem Online-Konto
   verbunden (Anmeldung und Library-Liste vom Server), die Inhalte liegen
   lokal.
4. **Abgleich, perspektivisch:** lokale Datenbank in eine Online-Datenbank des
   Vertrauens spiegeln, oder ganz ohne zentrale Datenbank über das
   Dateisystem: Co-Creators nehmen die geteilten Artefakte in ihre eigene
   lokale Datenbank auf. Ein dezentrales Netz lokaler Datenbanken soll am Ende
   möglich sein.

## 2. Zielbild: drei Ebenen

| Ebene | Was | Wo | Wer entscheidet |
|---|---|---|---|
| **Register** | Konten, Libraries (Liste, Konfiguration, Datenort), Mitglieder, Einladungen, Zugangsanfragen, Speicher- und Datenbank-Verbindungen, MCP-Schlüssel, Instanz-Einstellungen | Datenbank der Instanz (Server; im Desktop-Modus `lokal` das Gerät) | Betreiber der Instanz |
| **Library-Daten** | Shadow Twins, Index (Dokumente, Abschnitte, Vektoren), Beziehungen, Sterne und Kommentare, Chats und Fragen, Vorlagen, Protokolle, Verbrauch, Erfassungen | **Datenort der Library**: Datenbank der Instanz, eine eigene Datenbank-Verbindung, oder das Gerät | Owner der Library |
| **Artefakte** | Quelldateien, Twin-Dateien, Medien | Speicher der Library (`local`, OneDrive, Nextcloud) und Medienablage (O2) | Owner der Library (gibt es schon) |

Die dritte Ebene ist seit den Speicher-Verbindungen (Teil A) und O2 schon so
gebaut. Dieser Plan macht die zweite Ebene beweglich, so wie der Speicher es
heute ist. Vorbild für die Bedienung sind die Speicher-Verbindungen:
Verbindungen gehören der Person, Geheimnisse liegen verschlüsselt im Register,
eine Library verweist auf eine Verbindung.

## 3. Bestand (gezählt am 05.12.2026)

Die Trennung ist im Code schon halb angelegt:

- **Schon je Library getrennt** (Collection mit Library-ID im Namen):
  `shadow_twins__<lib>`, die Vektor-Sammlung je Library
  (`config.chat.vectorStore.collectionName`), `doc_relations__<lib>`,
  `transcript_segments__<lib>`, `archive_item_properties__<lib>`,
  `erschliessung_verbrauch__<lib>`, `agent_view_sitzungen__<lib>`.
- **Global, aber nach `libraryId` geführt**: `templates`, `source_user_states`,
  `source_comments`, `chats`, `queries`, `aktions_protokoll`,
  `overlap_reports`, `library_verifications`, `wizard_*`, `external_jobs`,
  `event_*`.
- **Register**: `libraries`, `library_members`, `library_access_requests`,
  `storage_connections`, `mcp_account_keys`, `video_logins`, `app_config`,
  `llm_models`, `mail_log`, `kostenbelege`, `user_story_perspektiven`.
- **Naht**: 48 Dateien unter `src/lib/repositories/`, dazu Mongo-Repos in `src/lib/db/`
  (dort liegen trotz des Namens noch Mongo-Repos: `chats`, `queries`,
  `llm_models`). **79 Dateien** außerhalb der Repos greifen direkt auf
  MongoDB zu (u. a. `mcp` 8, `external-jobs` 6, `chat` 9, `graph` 4,
  `storage-remap` 4, sieben API-Routen). Die müssen hinter Repos, bevor eine
  zweite Familie sinnvoll ist.
- **Twins im Dateisystem**: Die Sync-Engine (`src/lib/shadow-twin/sync-engine`,
  Brücke `twins_synchronisieren`) kann Twins zwischen Datenbank und Speicher
  abgleichen (`repair`, `import`, `export`); `persistToFilesystem` legt sie
  als Dateien neben die Quelle. Das ist der Keim für S1.

## 4. Was sich gegenüber ADR 0013 ändert

| ADR 0013 | Neu (Vorschlag ADR 0015) |
|---|---|
| PostgreSQL statt MongoDB; MongoDB entfällt mit P7 | **Beide Familien dauerhaft**: MongoDB und SQL (PostgreSQL 18, PGlite) |
| Ein Schema, zwei Treiber | **Eine Schnittstelle je Domäne, zwei Familien**; in der SQL-Familie weiter ein Schema, zwei Treiber |
| Kein Dauer-Doppelbetrieb, jede Domäne Mongo *oder* Postgres | Je **Library** genau ein Datenort; die *Codebasis* trägt beide Umsetzungen |
| P7: Datenübernahme des Servers, Pflicht | **D4: Library umziehen**, freiwillig, je Library |
| Weg B („jedes Repo doppelt, auf Dauer“) verworfen | Wird bewusst gewählt — mit den Gegenmitteln aus Abschnitt 6 |

Damit ist auch die Lücke aus der Durchsicht vom 05.12. geschlossen
(Server liest nach P1 aus einer leeren PostgreSQL): Bestehende Libraries
bleiben auf MongoDB, bis ihr Owner sie umzieht.

## 5. Datenort im Code

- `library.datenort` im Register: `{ art: 'instanz' }` (Datenbank der
  Instanz, Standard für alle bestehenden Libraries) oder
  `{ art: 'verbindung', verbindungId }` (Datenbank-Verbindung der Person,
  Art `mongo` oder `postgres`) oder `{ art: 'geraet' }` (PGlite im
  Datenordner der Desktop-App). Fehlt der Datenort, ist das ein Fehler, kein
  Rückfall; D1 schreibt `instanz` einmalig in alle bestehenden Libraries.
- Die Instanz selbst wählt ihre Datenbank wie bisher aus der Umgebung:
  `MONGODB_URI` oder `DATABASE_URL`, **ausdrücklich eine** über
  `KS_DB_FAMILIE=mongo|sql` (fehlend oder unbekannt = Fehler, wie
  `KS_AUTH_MODE`, `KS_MEDIA_MODE`).
- Library-Repos bekommen ihre Verbindung über `datenFuer(libraryId)`; die
  Funktion liest den Datenort aus dem Register und liefert die passende
  Umsetzung der Domäne. Register-Repos sprechen immer die Instanz-Datenbank.
- Jede Domäne hat eine Schnittstelle (TypeScript-Interface, ohne `Filter`,
  `Document`, `ObjectId`) und zwei Umsetzungen. Eine **Vertragstestsuite** je
  Domäne läuft gegen beide: MongoDB im Testprozess (z. B.
  `mongodb-memory-server`, neu als Testabhängigkeit), SQL über PGlite im
  Testprozess.

## 6. Kosten und Gegenmittel

Zwei Umsetzungen je Domäne sind dauerhafte Doppelarbeit; das war der Grund,
Weg B zu verwerfen. Gegenmittel:

1. **Vertragstests statt Vertrauen**: dieselben Tests gegen beide Familien;
   eine Änderung ist erst fertig, wenn beide grün sind.
2. **Schmale Schnittstellen**: Repos liefern fachliche Funktionen
   (`listeDokumente(filter)`), keine Abfrage-Bausteine. Die Facetten-Filter
   bekommen eine eigene kleine Filtersprache, die beide Familien übersetzen
   (heute: Mongo-Filterobjekte quer durch `chat/`, `docs/route.ts`).
3. **Nicht jede Domäne braucht beide**: Register-Domänen laufen nur in der
   Familie der Instanz; die Instanz ist entweder Mongo oder SQL. Doppelt
   nötig sind nur die Library-Daten (rund 20 Domänen).
4. **Vektorsuche** ist der teuerste Teil: Atlas `$vectorSearch` gegen
   pgvector. Ein Datenort der Art `mongo` setzt eine MongoDB mit
   Vektorsuche voraus (Atlas, oder selbst betrieben mit `mongot`; Reife der
   Community-Variante vor D3 prüfen). Ohne Vektorsuche ist ein Mongo-Datenort
   ein Fehler beim Prüfen der Verbindung, kein stiller Rückfall auf
   Textsuche.

## 7. Grenzfälle (Entscheid)

- **Jobs** (`external_jobs`, `event_*`): Die Warteschlange ist heute global,
  der Worker teilt fair zwischen Libraries. Vorschlag: Jobs gehören zu den
  Library-Daten und laufen dort, wo die Daten liegen. Der Server verarbeitet
  Libraries mit Datenort `instanz` oder erreichbarer Verbindung; Libraries
  mit Datenort `geraet` verarbeitet nur die Desktop-App (eigener Pool je
  Installation, wie O3). → E12
- **Auswertungen über alle Libraries** (Verbrauch, Kosten, Admin-Übersichten,
  `bibliotheken_auflisten` mit Zahlen): zählen nur, was erreichbar ist, und
  sagen es: „3 Libraries liegen auf Geräten und sind nicht gezählt“.
- **Öffentliche Galerie und Embed** einer Library mit Datenort `geraet`: nicht
  möglich, solange kein Spiegel (S2) online liegt. Die Website-Einstellungen
  sagen das, statt eine leere Galerie zu zeigen.
- **Co-Creators**: arbeiten mit, wenn sie den Datenort erreichen (Server oder
  geteilte Verbindung) oder über S1/S2. Ein Datenort `geraet` ohne Abgleich
  heißt: allein arbeiten. Die Mitglieder-Seite sagt das.

## 8. Abgleich zwischen Datenorten (Perspektive)

| Stufe | Was | Quelle der Wahrheit | Was reist |
|---|---|---|---|
| **S0** | Kein Abgleich; Library lebt an einem Datenort | der Datenort | — |
| **S1** | Austausch über das Dateisystem, ohne zentrale Datenbank | die **Artefakte im Speicher** (Quellen, Twin-Dateien, Medien) | Dateien über OneDrive, Nextcloud oder einen geteilten Ordner; jede Kopie baut ihre lokale Datenbank daraus |
| **S2** | Spiegel in eine Datenbank des Vertrauens | der Datenort der Library | Zuerst Einweg (Gerät → online, z. B. für Publikation und Galerie); Zweiweg erst mit Änderungsprotokoll |

**S1 im Einzelnen** — der Weg, der am besten zum bestehenden Code passt:

- Twins als Dateien (`persistToFilesystem`) sind Pflicht für Libraries, die
  über das Dateisystem geteilt werden; die Sync-Engine mit `import`
  übernimmt sie in die lokale Datenbank.
- Der **Index** ist abgeleitet. Entweder baut jede Kopie ihn neu (kostet je
  Person Embedding-Aufrufe beim Secretary) oder die Embeddings reisen als
  Artefakt mit (eine Datei je Dokument neben dem Twin). → E13
- **Nicht in Dateien** liegen heute: Sterne, Kommentare, Chats, Fragen,
  Verbrauch, Jobs. Sterne und Kommentare könnten als Dateien je Person
  reisen (`.ks/kommentare/<person>.jsonl`), damit das Mitreden auch ohne
  Server geht; Chats, Fragen, Jobs und Verbrauch bleiben lokal. → E13
- **Konflikte** löst der Dateitransport (letzte Fassung je Datei); weil Twins
  und Index abgeleitet sind, lassen sie sich aus den Quellen neu erzeugen.
  Gleichzeitiges Bearbeiten desselben Twins durch zwei Personen bleibt ein
  bekanntes Risiko; ADR 0011 (Urheberschaft am Artefakt) hilft beim Erkennen.

**S2** braucht ein Änderungsprotokoll je Library (fortlaufende Nummer je
Änderung, im Datenort selbst). Innerhalb einer Familie (PGlite → PostgreSQL)
ist das deutlich einfacher als über Familien hinweg. Vorschlag: S2 nur
innerhalb der SQL-Familie, und erst nach D4. Eigenes Vorhaben.

## 9. Lokale App mit Online-Konto

Das ist Entscheid E4 (b) des Offline-Plans, jetzt genauer:

- Anmeldung über Clerk am Server (`KS_AUTH_MODE=clerk`).
- Das Register liegt auf dem Server; die App liest es **über die API des
  Servers**, nicht über eine direkte Datenbank-Verbindung (die heutige
  Desktop-App hält Mongo-Zugangsdaten des Servers — das entfällt).
- Libraries mit Datenort `geraet` liegen im PGlite der App; Libraries mit
  Datenort `instanz` bearbeitet die App über die Server-API oder gar nicht.
  Eine App, die beides direkt mischt, wäre die halbe Server-Logik doppelt.
  → E14
- Ohne Netz: lokale Libraries bleiben nutzbar; das Register gilt im zuletzt
  gelesenen Stand (nur lesend), Änderungen an Mitgliedern warten auf Netz.

## 10. Wellen (Vorschlag)

| Welle | Inhalt | Hängt an | Umfang |
|---|---|---|---|
| D0 | Entscheide E10–E15, ADR 0015 annehmen, ADR 0013 nachtragen | — | Owner |
| D1 | Register/Library-Daten markieren, `library.datenort` (alle `instanz`), `datenFuer(libraryId)`, `KS_DB_FAMILIE=mongo` überall gesetzt | D0 | 1 Welle |
| D2 | 79 Dateien hinter Repos; Repo-Signaturen ohne Mongo-Typen; Filtersprache für Facetten; Vertragstests gegen Mongo | D1 | 2–3 Wellen |
| P1–P6 | SQL-Umsetzung je Domäne neben Mongo, Vertragstests gegen beide | D2, P0 | 6–8 Wellen |
| D3 | Datenbank-Verbindungen, Datenort im Anlage-Assistenten | P2 (Register auf SQL lauffähig) | 1 Welle |
| O3 | Desktop lokal: Register und Daten im PGlite (Modus `lokal`) | P6, O1, O2 | 1–2 Wellen |
| D4 | Library umziehen (Mongo ↔ SQL) | P6 | 1 Welle |
| O4 | Desktop mit Online-Konto: Register über die Server-API, Daten `geraet` | O3, D3 | 1–2 Wellen |
| S1 | Austausch über das Dateisystem | O3, D4 | 2 Wellen |
| S2 | Spiegel | S1 | eigenes Vorhaben |

Gegenüber dem Offline-Plan kommen D1–D4 dazu (rund 5–7 Wellen); P7 als
Pflicht-Umzug entfällt. Der Server bleibt während allem auf MongoDB und
ändert sein Verhalten erst, wenn ein Owner eine Library auf einen anderen
Datenort legt.

## 11. Offene Entscheide (Owner)

| # | Frage | Empfehlung |
|---|---|---|
| E10 | Instanz wählt ihre Familie ausdrücklich (`KS_DB_FAMILIE`), oder folgt sie aus der gesetzten Variable (`MONGODB_URI` vs. `DATABASE_URL`)? | ausdrücklich, wie O1/O2 |
| E11 | Wer legt den Datenort fest: nur der Owner der Library, oder auch die Instanz (z. B. „auf diesem Server nur `instanz`“)? | Owner wählt, Instanz kann Arten sperren |
| E12 | Jobs bei den Library-Daten (läuft, wo die Daten liegen) oder zentral? | bei den Library-Daten |
| E13 | Was reist in S1 als Datei: Embeddings? Sterne und Kommentare? | Embeddings ja (spart Kosten je Person), Kommentare ja, Chats/Fragen nein |
| E14 | Desktop mit Online-Konto: Server-Libraries über die API mitbearbeiten oder nur lokale Libraries? | zuerst nur lokale; Server-Libraries im Browser |
| E15 | Mongo-Datenort nur mit Vektorsuche (Atlas oder `mongot`)? | ja, Prüfen-Knopf verlangt sie |

E1 des Offline-Plans („Weg A“) und Entscheid 2 der Analyse
(„Cutover-Fenster“) sind damit überholt; E6 (Embedding-Dimension) bleibt und
gilt je Datenort.

## 12. Risiken

- **Doppelte Pflege** bleibt die Hauptlast. Wenn sich nach P3 zeigt, dass die
  Vertragstests die Unterschiede nicht fangen, ist das der Zeitpunkt, die
  Mongo-Familie auf „nur lesend, nur Bestand“ zu stellen statt beide
  gleichwertig zu führen.
- **Facetten und Vektorsuche** sind die Stellen, an denen Mongo und SQL
  fachlich auseinanderlaufen können (Sortierung, Gleichstand, Leerwerte).
  Golden-Set (Vorhaben 2) als Prüfstein gegen beide Familien.
- **Verteilte Wahrheit**: Mit S1 gibt es mehrere Kopien einer Library. Was
  „die“ Library ist, entscheidet der Speicher, nicht eine Datenbank; das muss
  in der Oberfläche sichtbar sein (Stand der Kopie, letzter Abgleich).
- **Sicherheit**: Datenbank-Verbindungen sind Geheimnisse wie
  Speicher-Verbindungen; nie zum Client, verschlüsselt im Register.
