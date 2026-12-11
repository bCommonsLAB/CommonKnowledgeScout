---
name: bruecke-ueber-das-geraet
overview: "H6 — Die MCP-Brücke der Web-Instanz leitet Werkzeug-Aufrufe für eine Büro-Library (Speichertyp helfer) an ein verbundenes Gerät derselben Person weiter; das Gerät führt sie im eigenen Prozess aus. Ein Connector, die Weiche folgt aus der Library. Zweck: die Offline-Wellen H3b, H4b, T2 und F1–F4 über die Brücke prüfbar machen."
status: gebaut
todos:
  - id: h6a-bruecke-ueber-das-geraet
    content: "H6a — Warteschlange an der Web-Instanz, Abholen und Antworten für Geräte (Geräte-Schlüssel, E22), Weiche nach Library in der Brücke, Abholer in der App mit In-Memory-MCP, lesende Geräte-Werkzeuge mit Tests, ausgefuehrtAuf in jeder Antwort."
    status: completed
  - id: h6b-bruecke-ueber-das-geraet
    content: "H6b — schreibende Werkzeuge und Aufträge über das Gerät (quelle_erschliessen, job_status …), Protokoll an der Web-Instanz, job_status mit libraryId."
    status: completed
  - id: h6c-transformation-geraet
    content: "H6c — transformation_starten über den Auftragsbauer des Dialogs (H4b-3), artefakt_lesen, twins_pruefen, index_aktualisieren; übrige Werkzeuge mit Begründung draußen."
    status: completed
---

# H6 — Brücke über das Gerät

Owner, 11.12.2026: Die Wellen der letzten Woche (H3b, H4b-1 bis H4b-4, T2,
F1–F4) sollen über die MCP-Brücke prüfbar werden. Eine Büro-Library ist ohnehin
mit der Web-Instanz verbunden; die Brücke der Web-Instanz soll deren Aufrufe an
den Rechner weiterleiten, der die Dateien hat, und dort ausführen lassen.

Gehört zum Plan [`offline-desktop`](offline-desktop.plan.md) (§6, Helfer-Wellen).

## 1. Ziel

- **Ein Connector.** Der Claude-Client spricht nur mit der Brücke der
  Web-Instanz. Ob ein Aufruf an der Web-Instanz oder auf einem Gerät läuft,
  folgt aus der Library (Speichertyp `helfer`) und dem Werkzeug, nicht aus der
  Wahl des Clients. Online und Offline lassen sich so nicht verwechseln.
- **Jede Antwort sagt, wo sie entstand:** `ausgefuehrtAuf` mit Gerätename und
  Kennung, bzw. `web`.
- **Kein Ausweichen.** Ist kein passendes Gerät da, kommt ein Fehler mit
  Klartext, nie eine Ausführung an der Web-Instanz.

## 2. Ausgangslage (Befund am Code, 11.12.2026)

- Ein Werkzeug, das die Dateien einer Büro-Library braucht, scheitert an der
  Web-Instanz: `helferOrdnerFuerZugriff` wirft „Die Web-Instanz liest sie nicht
  selbst“ (`src/lib/verbindung/helfer-ordner.ts`, über
  `src/lib/storage/storage-factory-server.ts` Treiber `helfer`).
- Was nur die Datenbank der Web-Instanz braucht, läuft schon: Index (E17 a),
  `dokumente_auflisten`, `dokument_lesen`, `frage_stellen`, `seite_pruefen`.
- Die Leitung geht nur vom Gerät zur Web-Instanz: `POST /api/geraete/fern`
  (`src/lib/geraete/fern-route.ts`), Client `src/lib/verbindung/fern-client.ts`.
  Der Geräte-Schlüssel erreicht nach ADR 0008 (Nachtrag 07.12.2026) nur diese
  Route.
- Aufträge einer Büro-Library liegen in der Datenbank des Geräts (H4b);
  `job_status` an der Web-Instanz findet sie nicht.
