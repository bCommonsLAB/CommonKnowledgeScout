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
- [ ] Liegt der Bestand einer Library schon vollständig im Ordner (Twins,
      Embedding-Dateien, `library.json`), entfällt Schritt 1; das Original
      wird dann nur gelesen. So lief die Probe vom 05.12.2026 mit einer
      Library aus Prod — dort wurde nichts geschrieben.

## 1. Original in Dev vorbereiten (einziger Schritt, der in Dev schreibt)

`.env.local`: `MONGODB_DATABASE_NAME=common-knowledge-scout` (Dev). `pnpm dev`.

- [ ] Stand ansehen, liest nur:
      `pnpm tsx scripts/verzeichnis-bestand.ts --email=<owner> --libraryId=<orig> --index`
- [ ] Bestand schreiben (Twins, Embedding-Dateien, Veröffentlichungsstand im
      Frontmatter, Übersetzungen, Medien-Kopien, `library.json`, `templates/`):
      `pnpm tsx scripts/verzeichnis-bestand.ts --email=<owner> --libraryId=<orig> --index --apply`
      Bei mehr Dokumenten als eine Seite: über die Brücke
      `verzeichnis_schreiben` mit `embeddings: true, veroeffentlichung: true,
      uebersetzungen: true, medien: true` und `ab` = `weiterAb`, bis
      `weiterAb` null ist.
- [ ] Gegenprobe über die Brücke: `verzeichnis_pruefen` mit
      `embeddingsPruefen: true, veroeffentlichungPruefen: true,
      uebersetzungenPruefen: true, medienPruefen: true` — keine Zeilen mit
      `fehlt`, `veraltet`, `abweichend`, `datei-fehlt`. `medium-fehlt`
      (Verweis ohne Medium) und `nur-datei` festhalten; sie kommen nicht mit.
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

- [ ] Dev-Server stoppen. `.env.local` (hat Vorrang vor `.env`; die `.env`
      eines Worktrees kann auf Prod zeigen) braucht für eine leere Instanz:
      - `MONGODB_DATABASE_NAME=common-knowledge-scout-probe`
      - `JOBS_WORKER_POOL_ID=ks-probe` — eigener Pool, sonst zieht der
        Worker Jobs anderer Instanzen
      - `KS_MEDIA_MODE=azure` — ohne den Schalter scheitert der Twin-Import
        (Befund 05.12.: 69 Fehler)
      - `MCP_API_KEY=<zufällig, 32 Byte hex>` — Secret der Brücken-Schlüssel;
        ohne den Wert lässt sich kein Schlüssel anlegen
- [ ] Neu starten. Im Server-Log muss stehen:
      `Verbindung zu MongoDB wird hergestellt... (Datenbank: common-knowledge-scout-probe)`.
- [ ] Anmelden (dasselbe Konto). Erwartet: keine Libraries. Die Liste auf der
      Startseite stammt nicht aus der Datenbank — maßgeblich ist
      `bibliotheken_auflisten`.
- [ ] MCP-Schlüssel neu anlegen („Mein Zugang" oder per Skript über
      `createMcpAccountKey` aus `src/lib/mcp/account-key-service.ts`): Die
      Schlüssel liegen in der Datenbank, der Dev-Schlüssel gilt hier nicht.
      Brücke auf `http://localhost:3000/api/mcp/mcp` mit dem neuen Schlüssel
      richten. Den Schlüssel nie ausgeben, nur in eine Datei schreiben.
- [ ] Nur für `frage_stellen` (Schritt 7): Die leere Datenbank hat keine
      Sprachmodelle. `llm_models` aus Dev oder Prod in die Probe kopieren
      (dort nur lesen). `frage_stellen` nimmt `chat.models.chat` der
      Library, ohne dieses das Standard-Modell der App (seit Brücke 2.112.2);
      für einen fairen Vergleich `model` und `modellHerkunft` beider
      Antworten vergleichen. Dazu der lokale Secretary
      (127.0.0.1:5001); ohne VPN scheitert dort die Chat-Completion an der
      Namensauflösung, das Embedding läuft.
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
      Bereichen; `vektorSammlung` = `doc_meta__<neue Kennung>` (nie die des
      Originals, die steht als `vektorSammlungDerDatei`); `vorlagen` mit
      `nur-datei`; `twins` mit geplanten Importen.
- [ ] Dasselbe mit `schreiben: true` und `begruendung`. Erwartet:
      `einstellungen.stand` = `uebernommen`, `libraryDatei.fremdeUebernommen`
      = Kennung des Originals; `geheimnisseOhnePlatz` und `verbindungenAus`
      ansehen (Secretary- und Ingestion-Verbindung neu eintragen, falls nötig).
