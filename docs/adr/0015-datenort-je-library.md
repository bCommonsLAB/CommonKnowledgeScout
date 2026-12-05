# ADR 0015 — Datenort je Library, MongoDB und PostgreSQL dauerhaft

- **Status**: Vorgeschlagen (05.12.2026, wartet auf Abnahme durch den Owner)
- **Datum**: 2026-12-05
- **Ändert**: [ADR 0013](0013-datenhaltung-postgresql.md) in zwei Punkten
  („MongoDB entfällt mit P7“, „kein Dauer-Doppelbetrieb“)
- **Kontext**: Plan [`datenort-je-library`](../plans/geplant/datenort-je-library.plan.md),
  Plan [`offline-desktop`](../plans/geplant/offline-desktop.plan.md).
  Owner-Wunsch vom 05.12.2026: Eine Instanz soll mit MongoDB oder PostgreSQL
  arbeiten können, bestehende Libraries müssen nicht umziehen, und je Library
  entscheidet ihr Anwender, wo die Inhalte physisch liegen — bis hin zu
  lokalen Datenbanken, die sich über das Dateisystem austauschen.

## Entscheidung

- **Drei Ebenen.** *Register* (Konten, Libraries, Mitglieder, Einladungen,
  Verbindungen, Schlüssel, Instanz-Einstellungen) liegt in der Datenbank der
  Instanz. *Library-Daten* (Twins, Index, Beziehungen, Sterne, Kommentare,
  Chats, Fragen, Vorlagen, Protokolle, Jobs) liegen am **Datenort der
  Library**. *Artefakte* liegen im Speicher der Library und in der
  Medienablage, wie bisher.
- **Datenort je Library**, im Register gespeichert: `instanz`, eine
  Datenbank-Verbindung der Person (`mongo` oder `postgres`), oder `geraet`
  (PGlite der Desktop-App). Fehlt er, ist das ein Fehler, kein Rückfall.
- **Zwei Familien dauerhaft.** MongoDB und SQL (PostgreSQL 18 auf Servern,
  PGlite auf dem Gerät). Jede Domäne der Library-Daten hat eine Schnittstelle
  ohne Mongo-Typen und je Familie eine Umsetzung; dieselben Vertragstests
  laufen gegen beide. Register-Domänen laufen in der Familie der Instanz,
  ausdrücklich gewählt (`KS_DB_FAMILIE=mongo|sql`).
- **Innerhalb der SQL-Familie gilt ADR 0013 weiter**: ein Schema, zwei
  Treiber, `src/lib/db/` als Einstieg, Migrationen im Repo.
- **Kein Pflicht-Umzug.** P7 („Datenübernahme des Servers“) entfällt als
  Pflicht; stattdessen kann ein Owner eine Library umziehen (Welle D4).
- **Abgleich** zwischen Datenorten ist Perspektive, in Stufen: S1 über die
  Artefakte im Speicher (ohne zentrale Datenbank), S2 als Spiegel mit
  Änderungsprotokoll, zuerst nur innerhalb der SQL-Familie.

## Begründung

- Anwender sollen selbst entscheiden, wo ihre Inhalte liegen (eigener Server,
  Gerät), ohne auf die gemeinsame Verwaltung von Konten und Mitgliedschaften
  zu verzichten.
- Der Bestand auf MongoDB bleibt ohne Umstellungsfenster lauffähig; das
  Risiko verteilt sich auf einzelne, freiwillige Umzüge.
- Die Speicher-Verbindungen (Teil A) und die Medienablage (O2) haben dieselbe
  Trennung für Dateien schon gebaut; die Datenhaltung folgt dem Muster.

## Konsequenzen

- Dauerhafte Doppelpflege der Library-Domänen in zwei Familien. Gegenmittel:
  schmale fachliche Schnittstellen, Vertragstests, eine eigene Filtersprache
  für Facetten, Golden-Set gegen beide Familien. Zeigt sich nach P3, dass das
  nicht trägt, wird die Mongo-Familie auf Bestand (nur lesend) gestellt —
  dafür braucht es dann einen neuen ADR.
- Vor der zweiten Familie müssen die direkten Mongo-Zugriffe außerhalb der
  Repos (79 Dateien) hinter Repos (Welle D2).
- Ein Mongo-Datenort braucht Vektorsuche (Atlas oder `mongot`).
- Auswertungen über alle Libraries zählen nur erreichbare Datenorte und sagen
  es; öffentliche Galerie und Embed brauchen einen erreichbaren Datenort.
- Offen im Plan: E10–E15.
