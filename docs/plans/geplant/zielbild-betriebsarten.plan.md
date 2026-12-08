---
name: zielbild-betriebsarten
overview: "Zielbild über alle Räume: Eine Library läuft in einer von fünf Betriebsarten (Privacy Mode, Me in der Cloud, We ohne festes Netz, Büro-Mode, Us). Jede ist eine Kombination aus vier Achsen: Dateien, Datenbank, Sprachmodelle, Anmeldung. Die Desktop-App startet lokal ohne Anmeldung; verbunden mit einer Web-Instanz wird sie zum Helfer, der Dateien und Rechenleistung beisteuert. Führt Stufenplan (ADR 0015), Privacy Mode und Büro-Fall zusammen."
status: freigegeben
freigegeben: 2026-12-07
todos:
  - id: z0-zielbild-freigeben
    content: "Z0 — Owner gibt das Zielbild frei oder korrigiert es; danach Nachträge zu ADR 0015, E2, E4, E12 und O4 (Abschnitt 8). Freigegeben 07.12.2026; E4 und O4 nachgetragen, Rest offen."
    status: completed
  - id: z1-helfer-schnittstelle
    content: "Z1 — Prüfen: Verbindet sich die lokale App nur mit der Web-Instanz (keine Schlüssel beim Anwender)? Umfang der Schnittstelle zwischen Helfer und Web-Instanz."
    status: pending
  - id: z2-nas-kennungen
    content: "Z2 — Messen: Bleiben die Datei-Kennungen des Filesystem-Providers auf einem NAS je Rechner gleich und beim Verschieben stabil?"
    status: pending
  - id: z3-lokale-modelle
    content: "Z3 — Baustein „lokale Modelle in der App“ (Ollama: Transformation, Embeddings, Chat; später Whisper) nach Abschluss der Messungen planen."
    status: pending
  - id: z4-richtwerte-messen
    content: "Z4 — Richtwerte für die Systemvoraussetzungen messen (Abschnitt 12): Speicher im Haus, gemeinsame Datenbank je Bestandsgröße, Web-Instanz mit Worker, Webdienst im Eigenbetrieb; Geräteklassen für lokale Modelle aus den Messungen im Archiv ableiten."
    status: pending
---

# Zielbild: Betriebsarten einer Library

Stand 06.12.2026, **vom Owner freigegeben am 07.12.2026 (Z0).** Grundlage
sind die Owner-Vorgaben vom 06.12.2026. Entschieden sind seither E4 (dritte
Form, unten Abschnitt 8) und der Schnitt von O4; die übrigen Nachträge aus
Abschnitt 8 folgen mit den Wellen, die sie betreffen. Das Papier führt drei Stränge zusammen,
die bisher getrennt liefen:

- den Stufenplan [`library-lebenszyklus`](library-lebenszyklus.plan.md) mit
  [ADR 0015](../../adr/0015-datei-ist-die-wahrheit.md) (Räume Me, We, Us),
- den **Privacy Mode** (Bericht vom 05.12.2026 und laufende Messungen
  lokaler Modelle; Auswertung im Wissensarchiv, nicht im Repo),
- den **Büro-Fall**: ein Team arbeitet gemeinsam an sehr großen
  Dateibeständen auf einem Speicher im Haus.

## 1. Vier Achsen

Jede Betriebsart ist eine Kombination aus vier Fragen:

| Achse | Mögliche Antworten |
|---|---|
| **Dateien** | eigener Rechner · geteilter Ordner (OneDrive, Nextcloud) · Speicher im Haus (NAS) · Cloud-Speicher |
| **Datenbank** | lokal auf dem Gerät (PGlite) · gemeinsam bei einer Web-Instanz (heute MongoDB, künftig auch PostgreSQL) |
| **Sprachmodelle** | lokal (Ollama, Whisper) · Webdienst (Secretary) |
| **Anmeldung** | keine (lokaler Besitzer) · Identität bei einer Web-Instanz |

Die Betriebsart gilt **je Library**. Auf einem Rechner können eine private
Library und eine Büro-Library nebeneinander liegen.

## 2. Fünf Betriebsarten