- [ ] `verzeichnis_pruefen`: `libraryDatei.stand` jetzt `aktuell`.
- [ ] `bibliothek_aus_verzeichnis` `schritte: [medien]` — prüfen, dann
      `schreiben: true`. Erwartet: jede Zeile `hochgeladen` (Kopie in der
      Ablage der Probe-Library), `einstellungen.umgeschrieben` = Zahl der
      Website-Bilder in den Einstellungen, `libraryDatei.geschrieben`.
      Zweiter Lauf (prüfen): alles `vorhanden`.
- [ ] `bibliothek_aus_verzeichnis` `schritte: [index]` — prüfen. Jede Zeile
      ansehen, die nicht `aufzubauen` ist (`grund`).
- [ ] Dasselbe mit `schreiben: true`, seitenweise (`ab` = `weiterAb`).
      Beim ersten Lauf legt die Anwendung den Vektor-Suchindex der neuen
      Sammlung an; scheitert das am Cluster, steht es im Fehler.
      Je Zeile: `quellen` (Quellen der Sammeldatei aus `_source_files`,
      daraus Anhänge und Folien) und `medienAusSammeldatei` (`_media_files`
      aus der Sammeldatei, wenn die Twin-Datei sie nicht trägt; daraus das
      Cover). Der Ingest lädt dabei Cover und Untertitel-Anhänge nach Azure,
      unter der Kennung der Probe-Library. Außerdem: `uebersetzungen`
      (`uebernommen` oder `keine-datei`) und `medien` (`umgeschrieben`;
      `ohneKopie` und `nichtHochgeladen` müssen fehlen).
- [ ] Zweiter Lauf `schritte: [index]` (prüfen): alles `aktuell`.

## 6. Instanzdaten

- [ ] `instanzdaten_importieren` mit der Sicherung aus Schritt 1,
      `bereiche: [sterne, kommentare]` — prüfen, dann `schreiben: true`.
      `nicht-zuordenbar` ansehen.
- [ ] Zweiter Lauf: alles `vorhanden`, nichts `neu`.

## 7. Vergleichen

- [ ] Zahl der Dokumente, publizierte Dokumente, Facetten gegen Schritt 1.
- [ ] Dieselbe Frage mit `frage_stellen` — Quellen und Antwort vergleichen.
- [ ] Je Dokument die Felder des Meta-Dokuments gegen das Original (nur
      lesend): `dokumente_auflisten` mit `lesersicht: true` zählt Cover und
      Anhänge; Zahl der Dokumente mit `coverImageUrl` und `attachments_url`
      muss gleich sein. Ein Cover aus derselben Datei trägt im Blob-Namen
      denselben Hash. Erwartet anders: `sourcePath`, Veröffentlichungsstand
      (`indexed`, `publication`) und berechnete Werte (Teppich, Ähnlichkeit,
      die die Instanz nach dem Lauf neu rechnet), Medien-Adressen (zeigen
      auf die Probe-Kennung, der Pfad dahinter ist derselbe).
- [ ] Übersetzungen: je Dokument `translations*` gleich (ohne `pending`).
      Kapitel-Vektoren: je Dokument dieselbe Zahl `chapterSummary`-Einträge
      mit denselben `chapterId` und Embeddings.
- [ ] Galerie im Browser: Cover, Website-Bilder (Logo, Hintergrund) und
      Bilder aus dem Wizard kommen aus der Ablage der Probe-Library.
- [ ] Abweichungen mit Grund festhalten (Hand-off oder Archiv), nichts von
      Hand nachbessern. Ein Feld, das nur im Original steht, ist ein Befund:
      Es lebt dann nur in der Datenbank, nicht in einer Datei.

## 8. Aufräumen

- [ ] Dev-Server stoppen; `.env.local` zurück auf `common-knowledge-scout`
      (oder löschen, wenn sie nur für die Probe angelegt war), Schlüsseldatei
      löschen.
- [ ] Datenbank `common-knowledge-scout-probe` in Atlas löschen.
- [ ] Kopie des Ordners löschen.
- [ ] In Azure die Blobs unter `<Kennung der Probe-Library>/` löschen (Cover,
      Untertitel und Medien-Kopien aus dem Aufbau, auch
      `<Kennung>/website/images/`). Vorher auflisten und prüfen, dass jeder
      Name mit dieser Kennung beginnt; Blobs des Originals liegen unter
      dessen Kennung und bleiben unberührt.
- [ ] Prüfsumme der `library.json` im Original-Ordner gegen den Stand vor der
      Probe: unverändert.
