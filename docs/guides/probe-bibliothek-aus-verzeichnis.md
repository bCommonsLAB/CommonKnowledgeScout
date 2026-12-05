# Probe: Library aus dem Ordner aufbauen (ADR 0015, Stufe 2)

Checkliste für eine lokale Session. Ziel: eine bestehende Library in einer
**leeren Instanz** aus ihrem Ordner aufbauen und mit dem Original
vergleichen — ohne die Datenbanken für Dev und Prod anzufassen.

Grundsatz: Die leere Instanz ist dieselbe Anwendung mit einer **eigenen
Datenbank** im selben MongoDB-Cluster (`MONGODB_DATABASE_NAME`). Alles, was
die Anwendung speichert, liegt in dieser Datenbank. Vor jedem Schreiben gilt
das [Verifikations-Playbook](verification-playbook.md): erst prüfen, dann
schreiben.

## 0. Vorbereitung

- [ ] Branch mit Stufe 2 ausgecheckt, `pnpm install`, `pnpm vitest run tests/unit/library tests/unit/mcp` grün.
- [ ] Eine **kleine** Library in Dev gewählt (wenige Dokumente, mindestens
      eines publiziert, ein paar Sterne und ein Kommentar). Speicher am
      besten `local` — dann ist die Kopie in Schritt 2 ein Ordner-Kopieren.
- [ ] Notiert: `libraryId` des Originals, Pfad des Ordners, Embedding-Modell
      der Library (`konfiguration_lesen`, Bereich chat).

## 1. Original in Dev vorbereiten (einziger Schritt, der in Dev schreibt)

`.env.local`: `MONGODB_DATABASE_NAME=common-knowledge-scout` (Dev). `pnpm dev`.

- [ ] Stand ansehen, liest nur:
      `pnpm tsx scripts/verzeichnis-bestand.ts --email=<owner> --libraryId=<orig> --index`
- [ ] Bestand schreiben (Twins, Embedding-Dateien, Veröffentlichungsstand im
      Frontmatter, `library.json`, `templates/`):
      `pnpm tsx scripts/verzeichnis-bestand.ts --email=<owner> --libraryId=<orig> --index --apply`
      Bei mehr Dokumenten als eine Seite: über die Brücke
      `verzeichnis_schreiben` mit `embeddings: true, veroeffentlichung: true`
      und `ab` = `weiterAb`, bis `weiterAb` null ist.
- [ ] Gegenprobe über die Brücke: `verzeichnis_pruefen` mit
      `embeddingsPruefen: true, veroeffentlichungPruefen: true` — keine
      Zeilen mit `fehlt`, `veraltet`, `abweichend`, `datei-fehlt`.
      Was als `nicht-belegbar` steht, kommt beim Aufbau nicht mit (erst
      `index_aktualisieren` im Original).
- [ ] Instanzdaten sichern: `instanzdaten_exportieren` mit
      `bereiche: [sterne, kommentare]` in einen Ordner **außerhalb** des
      Library-Ordners. Dateiname notieren.
- [ ] Zum Vergleich festhalten: Zahl der Dokumente (`dokumente_auflisten`),
      welche publiziert sind, Facetten-Werte, eine Frage mit `frage_stellen`
      samt Antwort.

## 2. Ordner kopieren

- [ ] Den ganzen Library-Ordner kopieren, samt `.knowledgescout/`,
      `templates/` und den Twin-Ordnern `_<datei>/`. Die Probe arbeitet
      **nur auf der Kopie**.

## 3. Leere Instanz starten

- [ ] Dev-Server stoppen. In `.env.local` nur ändern:
      `MONGODB_DATABASE_NAME=common-knowledge-scout-probe`. Neu starten.
- [ ] Anmelden (dasselbe Konto). Erwartet: keine Libraries.
- [ ] MCP-Schlüssel neu anlegen („Mein Zugang"): Die Schlüssel liegen in der
      Datenbank, der Dev-Schlüssel gilt hier nicht. Brücke auf
      `http://localhost:3000/api/mcp/mcp` mit dem neuen Schlüssel richten.
- [ ] Ab hier vor jedem Schritt prüfen, dass die Brücke an der
      Probe-Instanz hängt (`bibliotheken_auflisten` zeigt nur Probe-Libraries).

## 4. Library auf die Kopie anlegen

- [ ] `bibliothek_anlegen` mit Speicher `local` auf den kopierten Ordner.
- [ ] Erwartet in der Antwort: `libraryDatei.geschrieben: false` mit
      `fremdeKennung` = `libraryId` des Originals. Die `library.json` der
      Kopie bleibt unverändert (seit Stufe 2 wird die Datei einer anderen
      Library nie überschrieben).
- [ ] `verzeichnis_pruefen`: `libraryDatei.stand` ist `fremd`.

## 5. Aufbauen (immer erst prüfen, dann schreiben)

- [ ] `bibliothek_aus_verzeichnis` `schritte: [einstellungen, vorlagen, twins]` — prüfen.
      Erwartet: `einstellungen.stand` = `abweichend` mit `id` und den
      Bereichen; `vorlagen` mit `nur-datei`; `twins` mit geplanten Importen.
- [ ] Dasselbe mit `schreiben: true` und `begruendung`. Erwartet:
      `einstellungen.stand` = `uebernommen`, `libraryDatei.fremdeUebernommen`
      = Kennung des Originals; `geheimnisseOhnePlatz` und `verbindungenAus`
      ansehen (Secretary- und Ingestion-Verbindung neu eintragen, falls nötig).
- [ ] `verzeichnis_pruefen`: `libraryDatei.stand` jetzt `aktuell`.
- [ ] `bibliothek_aus_verzeichnis` `schritte: [index]` — prüfen. Jede Zeile
      ansehen, die nicht `aufzubauen` ist (`grund`).
- [ ] Dasselbe mit `schreiben: true`, seitenweise (`ab` = `weiterAb`).
      Beim ersten Lauf legt die Anwendung den Vektor-Suchindex der neuen
      Sammlung an; scheitert das am Cluster, steht es im Fehler.
- [ ] Zweiter Lauf `schritte: [index]` (prüfen): alles `aktuell`.

## 6. Instanzdaten

- [ ] `instanzdaten_importieren` mit der Sicherung aus Schritt 1,
      `bereiche: [sterne, kommentare]` — prüfen, dann `schreiben: true`.
      `nicht-zuordenbar` ansehen.
- [ ] Zweiter Lauf: alles `vorhanden`, nichts `neu`.

## 7. Vergleichen

- [ ] Zahl der Dokumente, publizierte Dokumente, Facetten gegen Schritt 1.
- [ ] Dieselbe Frage mit `frage_stellen` — Quellen und Antwort vergleichen.
- [ ] Galerie im Browser: Cover und Bilder. Cover-Bilder, Website-Bilder und
      Bilder aus dem Erfassungs-Wizard liegen nur in Azure, nicht im
      Ordner; sie erscheinen, weil die Probe dasselbe Azure nutzt.
- [ ] Abweichungen mit Grund festhalten (Hand-off oder Archiv), nichts von
      Hand nachbessern.

## 8. Aufräumen

- [ ] `.env.local` zurück auf `common-knowledge-scout`.
- [ ] Datenbank `common-knowledge-scout-probe` in Atlas löschen.
- [ ] Kopie des Ordners löschen. In Azure bleiben Bilder unter der Kennung
      der Probe-Library liegen (nur Zusatz, nichts überschrieben).