| Betriebsart | Raum | Dateien | Datenbank | Sprachmodelle | Netz |
|---|---|---|---|---|---|
| **Privacy Mode** | Me | eigener Rechner | lokal | nur lokal; fehlt etwas, bleibt die Funktion gesperrt | keins; nichts verlässt den Rechner, **garantiert** |
| **Me in der Cloud** | Me | Cloud-Speicher | Web-Instanz | Webdienst | nötig (wie heute) |
| **We ohne festes Netz** | We | geteilter Ordner, der Speicher zieht nach | je Person lokal | je nach Netz | zeitweise; gedacht für Orte ohne stabile Verbindung |
| **Büro-Mode** | We | Speicher im Haus (Terabytes, schnell erreichbar) | **eine gemeinsame** bei der Web-Instanz | lokal auf den Rechnern der Mitarbeitenden, wo nötig und möglich; sonst Webdienst, wenn die Library es erlaubt | nötig für Datenbank und Webdienst |
| **Us** | Us | Cloud-Speicher | Web-Instanz | Webdienst | immer; unabhängig von jedem Offline-Rechner |

Büro-Mode ist **kein** Privacy Mode: Die Datenbank darf in der Cloud liegen,
und externe Modelle sind erlaubt, wenn der Auftraggeber zustimmt. Die Dateien
bleiben im Haus, weil sie dort schnell erreichbar sind, nicht weil sie
geheim wären.

