---
name: bruecke-ueber-das-geraet
overview: "H6 — Die MCP-Brücke der Web-Instanz leitet Werkzeug-Aufrufe für eine Büro-Library (Speichertyp helfer) an ein verbundenes Gerät derselben Person weiter; das Gerät führt sie im eigenen Prozess aus. Ein Connector, die Weiche folgt aus der Library. Zweck: die Offline-Wellen H3b, H4b, T2 und F1–F4 über die Brücke prüfbar machen."
status: geplant
todos:
  - id: h6-bruecke-ueber-das-geraet
    content: "H6 — Warteschlange an der Web-Instanz, Abholen und Antworten für Geräte (Geräte-Schlüssel, E22), Weiche nach Library in der Brücke, Abholer in der App mit In-Memory-MCP, Liste der Geräte-Werkzeuge mit Tests, ausgefuehrtAuf in jeder Antwort."
    status: pending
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