- In der App ist `/api/mcp` im Modus `lokal` gesperrt
  (`src/lib/auth/mehrere-nutzer-pfade.ts`). Das bleibt so: H6 öffnet auf dem
  Gerät keine Route.

## 3. Entscheid E22 (Owner 11.12.2026, mit dem Auftrag zur Welle)

Der Geräte-Schlüssel erreicht zusätzlich zwei Routen der Gegenrichtung,
**Abholen** und **Antworten**, nur für Aufträge, die an genau dieses Gerät
gerichtet sind. Nachtrag zu ADR 0008 in dieser Welle. Aufträge gehen nur an
Geräte der Person, deren MCP-Kontoschlüssel den Aufruf stellt. Die Web-Instanz
prüft das Recht des Werkzeugs vor der Weiterleitung wie bisher; das Gerät
arbeitet danach mit seinen eigenen Wegen (Fern-Aufrufe mit Rechteprüfung je
Aufruf). Der Schlüssel bringt weiterhin keine eigenen Rechte mit.

## 4. Bausteine

**B1 Warteschlange (Web-Instanz).** Repo nach
`docs/architecture/mongodb-repository-pattern.md`, Schnittstelle ohne
Treiber-Formen (Leitplanke aus `zielbild-betriebsarten`). Je Auftrag:
Kennung, Gerät, Person, Library, Werkzeug, Argumente, Zustand (`wartend`,
`abgeholt`, `fertig`, `abgelaufen`), Ergebnis, Zeiten, Ablauf (TTL).
Abholen markiert atomar, damit nichts doppelt läuft. Obergrenze für das
Ergebnis; darüber ein Fehler mit Größe statt Kürzung.

**B2 Routen für das Gerät.** `POST /api/geraete/bruecke/abholen`: Long-Poll
(rund 25 s), liefert höchstens einen Auftrag dieses Geräts; meldet dabei den
Herzschlag und die Büro-Libraries, für die das Gerät einen geprüften Ordner
hat. `POST /api/geraete/bruecke/antwort`: Ergebnis zu einem Auftrag dieses
Geräts. Nur Geräte-Schlüssel (MCP-Schlüssel und Clerk abgelehnt), fremder
Auftrag 403. Nie im Protokoll: Schlüssel, Inhalte von Dateien.

**B3 Weiche in der Brücke.** Eine Stelle in `src/lib/mcp/` (z. B. ein Umschlag
beim Registrieren), nicht in jedem Werkzeug. Regel: Library vom Typ `helfer`
und Werkzeug in `GERAETE_WERKZEUGE` → Auftrag einstellen und auf die Antwort
warten (Zeitlimit; danach Fehler mit Auftrags-Kennung). Sonst wie bisher.
Gerätewahl: genau ein Gerät der Person ist online und hat den Ordner → dieses;
keins → Fehler „kein Gerät für diese Library online (letzter Kontakt …)“;
mehrere → Fehler mit Liste, der Aufrufer gibt `geraet` mit (neuer optionaler
Parameter an den weitergeleiteten Werkzeugen).

**B4 Abholer in der App.** Läuft im Next-Prozess der App, nur mit Geräte-Brücke
und gespeicherter Verbindung (Start neben dem Worker, `src/instrumentation.ts`).
Führt den Auftrag mit denselben Werkzeugen aus: `registerKnowledgeScoutTools`
auf einem `McpServer` im Speicher (In-Memory-Transport des SDK) in
`runWithMcpUser` mit der Person, als die die App bei einer verbundenen Library
handelt (prüfen: `src/lib/geraete/person-der-sitzung.ts`, H2). Nur Libraries,
die die App aus der Verbindung kennt und deren Ordner geprüft ist; sonst
Fehler mit dem Klartext von `helfer-ordner.ts`. Wenige Aufträge gleichzeitig.