Welche Rechner eine Betriebsart braucht und wer darin die Last trägt, steht
in [Abschnitt 12](#12-systemvoraussetzungen-je-betriebsart).

## 3. Start und Verbinden

1. **Die Desktop-App startet lokal, ohne Anmeldung.** Sie zeigt nur die
   Libraries ihrer eigenen Datenbank (O3 aus
   [`offline-desktop`](offline-desktop.plan.md)).
2. **Verbinden ist ein zweiter, freiwilliger Schritt.** Die Person meldet
   sich mit ihrer Identität bei einer Web-Instanz an. Akzeptiert die
   Web-Instanz sie (Einladung, Mitgliedschaft), zeigt die App zusätzlich die
   Libraries, an denen sie dort mitarbeitet.
3. **Anwender sehen nie Schlüssel oder Verbindungsdaten.** Datenbank,
   Webdienst und Umgebung richten Administratoren an der Web-Instanz ein und
   laden Anwender dorthin ein. Auf dem Gerät liegt nur die Anmeldung der
   Person.
4. **Die verbundene App wird zum Helfer der Web-Instanz:** Sie steuert bei,
   was nur sie hat, nämlich die Dateien im Haus und die Rechenleistung des
   Rechners.

Das ist für Entscheid E4 eine dritte Form: weder (a) Zugangsdaten zur
Datenbank auf dem Gerät noch (b) nur ein Fenster auf die Web-Instanz.

## 4. Büro-Mode: wer macht was

| Aufgabe | Web-Instanz | Lokale App (Helfer) |
|---|:-:|:-:|
| Identität, Mitglieder, Einladungen | ✓ | |
| Gemeinsame Datenbank: Index, Twin-Verzeichnis, Sterne, Chats, Auftragsliste | ✓ | |
| Zugang zum Webdienst für Modelle (Schlüssel bleiben dort) | ✓ | |
| Dateien lesen und schreiben | | ✓ |
| Lokale Modelle auf der Grafikkarte | | ✓ |
| Oberfläche | | ✓ |

Folgen:

- **Die Web-Instanz sieht den Speicher im Haus nicht.** Alles, was eine Datei
  anfasst (Vorschau, Erschließen, Twins schreiben, Embeddings ablegen), macht
  der Helfer. „Die Datei ist die Wahrheit“ gilt weiter: Ergebnisse landen als
  Dateien im Ordner, die gemeinsame Datenbank ist der abgeleitete Index.
- **Zwischen Helfer und Web-Instanz braucht es eine Schnittstelle.** Der
  Helfer spricht mit der Instanz, nicht mit ihrer Datenbank. Leitsatz 3 aus
  ADR 0015 („keine Instanz liest die Datenbank einer anderen“) bleibt
  gewahrt. Im Code wäre das eine dritte Umsetzung hinter der Repo-Naht
  (Plan `library-lebenszyklus` §11.4): MongoDB, SQL, „über die Web-Instanz“.
- **Die Auftragsliste verteilt Arbeit auf alle verbundenen Rechner.** Ein
  Auftrag, der ein lokales Modell braucht, geht nur an einen Rechner, der es
  installiert hat.
- **Ohne Verbindung zur Web-Instanz ruht der Büro-Mode.** Die App meldet das
  und weicht nicht still auf eine lokale Datenbank aus.

Ob die Schnittstelle in diesem Umfang trägt (Index-Aufbau über Terabytes,
Antwortzeiten der Oberfläche), ist zu prüfen (Z1).

## 5. Sprachmodelle: Regel je Library

Jede Library legt fest, wie sie mit Modellen umgeht:

| Regel | Bedeutung |
|---|---|
| **nur lokal** | Privacy Mode. Fehlt lokal ein Modell, bleibt die Funktion gesperrt. |
| **lokal, Web erlaubt** | Büro-Mode. Lokal, wo ein passendes Modell da ist; sonst Webdienst. |
| **Web** | wie heute. |

**Kein stiller Wechsel** (Owner 06.12.2026): Geht ein Auftrag an den Webdienst
statt an ein lokales Modell, steht das sichtbar im Auftrag. Eine Library mit
„nur lokal“ sendet nie etwas hinaus, auch wenn die App gerade mit einer
Web-Instanz verbunden ist.

Lokale Modelle ruft die App selbst auf. Die dafür nötigen Teile des
Secretary (Vorlagen-Prompt, Antwort als JSON prüfen, PDF-Text) werden in der
App nachgebaut. Das ändert E2 („Netz reicht zunächst; lokale Modelle
später“) und die Abgrenzung „Sache des Secretary“ im Lebenszyklus-Plan.

Embeddings: Sätze verschiedener Modelle liegen nebeneinander im Ordner (E19).
Eine Library, die lokal befragbar sein soll, braucht einen lokal gerechneten
Satz; alle Rechner einer Büro-Library nutzen dasselbe Modell.

## 6. Wandern zwischen den Räumen

- **Ganze Library:** Eine weitere Instanz baut sie aus demselben Ordner auf,
  ohne Sprachmodell (Stufe 2, gebaut). So wird aus Privacy Mode „We ohne
  festes Netz“ oder aus einer lokalen Library eine in der Cloud.
- **Einzelne Dokumente:** über Library-Grenzen kopieren oder umziehen (Plan
  [`dateien-ueber-library-grenzen`](../dateien-ueber-library-grenzen.plan.md)).
- **Nach Us:** Us braucht die Dateien in der Cloud. Aus einer Büro-Library
  wandert deshalb eine **Auswahl** in eine Cloud-Library, nicht der ganze
  Bestand.
- **Was mitreist:** Quelle, Twins, Medien, Vorlagen, Embeddings. Chats,
  Aufträge und Caches reisen nicht (Lebenszyklus-Plan, Abschnitt 4).

## 7. Datenbank in zwei Schritten

Ziel (Owner 06.12.2026): **Beide Treiber, MongoDB und PostgreSQL, gehen für
alle Funktionen.** Eine Web-Instanz kann heute auf MongoDB und morgen auf
PostgreSQL laufen.

| Schritt | Inhalt | Stand |
|---|---|---|
| **1** | SQL für die Daten, die eine lokale Instanz braucht (15 Sammlungen, P1–P6) | Naht (#573) und P1 (#575) gemergt, P2 als Nächstes |
| **2** | SQL für die übrigen 22 Sammlungen (Mitglieder, Brücke, Werkbank, Sitzungs-Register, …) | nicht begonnen |

Das ändert E12 von „nach Stufe 3 entscheiden“ zu einem Ziel mit zwei
Schritten. Der Büro-Mode hängt nicht daran: Er läuft auf der heutigen
MongoDB der Web-Instanz.

## 8. Was sich an bestehenden Entscheiden ändert

| Entscheid | Heute | Mit diesem Zielbild |
|---|---|---|
| ADR 0015, Raum We | „by design keine gemeinsame Datenbank“ | zwei Varianten: ohne festes Netz (je Person lokal) und Büro-Mode (gemeinsam, über die Web-Instanz) |
| Lebenszyklus §7 | „kein Datenort je Library“ | eine Library gehört entweder zur lokalen Datenbank oder zu einer verbundenen Web-Instanz — **Gerüst gebaut mit O4** (`src/lib/db/datenort.ts`) |
| E2 | lokale Modelle später, Sache des Secretary | Baustein der App, Regel je Library |
| E4 | (a) Zugangsdaten auf dem Gerät oder (b) Fenster auf den Server | **entschieden 07.12.2026:** (c) App als Helfer, verbunden über die eigene Anmeldung; Weg (ii): die App rechnet alles selbst, nur Datenbank-Aufrufe gehen an die Web-Instanz |
| E12 | Server auf PostgreSQL: nach Stufe 3 entscheiden | beide Treiber für alles, in zwei Schritten |
| O4 | Moduswechsel mit Neustart | **gebaut 07.12.2026:** „Mit einer Web-Instanz verbinden“, ohne Neustart; lokale und verbundene Libraries nebeneinander, Öffnen ab H2 |

## 9. Bausteine und wer sie braucht

| Baustein | Privacy Mode | We ohne Netz | Büro-Mode | Stand |
|---|:-:|:-:|:-:|---|
| Ergebnisse als Dateien im Ordner, Aufbau ohne Modell | ✓ | ✓ | ✓ | gebaut (Stufe 1, 2) |
| Lokale Datenbank mit Vektorsuche (Schritt 1, O3) | ✓ | ✓ | | in Arbeit |
| **Lokale Modelle in der App** | ✓ | ✓ | ✓ | Messungen laufen, kein Produktcode |
| Mit Web-Instanz verbinden, Helfer-Schnittstelle | | | ✓ | Verbinden gebaut (O4 = H0+H1), Lesen ab H2 |
| Auftragsliste nach Fähigkeit des Rechners | | | ✓ | offen |
| Stabile Datei-Kennungen auf dem Speicher im Haus | | | ✓ | ungeprüft (Z2) |
| Urheberschaft, Dateien je Person, Konflikte (Stufe 5) | | ✓ | | geplant |
| SQL für alle Funktionen (Schritt 2) | | | | nicht begonnen |

Der Baustein „lokale Modelle in der App“ nützt drei Betriebsarten und hängt
von keiner Datenbank-Welle ab. Er kann neben P1–P6 laufen.

## 10. Offene Punkte

- **Z1 Helfer-Schnittstelle:** geprüft in
  [`helfer-schnittstelle-pruefung`](../../analysis/helfer-schnittstelle-pruefung.md);
  Q1, Q4, Q5 entschieden am 07.12.2026, Q2 und Q3 offen. Zugangsdaten zur
  Datenbank auf dem Gerät bleiben ausgeschlossen.
- **Z2 Datei-Kennungen:** Der Filesystem-Provider bildet die Kennung aus
  Name, Größe, Zeiten und Inode. Ob das auf einem NAS je Rechner gleich und
  beim Verschieben stabil ist, ist nicht gemessen. Bei viel Bewegung im
  Speicher hängt daran, ob Twins ihre Quelle behalten.
- **Z3 Garantie im verbundenen Zustand:** Wie zeigt die App, dass eine
  Library mit „nur lokal“ auch bei bestehender Verbindung nichts sendet?
- **Z4 Anmeldung:** heute Clerk. Die selbst betriebene Anmeldung (L1–L2)
  bleibt wie geplant.
- **Z5 Leistung lokaler Modelle:** gemessen wird auf einem Rechner mit 8 GB
  Grafikspeicher; stärkere Rechner sind nicht gemessen.

## 11. Verträglichkeit mit den laufenden Wellen (P2–P6, O3)

Geprüft am 06.12.2026 gegen `library-lebenszyklus` §11 und den Stand nach
P1. **Ergebnis: Die Wellen P2–P6 passen zum Zielbild und laufen weiter.**
Sie sind Schritt 1 aus Abschnitt 7 und bauen die lokale Datenbank, die
Privacy Mode und „We ohne festes Netz“ brauchen. Nichts davon wird für den
Büro-Mode umsonst gebaut oder später zurückgebaut.

Warum das trägt:

- `KS_DB_MODE` beantwortet, welche Datenbank **diese Instanz selbst** hält.
  Das bleibt auch im Zielbild eine Frage je Installation. Eine verbundene
  Library geht gar nicht über einen Datenbank-Treiber der App, sondern über
  die Web-Instanz.
- Die Wahl der Umsetzung sitzt an einer Stelle (`src/lib/db/umsetzung.ts`),
  die Repos halten ihre Schnittstelle getrennt von MongoDB und SQL. Genau
  dort käme später die dritte Umsetzung „über die Web-Instanz“ dazu.
- Die 22 Sammlungen, die nicht auf den Desktop kommen, bleiben für die
  lokale Datenbank richtig. Verbundene Libraries bekommen Mitglieder,
  Brücke und Werkbank von der Web-Instanz, nicht aus der lokalen Datenbank.

Drei Leitplanken, damit das so bleibt:

1. **Schnittstellen der Repos ohne Treiber-Formen.** Ein- und Ausgaben sind
   einfache Daten, keine MongoDB- oder SQL-Objekte. Sonst lässt sich die
   Schnittstelle später nicht über eine Verbindung bedienen. Die zwei
   bekannten Ausnahmen (Index-Schlüssel `libraryKey`, Filter der Retriever,
   §11.3) werden in P6 mit Blick auf den Helfer entschieden.
2. **Den Modus fragt nur die Wahlstelle ab.** Kein Code außerhalb von
   `src/lib/db/` verzweigt nach `KS_DB_MODE`. Was eine Instanz nicht kann
   (Mitglieder, Einladungen), ist eine Fähigkeit, die sich später je
   Library beantworten lässt, kein fest verdrahtetes „Desktop“.
3. **Ein Schema für beide Fälle.** Die SQL-Tabellen tragen auch die Felder,
   die erst eine Web-Instanz mit vielen Nutzern braucht (etwa den Besitzer
   einer Library). Der Desktop hat dort einen einzigen Wert. So ist
   Schritt 2 eine Erweiterung, kein Umbau.

Was **nicht** vor der Freigabe (Z0) gebaut werden soll: O4 in der Form
„Moduswechsel mit Neustart“ und E4 in den Formen (a) oder (b). Beide liegen
nach P6. O3 (App startet lokal, zeigt die Libraries der lokalen Datenbank)
passt; das Ausblenden von Mitgliedern und Einladungen gilt dort für lokale
Libraries, nicht für die App als Ganzes.

## 12. Systemvoraussetzungen je Betriebsart

Ergänzt am 07.12.2026 (Owner). Jede Betriebsart ist ein verteiltes System
aus bis zu drei Stellen: dem **Gerät der Person**, dem **Speicher** und dem
**Server, den wir selbst betreiben** (Web-Instanz, gemeinsame Datenbank,
Webdienst für Modelle). Der Bedarf hängt weniger an der Betriebsart als
daran, welche Stelle welche Aufgabe übernimmt. Deshalb steht er hier in
einer eigenen Übersicht und nicht als Spalte in Abschnitt 2.

Speicher und Modelle bei fremden Cloud-Anbietern sind nicht Teil dieser
Rechnung; dort trägt der Anbieter die Ressourcen. Betreiben wir Web-Instanz,
Datenbank oder Webdienst selbst, zählen deren Ressourcen mit.

### 12.1 Wer trägt in welcher Betriebsart die Last

| Betriebsart | Gerät der Person | Speicher | Server, den wir selbst betreiben |
|---|---|---|---|
| **Privacy Mode** | trägt alles: App, eigene Datenbank, lokale Modelle; ohne passende Grafikkarte bleiben Funktionen gesperrt | Platte des Geräts | keiner |
| **Me in der Cloud** | kaum Last, ein Browser genügt | Cloud-Anbieter | Web-Instanz, Datenbank und Webdienst tragen alles |
| **We ohne festes Netz** | App und eigene Datenbank mit dem Index der ganzen Library, auf jedem Gerät | geteilter Ordner, Kopie auf dem Gerät | nur der Webdienst, und nur wenn Netz da ist; keine gemeinsame Datenbank |
| **Büro-Mode** | App als Helfer; mindestens ein Rechner mit Grafikkarte für lokale Modelle; schnelles Hausnetz zum Speicher | Speicher im Haus, Terabytes | Web-Instanz und gemeinsame Datenbank; der Index über den ganzen Bestand ist der größte Posten; Webdienst, wenn die Library ihn erlaubt |
| **Us** | Browser | Cloud-Anbieter | wie „Me in der Cloud“, dazu die Last durch öffentliche Besucher |

### 12.2 Was die Größe je Stelle bestimmt

| Stelle | Was den Bedarf treibt | Stand der Richtwerte |
|---|---|---|
| Gerät: eigene Datenbank | Zahl der Abschnitte im Index der Library | gemessen (Plan `library-lebenszyklus` §11.10): bis etwa 10.000 Abschnitte bleibt eine Frage unter 0,6 s; darüber braucht das Gerät einen Näherungs-Index |
| Gerät: lokale Modelle | Arbeitsspeicher und Grafikkarte, je Aufgabe (Transformation, Embeddings, Chat, Transkription) | Messungen liegen im Wissensarchiv; ins Repo kommt nur die daraus abgeleitete Geräteklasse (Z3, Z4) |
| Speicher im Haus | Datenmenge, Geschwindigkeit im Hausnetz, stabile Datei-Kennungen | offen; Messung auf dem Speicher steht aus (Z2) |
| Server: gemeinsame Datenbank | Zahl der Abschnitte mal Vektorgröße, das liegt im Arbeitsspeicher; dazu die Zahl der Libraries mit eigenem Suchindex | offen; keine Richtwerte je Bestandsgröße (Z4) |
| Server: Web-Instanz und Worker | gleichzeitige Nutzer, laufende Aufträge, im Büro-Mode die Zahl verbundener Helfer | offen (Z4) |
| Server: Webdienst für Modelle | Transkription und große Modelle, falls wir ihn selbst betreiben | offen (Z4) |

Feste Zahlen (Arbeitsspeicher, Kerne, Grafikkarte) kommen erst in diese
Tabelle, wenn sie gemessen sind. Bis dahin nennt sie nur, was den Bedarf
treibt, und wo eine Messung fehlt.
