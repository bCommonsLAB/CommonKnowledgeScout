# ADR 0015 — Die Datei ist die Wahrheit, die Datenbank ist je Instanz abgeleitet

- **Status**: Akzeptiert (Owner 05.12.2026), Umsetzung geplant (Stufen 1–6)
- **Datum**: 2026-12-05
- **Ändert**: [ADR 0013](0013-datenhaltung-postgresql.md) („MongoDB entfällt
  mit P7“, Pflicht-Datenübernahme)
- **Kontext**: Plan [`library-lebenszyklus`](../plans/geplant/library-lebenszyklus.plan.md),
  Plan [`offline-desktop`](../plans/geplant/offline-desktop.plan.md).
  Owner-Vorgabe vom 05.12.2026: Eine Library soll zwischen eigener
  Desktop-App (Me), mehreren Desktops an einem geteilten Ordner (We) und der
  Web-Instanz (Us) wechseln können. Abgleich immer über das Dateisystem; der
  Raum We arbeitet by design nur mit dezentralen, lokalen Datenbanken.

## Entscheidung

- **Die Datei ist die Wahrheit.** Was eine Library ausmacht — Quellen,
  Twins, Medien, Vorlagen, Einstellungen (ohne Geheimnisse), Embeddings,
  Veröffentlichungsstand — liegt als Datei in ihrem Ordner.
- **Jede Instanz hat ihre eigene Datenbank** als abgeleiteten Index. Sie
  baut ihn aus dem Ordner und zieht Änderungen nach, ohne Sprachmodell- und
  Embedding-Aufrufe.
- **Abgleich nur über das Dateisystem.** Keine Instanz greift auf die
  Datenbank einer anderen zu.
- **Daten je Instanz** (Mitglieder, Sterne, Kommentare, Chats, Fragen,
  Verbrauch) leben zur Laufzeit nur in der Instanz. Sie lassen sich je Library
  bewusst exportieren und in eine neue Instanz importieren (Plan, UC14, E16);
  Jobs und Caches reisen nicht. Sterne und Kommentare können im Raum We als
  Dateien je Person reisen (Plan, E13).
- **Embeddings** liegen als Datei je Dokument und Modell im Twin-Ordner der
  Quelle, mit kurzem Namen aus Anbieter und Modell (ohne den Dateinamen der
  Quelle); der Kopf
  nennt Anbieter, Modell und Dimension. Sätze verschiedener Modelle dürfen
  nebeneinander liegen; die Library wählt, welcher gilt (Plan, E19).
- **Offline First in KnowledgeScout:** Lesen, Stöbern, Bearbeiten und
  Aufbauen aus dem Ordner gehen immer ohne Netz. Was ein Modell braucht,
  läuft über eine einstellbare Adresse, ohne festen Anbieter; eine
  Volltextsuche ohne Modell steht sichtbar als zweite Ebene bereit (Plan,
  E20). Was der Secretary-Dienst dafür leistet, ist eigene Entwicklung.
- **Familien**: Der Server bleibt auf MongoDB, die Desktop-App nutzt PGlite.
  Innerhalb der SQL-Familie gilt ADR 0013 (ein Schema, zwei Treiber,
  `src/lib/db/`). Ein späterer Wechsel des Servers auf PostgreSQL ist ein
  Neuaufbau aus dem Ordner, keine Datenübernahme; ob und wann, entscheidet
  der Owner (Plan, E12).

## Begründung

- Minimum an Komplexität: kein Datenort je Library, keine
  Datenbank-Verbindungen, keine Replikation zwischen Datenbanken. Der
  Transport (OneDrive, Nextcloud, geteilter Ordner) existiert schon.
- Eine Library ist ohne Datenbank sicherbar und wiederherstellbar.
- Die Speicher-Abstraktion, Twins im Dateisystem (`persistToFilesystem`),
  die Sync-Engine und der Config-Export sind dafür schon vorhanden.

## Konsequenzen

- Neue Dateien im Library-Ordner: `.knowledgescout/library.json`,
  Embeddings je Dokument; Vorlagen werden als Datei maßgeblich.
- `persistToFilesystem` wird Pflicht; Bestand ohne Twin-Dateien wird
  einmalig ins Verzeichnis geschrieben.
- Neues Werkzeug „Library aus Verzeichnis aufbauen / nachziehen“, zuerst auf
  dem Server mit MongoDB.
- Solange Server und Desktop verschiedene Familien nutzen, gibt es die
  Domänen einer Instanz zweimal, mit Vertragstests gegen beide.
- Im Raum We gilt „letzte Fassung gewinnt“ des Dateitransports; Urheberschaft
  (ADR 0011) und Konfliktanzeige werden nötig.