**B5 Liste `GERAETE_WERKZEUGE`.** Jedes Werkzeug einzeln prüfen und mit Test
aufnehmen. Kandidaten: `ordner_listen`, `pfad_aufloesen`, `stat`,
`datei_lesen`, `datei_binaer_lesen`, `datei_anlegen`, `datei_schreiben`,
`datei_patchen`, `datei_binaer_anlegen`, `ordner_anlegen`, `verschieben`,
`kopieren`, `quelle_erschliessen`, `transformation_starten`,
`sammeldatei_anlegen`, `index_aktualisieren`, `job_status`, `job_liste`,
`job_abbrechen`, `twins_pruefen`, `bestand_pruefen`, `freigabe_wechseln`,
`artefakt_lesen`. An der Web-Instanz bleiben: Fragen, Galerie, Seite,
Veröffentlichung, Konfiguration, Bilder der Medienablage. Ein Werkzeug, das
Dateien braucht und auf dem Gerät nicht trägt, meldet bei einer Büro-Library
laut, dass es dort nicht geht.

**B6 Sichtbarkeit.** `bruecke_info` nennt die Geräte der Person (Name,
Kennung, letzter Kontakt, bediente Libraries). `bibliotheken_auflisten` nennt
je Library, wo die Dateien liegen (`web` oder `helfer`). Werkzeugsatz-Version,
`TOOL_NAMES` und `NEU_IN_VERSION` in `src/lib/mcp/tools-info.ts` nachziehen.

**B7 Protokoll.** Die `begruendung` schreibt die Web-Instanz wie bisher ins
Aktions-Protokoll, ergänzt um `ausgefuehrtAuf`.

## 5. Was H6 nicht abdeckt

- Rein lokale Libraries (Me): Die Web-Instanz kennt sie nicht.
- Klicks in der App (Verbinden, Ordner wählen, Kennungsprüfung beim Öffnen,
  Panel): weiter Handtest.
- Ein schlafendes oder geschlossenes Gerät: Zeitlimit mit Klartext.

## 6. Tests (Pflicht)

- Weiche: `helfer` + Liste → weiter; anderer Typ oder Werkzeug nicht auf der
  Liste → an der Web-Instanz.
- Gerätewahl: kein, ein, mehrere Geräte; `geraet` passt nicht.
- Routen: MCP-Schlüssel abgelehnt, fremdes Gerät und fremder Auftrag 403,
  abgelaufener Auftrag, doppeltes Abholen unmöglich, zu großes Ergebnis.
- Abholer: führt ein Werkzeug im Speicher aus; lehnt eine unbekannte oder
  nicht geprüfte Library mit Klartext ab.
- Gates: `pnpm test`, `pnpm lint`, Typprüfung nach `AGENTS.md` (vorher/nachher).

## 7. Live-Prüffall (Owner)

Büro-Library „Test Büro“ aus dem Handbuch, App verbunden, Ordner gewählt.
Aus einer Cloud-Sitzung: `bruecke_info` zeigt das Gerät; `ordner_listen`
antwortet mit `ausgefuehrtAuf` = Rechner; `quelle_erschliessen` legt einen
Auftrag auf dem Gerät an, `job_status` findet ihn über die Weiche; die
Ergebnisse (Twins, Index) sind an der Web-Instanz sichtbar. App geschlossen →
Fehler mit letztem Kontakt. Zweiter Rechner → Fehler mit Liste, dann mit
`geraet`.

## 8. Umfang und Grenzen der PR

Eine Welle; wird sie größer als die PR-Grenzen in `AGENTS.md`, Schnitt in
H6a (B1–B4, B6, lesende Werkzeuge) und H6b (schreibende Werkzeuge und
Aufträge). Betroffene Pfade: `src/lib/mcp/**`, `src/lib/geraete/**`,
`src/app/api/geraete/**`, `src/lib/verbindung/**`, `src/lib/repositories/**`,
`src/instrumentation.ts`, `docs/adr/0008-deployment-ziele.md`.

## 9. Gebaut (H6a, 11.12.2026)

Zweig `claude/h6-bruecke-ueber-das-geraet`. Geschnitten nach §8: H6a bringt
B1–B4, B6, B7, den Nachtrag zu ADR 0008 und die **lesenden** Werkzeuge;
schreibende Werkzeuge und Aufträge folgen mit H6b (Gründe unten).

- **B1 Warteschlange:** `src/lib/repositories/bruecken-auftraege-*.ts`
  (Schnittstelle ohne Treiber-Formen, MongoDB; unter PostgreSQL wirft die
  Wahl mit Klartext). Sammlungen `bruecken_auftraege` (TTL auf `loeschenAm`,
  eine Stunde) und `geraete_herzschlag`. Argumente und Ergebnis als JSON-Text.
  Abholen setzt `abgeholt` mit `findOneAndUpdate` atomar. Auftrag gilt 60 s;
  Ergebnis höchstens 10 MB, darüber ein Fehler mit Größe (413), keine Kürzung.
  Dienst: `src/lib/geraete/bruecke-auftrag.ts`.
- **B2 Routen:** `POST /api/geraete/bruecke/abholen` (Long-Poll 25 s,
  Herzschlag mit den gemeldeten Büro-Libraries) und
  `POST /api/geraete/bruecke/antwort` (`src/lib/geraete/bruecke-routen.ts`).
  Nur Geräte-Schlüssel; fremder Auftrag 403, abgelaufen 410, unbekannt 404,
  nicht abgeholt 409. Beide in `routen-ohne-sitzung.ts`.
- **B3 Weiche:** `src/lib/mcp/geraete-weiche.ts`, ein Umschlag um
  `server.registerTool`, nur an der Web-Instanz
  (`src/app/api/mcp/[transport]/route.ts`). `helfer` + Liste → Recht
  (`requireLibrary`), Gerätewahl (`geraete-wahl.ts`), Auftrag, Warten
  (50 s), sonst wie bisher. Neuer optionaler Parameter `geraet` an den
  weitergeleiteten Werkzeugen; bei anderen Libraries ein Fehler.
  `ausgefuehrtAuf` (`ausgefuehrt-auf.ts`) in jeder JSON-Objekt-Antwort und in
  `_meta` jeder Antwort; Fehler eines Geräts nennen es im Text. Ein Werkzeug
  außerhalb der Liste, das an einer Büro-Library scheitert, bekommt den
  Zusatz „läuft bei einer Büro-Library nicht über das Gerät“.
- **B4 Abholer:** `src/lib/verbindung/bruecken-abholer.ts` (zwei Schleifen,
  Start in `src/instrumentation.ts` nur in der Node-Laufzeit und nur mit
  Geräte-Brücke) und `bruecken-ausfuehrung.ts` (`McpServer` +
  `InMemoryTransport` des SDK, `registerKnowledgeScoutTools`,
  `runWithMcpUser`). **Befund zur Person:** Die App handelt bei verbundenen
  Libraries als `LOCAL_OWNER_EMAIL` (wie `fern-lesen.ts`); die Web-Instanz
  setzt bei jedem Fern-Aufruf die Person des Geräte-Schlüssels ein.
  `person-der-sitzung.ts` ist die Clerk-Anmeldung der Web-Instanz und hier
  nicht der Weg. Der In-Memory-Transport trägt den Kontext von
  `runWithMcpUser` bis in die Werkzeuge (Test).
- **B5 Liste:** `src/lib/mcp/geraete-werkzeuge.ts` — `ordner_listen`,
  `pfad_aufloesen`, `stat`, `datei_lesen`, `datei_binaer_lesen`,
  `speicher_info`; jedes einzeln geprüft gegen einen echten Ordner mit
  bestandener Kennungsprüfung
  (`tests/unit/mcp/geraete-werkzeuge-auf-dem-geraet.test.ts`).
- **B6:** `bruecke_info` → `geraete` (Name, Kennung, online, letzter
  Kontakt, bediente Libraries, `werkzeugeAufDemGeraet`);
  `bibliotheken_auflisten` → `dateienLiegen` (`web` | `helfer`). Werkzeugsatz
  2.119.0.
- **B7:** Weitergeleitete Aufrufe mit `begruendung` schreibt die Web-Instanz
  ins Aktions-Protokoll, neues Feld `ausgefuehrtAuf` (Test mit Stummel; in
  H6a trägt kein Werkzeug der Liste eine Begründung).

**Warum H6b getrennt:** (1) `job_status` hat nur `jobId`; die Weiche kennt die
Library nicht und braucht einen Weg (Auftrag → Gerät merken oder `libraryId`
als Parameter). (2) Schreibende Werkzeuge protokollieren auf dem Gerät über
`mitProtokoll` in eine MongoDB-Sammlung, die es dort nicht gibt; der Eintrag
gehört an die Web-Instanz (B7 ist dafür vorbereitet). (3) Die Rechte zum
Schreiben (Eigenes/Mitgestalten) prüft heute das Werkzeug selbst; vor der
Weiterleitung braucht die Weiche dafür eine Stufe je Werkzeug. (4)
`quelle_erschliessen` legt Aufträge über `geraet-auftrag-pruefen.ts` an; ob
der Weg aus dem MCP-Werkzeug dorthin führt, ist je Werkzeug zu prüfen.

**Offen:** Nicht live geprüft (App, zwei Rechner). `pnpm build` nicht
gelaufen; der Abholer zieht über `instrumentation.ts` die Werkzeuge in den
Server-Teil der App (Schicht `instrument` gehört zu `serverOnly`, also geht
`server-only`). Warteschlange nur mit MongoDB.

## 10. Gebaut (H6b, 11.12.2026)

Zweig `claude/h6b-bruecke-schreiben-auftraege` (setzt auf H6a auf). Löst die
vier Gründe aus §9:

- **Recht vor der Weiterleitung:** `GERAETE_WERKZEUGE` ist eine Liste mit
  Rechtestufe je Werkzeug (`lesen` | `mitgestalten`). Die Weiche prüft sie mit
  `libraryMitRecht` aus `fern-rechte.ts` (dieselbe Prüfung wie die
  Fern-Route), bevor sie einstellt; ohne Recht ein Fehler, kein Auftrag.
- **Protokoll an der Web-Instanz:** Auf dem Gerät führt der Abholer jeden
  Auftrag in `protokollBeiDerWebInstanz` aus; `mitProtokoll` schreibt dann
  ausdrücklich nicht. Den Eintrag schreibt die Web-Instanz (B7) mit
  `ausgefuehrtAuf`, `pfad`, `sourceId`, `folderId`.
- **`job_status` ohne Library:** neuer optionaler Parameter `libraryId`. Mit
  ihm leitet die Weiche bei einer Büro-Library ans Gerät weiter, und der
  Auftrag muss zu dieser Library gehören. Ohne ihn sucht die Web-Instanz nur
  bei sich; ein unbekannter Auftrag nennt den Weg („Büro-Library: mit
  libraryId erneut“). Kein Merken von `jobId`s, kein Raten.
- **Auftragsweg:** `quelle_erschliessen` legt den Auftrag auf dem Gerät über
  `ExternalJobsRepository.create` → `verlangeAnlegenHier` →
  `pruefeAuftragAufDemGeraet` an, denselben Weg wie die App (Audio, Video, PDF,
  Office). Getestet mit PGlite: Auftrag in der Datenbank des Geräts, im Pool
  der Installation; `job_status`, `job_liste`, `job_abbrechen` finden ihn.

**Neu auf der Liste** (je ein Test gegen echten Ordner bzw. PGlite,
`tests/unit/mcp/geraete-werkzeuge-schreiben.test.ts`,
`geraete-werkzeuge-auftraege.test.ts`): `datei_anlegen`, `datei_schreiben`,
`datei_patchen`, `datei_binaer_anlegen`, `ordner_anlegen`, `verschieben`,
`kopieren` (Mitgestalten); `quelle_erschliessen`, `job_abbrechen`
(Mitgestalten); `job_status`, `job_liste` (Lesen). Werkzeugsatz 2.120.0.

**Befund nebenbei:** `verschieben` las nach Umzug und Umbenennen die alte
Kennung und meldete bei pfadbasierten Kennungen (Ordner auf dem Gerät, auch
lokale Libraries) „Datei nicht gefunden“, obwohl verschoben war. Jetzt nach
dem Umzug neu aufgelöst, nach dem Umbenennen dessen Ergebnis.

**Nicht auf der Liste:** `transformation_starten` (Auftrag der Art `text`,
den das Gerät nach H4b ablehnt); `sammeldatei_anlegen`, `index_aktualisieren`,
`twins_pruefen`, `bestand_pruefen`, `freigabe_wechseln`, `artefakt_lesen`
(auf dem Gerät nicht geprüft). Sie laufen an der Web-Instanz und scheitern
dort laut, wo sie die Dateien bräuchten.

**Offen:** Live-Prüfung (§7: `quelle_erschliessen` → `job_status` mit
`libraryId` → Twins und Index an der Web-Instanz); `pnpm build`; die Liste
der nicht geprüften Werkzeuge; Transformation einer vorhandenen Datei auf dem
Gerät (Auftragsart `text`, H4b).

## 11. Gebaut (H6c, 11.12.2026)

Zweig `claude/h6c-transformation-geraet` (setzt auf H6b auf).

- **Transformation ohne Doppelweg:** Der Auftragsbauer des
  Transformations-Dialogs (`createJobForItem`) lag unexportiert in der Route
  `/api/pipeline/process`. Er steht jetzt unverändert in
  `src/lib/pipeline/pipeline-auftrag.ts` (+ `-hilfen.ts`); Route und Brücke
  nutzen ihn. `transformation_starten` fragt `ausfuehrungsOrt` (dieselbe Naht
  wie die Start-Route): auf dem Gerät `transformation-geraet.ts` mit
  Auftragsart der Quelle, Phasen `extract: false, template: true`, Policy
  `metadata` `do`/`force` nach der bestehenden Erzwingen-Regel, optional
  Index. Das ist der Weg aus H4b-3 (Vorlage mit Ticket der Web-Instanz). An
  der Web-Instanz bleibt der Text-Auftrag unverändert.
- **Fehler statt Ausweichen:** Markdown/Sammeldatei (Auftragsart `text`) →
  Klartext; ohne Transkript kein Auftrag; ein Cover-Bild lehnt
  `pruefeAuftragAufDemGeraet` ab (der Bauer verlangt keins).
- **Neu auf der Liste**, je mit Gerätetest
  (`tests/unit/mcp/geraete-werkzeuge-auftraege.test.ts`):
  `transformation_starten`, `index_aktualisieren` (Mitgestalten),
  `artefakt_lesen`, `twins_pruefen` (Lesen). Werkzeugsatz 2.121.0.
- **Draußen mit Grund:** `sammeldatei_anlegen` (transformiert als Auftrag der
  Art `text`), `bestand_pruefen` (auf dem Gerät eine Domäne ohne Weg über die
  Web-Instanz; bräuchte einen Fern-Aufruf), `freigabe_wechseln` (löscht in
  der Medienablage der Web-Instanz; auf dem Gerät träfe es die eigene
  Ablage).

**Offen:** Live-Prüfung (Transformation einer erschlossenen Audiodatei auf
„Test Büro“, danach Index); Markdown-Transformation auf dem Gerät
(Auftragsart `text` in H4b); die drei Werkzeuge oben; `pnpm build`.
