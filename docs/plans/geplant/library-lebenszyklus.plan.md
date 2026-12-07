---
name: library-lebenszyklus
overview: "Lebenszyklus einer Library als Anwendungsfälle, die Entwicklung dagegen gemappt. Leitsatz: Die Datei ist die Wahrheit. Jede Instanz (Web, Desktop) hat ihre eigene Datenbank als abgeleiteten Index und baut ihn aus dem Verzeichnis, ohne Sprachmodell. Abgleich nur über das Dateisystem. Räume: Me (allein, lokal), We (geteilter Ordner, jeder mit eigener lokaler Datenbank), Us (Web-Instanz, veröffentlichen)."
status: geplant
todos:
  - id: d0-entscheide
    content: "D0 — Owner-Entscheide E10–E21, ADR 0015 (Datei ist die Wahrheit) und ADR 0016 (Co-Creators, Zugang wählbar) angenommen am 05.12.2026."
    status: completed
  - id: stufe-1-verzeichnis-vollstaendig
    content: "Stufe 1 — Verzeichnis vollständig: alles, was eine Instanz zum Aufbau braucht, liegt als Datei im Library-Ordner (Library-Datei, Vorlagen, Twins, Medien, Embeddings, Veröffentlichungsstand). Server, MongoDB."
    status: pending
  - id: stufe-2-aufbauen-nachziehen
    content: "Stufe 2 — Library aus dem Verzeichnis aufbauen und nachziehen, ohne Sprachmodell- und Embedding-Aufrufe; geänderte Dateien über Fingerabdrücke. Server, MongoDB."
    status: pending
  - id: stufe-3-desktop-lokal
    content: "Stufe 3 — Desktop mit eigener Datenbank (PGlite): SQL-Umsetzung der Domänen, die eine Instanz braucht (P1–P6), dann O3."
    status: pending
  - id: stufe-4-bruecke-desktop
    content: "Stufe 4 — Brücke zur Desktop-Instanz: dieselben MCP-Werkzeuge lokal, damit Claude Web- und Desktop-Instanz zugleich bedient."
    status: pending
  - id: stufe-5-we-space
    content: "Stufe 5 — We-Space: mehrere Desktops an einem geteilten Ordner; Urheberschaft, Dateien je Person, Konflikte sichtbar."
    status: pending
  - id: a-anmeldung-speicher
    content: "A1–A3 — Co-Creators je Library wählbar mit geliehenem (ADR 0011) oder eigenem Speicherzugang (ADR 0016); Clerk bleibt einzige Anmeldung. A1 Verbindung je Person (OneDrive) und Prüfung, A2 Zugangsart je Library und Rolle daran binden, A3 Nextcloud-Login-Flow."
    status: pending
  - id: l-anmeldung-selbst
    content: "L1–L2 — Anmeldung selbst betrieben (E18): L1 Modus `selbst` in src/lib/auth nach dem Muster NatureScout (Auth.js, Mail-Code, Einladung), L2 Bestand von Clerk übernehmen (Zuordnung über E-Mail), Clerk entfernen."
    status: pending
  - id: stufe-6-smartphone
    content: "Stufe 6 — Smartphone als Oberfläche einer Desktop-Instanz im eigenen Netz (gekoppelt, nicht anonym)."
    status: pending
---

# Lebenszyklus einer Library: Anwendungsfälle und Stufen

Stand 05.12.2026. **Entscheide gefallen am selben Tag** (Abschnitt 8):
[ADR 0015](../../adr/0015-datei-ist-die-wahrheit.md) und
[ADR 0016](../../adr/0016-co-creators-eigener-speicherzugang-waehlbar.md)
sind angenommen. Ersetzt den Entwurf „Datenort je Library“ (PR #562, erste
Fassung). Ergänzt [`offline-desktop.plan.md`](offline-desktop.plan.md).

## 1. Leitsatz

1. **Die Datei ist die Wahrheit.** Was eine Library ausmacht, liegt als Datei
   in ihrem Ordner: Quellen, Twins, Medien, Vorlagen, Einstellungen,
   Embeddings.
2. **Jede Instanz hat ihre eigene Datenbank**, als abgeleiteten Index. Sie
   baut ihn aus dem Ordner, **ohne Sprachmodell und ohne Embedding-Aufrufe**,
   und zieht Änderungen aus dem Ordner nach.
3. **Abgleich nur über das Dateisystem.** Keine Instanz liest oder schreibt
   die Datenbank einer anderen. Den Transport übernimmt OneDrive, Nextcloud
   oder ein geteilter Ordner.

Daraus folgt das Minimum an Komplexität: kein Datenort je Library, keine
Datenbank-Verbindungen, kein Umzug von Datenbank zu Datenbank, kein Spiegel.
„Umziehen“ heißt: in der anderen Instanz aus dem Ordner aufbauen.

## 2. Drei Räume

| Raum | Wer | Instanzen | Datenbank | Geteilt über |
|---|---|---|---|---|
| **Me** | ich allein | meine Desktop-App | lokal (PGlite) | nichts; der Ordner kann lokal bleiben |
| **We** | ich und ausgewählte Menschen | jede Person ihre Desktop-App | **je Person lokal, by design keine gemeinsame** | geteilter Ordner |
| **Us** | Öffentlichkeit, Besucher, Co-Creators auf dem Server | Web-Instanz | Datenbank des Servers (heute MongoDB) | Ordner des Owners, Web-Instanz zieht nach |

Eine Library wechselt den Raum, indem eine weitere Instanz sie aus demselben
Ordner aufbaut (oder nicht mehr). Der Ordner bleibt derselbe.

## 3. Anwendungsfälle

| # | Raum | Anwendungsfall | Heute | Fehlt | Stufe |
|---|---|---|---|---|---|
| UC1 | Us | Library über die Brücke anlegen, mit OneDrive- oder Nextcloud-Ordner verbinden | ✓ `bibliothek_anlegen`, Speicher-Verbindungen | — | 0 |
| UC2 | Us | Dateien ablegen, erschließen, transformieren | ✓ `quelle_erschliessen`, `transformation_starten` | — | 0 |
| UC3 | Us | Dokumente publizieren (Index), privat stöbern und fragen, Antworten nennen Quellen | ✓ Galerie, Story, Chat | — | 0 |
| UC4 | Us | Webseite veröffentlichen und teilen | ✓ `veroeffentlichung_setzen`, Website | — | 0 |
| UC5 | Us | Freunde als Co-Creators: Mitglied anlegen **und** Ordner teilen | ✓ beides, aber zwei getrennte Schritte ohne gemeinsame Prüfung | Prüfung „Zugang vollständig?“ (Mitglied ↔ Ordnerfreigabe) | 0+ |
| UC6 | Me | Desktop installieren, leere Datenbank; Library aus dem Ordner aufbauen, ohne Sprachmodell | — | Verzeichnis vollständig (Embeddings, Einstellungen), Aufbau aus Verzeichnis, lokale Datenbank | 1, 2, 3 |
| UC7 | Me | Lokal stöbern und fragen | — | lokale Datenbank, Vektorsuche; die Antwort selbst braucht weiter ein Sprachmodell übers Netz (E2) | 3 |
| UC8 | Me | Lokal weiterarbeiten: neue Dateien erschließen, Ergebnisse landen als Dateien im Ordner | — | wie UC6, plus Verarbeitung aus der Desktop-App (Secretary) | 3 |
| UC9 | Me→Us | Dieselbe Library in der Web-Instanz aufbauen und aktuell halten — **nur über den Ordner** | — | Aufbau und Nachziehen auf dem Server | 1, 2 |
| UC10 | Me+Us | Claude bedient beide Instanzen über je eine Brücke: lokal arbeiten, im Web nachziehen lassen | Brücke nur zur Web-Instanz | Brücke zur Desktop-Instanz | 4 |
| UC11 | We | Freunde mit eigener Desktop-App bauen die Library aus dem geteilten Ordner auf und arbeiten mit; ihre Ergebnisse kommen über den Ordner zurück | — | Urheberschaft je Datei, persönliche Daten als Dateien je Person, Konflikte sichtbar | 5 |
| UC12 | Me↔We↔Us | Raum wechseln: Ordner teilen oder entziehen, Web-Instanz aufbauen oder entfernen | — | ergibt sich aus UC6, UC9, UC11 | 2–5 |
| UC13 | Me | Smartphone als Oberfläche der Desktop-Instanz im eigenen Netz (Desktop eingeschaltet, gleiches LAN) | — | Kopplung Telefon ↔ Desktop, Zugriff im lokalen Netz; Ausbaustufe, darf aber nicht verbaut werden (Abschnitt 5a) | 6 |
| UC14 | Us | Instanz wechseln (anderer Server, MongoDB → PostgreSQL): Library aus dem Ordner aufbauen **und** die Instanzdaten (Mitglieder, Sterne, Chats, Fragen) bewusst exportieren und importieren | — | Instanz-Sicherung als Datei, Import | 1, 2 |
| UC15 | Us | Co-Creator schreibt je nach Library mit eigenem Speicher-Konto (Ordnerfreigabe ist die Bedingung) oder mit dem geliehenen Zugang des Owners; alle melden sich über Clerk an | Clerk für alle, Co-Creators mit Zugang des Owners | Zugangsart je Library, Speicher-Verbindung je Person, Prüfstelle (Abschnitt 6a) | A1–A3 |

**Zu UC5, zwei Hürden:** Im Raum Us bleiben es zwei Schritte (Mitglied in
der Web-Instanz, Freigabe des Ordners); Stufe 0+ prüft beide zusammen und
sagt, welcher fehlt. Im Raum We gibt es nur noch **eine** Hürde: Wer den
Ordner geteilt bekommt, ist dabei. Es gibt keine gemeinsame Instanz, in der
man Mitglied sein müsste.

## 4. Was als Datei im Ordner liegen muss

| Inhalt | Heute | Stufe 1 |
|---|---|---|
| Quellen | ✓ | — |
| Twins (Transkripte, Transformationen, Frontmatter) | ✓ als Datei, wenn `persistToFilesystem` (Standard `true`); Libraries mit `false` haben Twins nur in MongoDB | Pflicht; Bestand mit der Sync-Engine (`export`) ins Verzeichnis schreiben |
| Medien (Bilder, Seiten aus PDFs) | im Ordner bei `azure-with-fs-backup`, sonst nur Azure | Pflicht im Ordner; Azure ist nur Auslieferung (O2) |
| Vorlagen | `/templates/*.md` mit Import/Export, Wahrheit ist MongoDB | Wahrheit wird die Datei |
| Einstellungen der Library | JSON-Export ohne Geheimnisse (`config-export.ts`), nicht im Ordner | `.knowledgescout/library.json` im Ordner, ohne Geheimnisse |
| **Embeddings** | nur in der Datenbank | **neu**: eine Datei je Dokument und Modell im Twin-Ordner, kurzer Name ohne Quelldateinamen, Kopf mit Anbieter, Modell, Dimension (E10, E19) |
| Veröffentlichungsstand (welche Dokumente im Index, welche öffentlich, Website-Seiten) | nur in der Datenbank | in Frontmatter bzw. `library.json` |
| Sterne, Kommentare | nur in der Datenbank | im Raum We als Datei je Person (E13); sonst je Instanz |
| Mitglieder, Sterne, Kommentare, Chats, Fragen, Verbrauch | je Instanz | bleiben zur Laufzeit je Instanz; **bewusster Export** als Instanz-Sicherung je Library und Import in eine neue Instanz (UC14, E16) |
| Jobs, Sitzungen, Caches | je Instanz | reisen nicht (vergänglich) |

## 5. Stufen und was sie erreichen

| Stufe | Inhalt | erreicht | Datenbank |
|---|---|---|---|
| **0** heute (mit O1, O2, P0) | Server-Betrieb wie bisher | UC1–UC5 | MongoDB |
| **0+** | Zugang prüfen: Mitglied und Ordnerfreigabe zusammen | UC5 ohne Stolperstein | MongoDB |
| **1** Verzeichnis vollständig | Tabelle Abschnitt 4 | Sicherung: eine Library lässt sich aus dem Ordner wiederherstellen | MongoDB |
| **2** Aufbauen und nachziehen | Werkzeug `bibliothek_aus_verzeichnis` (Brücke und Oberfläche): Twins importieren, Index aus Twins und Embedding-Dateien, Einstellungen und Vorlagen aus Dateien; Nachziehen nur geänderter Dateien über Fingerabdrücke | UC9 auf dem Server; Probe für UC6 | MongoDB |
| **3** Desktop lokal | SQL-Umsetzung der Domänen, die eine Instanz braucht (P1–P6), O3 | UC6, UC7, UC8 | PGlite |
| **4** Brücke zur Desktop-Instanz | MCP der Desktop-App (lokaler Schlüssel) | UC10 | — |
| **5** We-Space | Urheberschaft je Datei (ADR 0011 `erstellt_von`), Dateien je Person, Konflikte anzeigen | UC11, UC12 | PGlite je Person |
| **6** Smartphone | Desktop-Instanz im lokalen Netz erreichbar, Telefon gekoppelt | UC13 | — |
| **A1–A3** Co-Creators über den Speicher | parallel zu Stufe 1–3 möglich, Abschnitt 6a | UC15, UC5 mit einer Hürde | — |

Zu UC14: Stufe 1 bekommt das Werkzeug `instanzdaten_exportieren` (je
Library, als JSONL), Stufe 2 das Gegenstück `instanzdaten_importieren`.
Beides läuft bewusst, nicht zur Laufzeit. Weil Chats und Fragen
personenbezogen sind, landet der Export **nicht** selbstverständlich im
geteilten Ordner (E16).

### 5a. Smartphone nicht verbauen

Was ab jetzt gilt, damit UC13 später ohne Umbau geht:

- Adressen bleiben relativ, unabhängig von Host und Port (seit O2 für Medien).
- Die Auth-Schicht (`src/lib/auth`, `KS_AUTH_MODE`) bekommt später einen
  Modus „gekoppeltes Gerät“; nichts im Code darf annehmen, dass im lokalen
  Modus nur `localhost` anfragt.
- Die Desktop-App lauscht vorerst nur auf `localhost`. Freigabe ins LAN ist
  ein Schalter mit Kopplung (QR-Code, Geräte-Schlüssel), nie offen.
- Offener Punkt für Stufe 6: Im LAN gibt es kein anerkanntes Zertifikat;
  Mikrofon (Diktat) und manche Browser-Funktionen verlangen HTTPS.

Stufe 1 und 2 laufen **auf dem heutigen Server mit MongoDB** und bringen
sofort Nutzen (Wiederherstellung, Web-Instanz aus dem Ordner). Sie sind die
eigentliche Probe für den Leitsatz, bevor eine Zeile SQL geschrieben wird.

## 6. MongoDB und PostgreSQL

- Der Server bleibt auf MongoDB. Die Desktop-App braucht PGlite. Solange
  beides läuft, gibt es die Domänen, die eine Instanz braucht, in zwei
  Umsetzungen; Vertragstests laufen gegen beide.
- Weil die Datenbank nur abgeleitet ist, kostet ein späterer Wechsel des
  Servers auf PostgreSQL **keine Datenübernahme**: Libraries werden aus dem
  Ordner neu aufgebaut (Stufe 2). Die Daten je Instanz (Mitglieder,
  Sterne, Chats, Fragen) gehen über den bewussten Export und Import mit
  (UC14). → E12
- Das ist die Stelle, an der sich die Komplexität halbieren lässt: Ist der
  Server auch auf PostgreSQL, gibt es nur noch eine Familie. Ob und wann,
  entscheidet der Owner nach Stufe 3.

## 6a. Co-Creators: Zugang je Library wählbar (ADR 0016)

**Owner 05.12.2026:** Erste Idee war, Clerk ganz durch die Anmeldung beim
Speicher zu ersetzen. Entschieden ist die eingegrenzte Form:

- **Clerk bleibt die einzige Anmeldung**, für alle (lesen, kommentieren,
  Sterne, mitgestalten). Viele Anbieter fertig eingebunden, keine eigenen
  Sitzungen, kein eigenes Konten-Register.
- **Je Library wählbar**, wie Co-Creators in den Speicher schreiben:
  `geliehen` (Zugang des Owners, ADR 0011; einzige Möglichkeit bei einem
  Ordner im Server-Dateisystem) oder `eigen` (eigenes OneDrive- oder
  Nextcloud-Konto als Zugangsnachweis, in Clerk-Konto verbunden).
- **Bei `eigen`:** Mitgestalten = Einladung **und** eigenes Konto, das den
  Ordner schreibend erreicht. Die Prüfstelle (ADR 0011) prüft beides beim
  Annehmen der Einladung und bei schreibenden Zugriffen. Wird die Freigabe
  entzogen, endet das Mitgestalten von selbst. Fehlt der Nachweis, wird nicht
  still auf `geliehen` ausgewichen.

| Punkt | Folge |
|---|---|
| Umfang im Code | Feld je Library (Zugangsart), Speicher-Verbindung je Person, Prüfung „erreicht Ordner schreibend“ im Provider-Interface, Rollenprüfung in der Prüfstelle |
| OneDrive | eigene Microsoft-Anmeldung, Zugriff auf „Mit mir geteilt“ |
| Nextcloud | Konto auf diesem Server oder föderierte Freigabe; Verbinden über Login-Flow v2 |
| Jobs im Hintergrund | bei `eigen` mit dem Zugang der auslösenden Person (Refresh-Token) |
| Desktop (Me, We) | unberührt: kein Clerk; im Raum We ist die Ordnerfreigabe die einzige Hürde |
| Bestand | bleibt `geliehen`, bis der Owner eine Library umstellt |

**Wellen:** A1 Speicher-Verbindung je Person (OneDrive) und Prüfung „Ordner
erreichbar“; A2 Zugangsart je Library, Rolle „mitgestalten“ daran binden,
Einladung prüft beides; A3 Nextcloud-Login-Flow. A1–A3 sind unabhängig von
Stufe 1–3 und lösen nebenbei Stufe 0+ (Zugang prüfen) mit.

## 7. Was gegenüber PR #562 (erste Fassung) entfällt

Datenort je Library, Datenbank-Verbindungen, `datenFuer(libraryId)`,
Library umziehen (Datenbank zu Datenbank), Spiegel S2, Desktop mit Register
vom Server. Das Register (Konten, Mitglieder) ist je Instanz: auf dem Server
wie heute, auf dem Desktop ein lokaler Besitzer (O1), im Raum We gar keins.
Bleibt aus der ersten Fassung: die Repo-Naht schließen (79 Dateien mit
direktem Mongo-Zugriff hinter Repos), nötig vor Stufe 3.

## 8. Entscheide (Owner 05.12.2026)

| # | Frage | Entscheid |
|---|---|---|
| D0 | Grundsatz „Die Datei ist die Wahrheit“ (ADR 0015) | **angenommen** |
| E10 | Embeddings als Datei | **eine Datei je Dokument neben dem Twin**, binär mit kleinem Kopf (Modell, Dimension, Abschnitt-IDs); nur für Dokumente im Index; bei Modellwechsel neu erzeugen (etwa 4 KB je Abschnitt, halfvec) |
| E11 | Ort der Library-Datei | **`.knowledgescout/library.json`** im Wurzelordner der Library, ohne Geheimnisse |
| E12 | Server später auf PostgreSQL? | **nach Stufe 3 entscheiden**; bis dahin Server auf MongoDB, Desktop auf PGlite |
| E13 | Sterne und Kommentare im Raum We | **als Datei je Person** unter `.knowledgescout/personen/<person>/`; Chats und Fragen reisen nicht |
| E14 | Nachziehen | **von Hand** (Brücke, Knopf); selbsttätig erst später |
| E15 | Smartphone im LAN | **offenhalten**, Stufe 6 als letzte Ausbaustufe; Regeln aus 5a gelten ab jetzt |
| E16 | Ziel des Instanzdaten-Exports | **frei wählbar, standardmäßig nicht der geteilte Library-Ordner**; Sterne dürfen in den Library-Ordner |
| E17 | Co-Creators über den Speicher | **beides erlauben, je Library wählbar** (`geliehen` / `eigen`); Clerk bleibt einzige Anmeldung; ADR 0016 |

### Entscheide nach der Gegenprüfung (Owner 05.12.2026)

Aus [`souveraenitaet-gegenpruefung.md`](../../analysis/souveraenitaet-gegenpruefung.md).
**Abgrenzung:** Hier steht nur, was KnowledgeScout verspricht. Was der
Secretary-Dienst dafür leistet (lokale Modelle, z. B. über Ollama), ist eine
eigene Entwicklung und wird in einer eigenen Sitzung behandelt.

| # | Frage | Entscheid |
|---|---|---|
| E18 | Anmeldung ohne US-Anbieter | **selbst betrieben nach dem Muster NatureScout**: neuer Modus `selbst` in `src/lib/auth` (Auth.js, Benutzer in der eigenen Datenbank, Passwort oder 6-stelliger Mail-Code, Einladungs-Token, Mails über einen EU-Dienst). Sitzungsgeheimnis Pflicht, kein Fallback. Clerk läuft bis zur Umstellung weiter und entfällt danach. Wellen L1–L2 |
| E19 | Embedding-Modell | **je Library wählbar, mehrere Sätze nebeneinander.** Jede Embedding-Datei nennt im Kopf Anbieter, Modell und Dimension; je Dokument dürfen Sätze verschiedener Modelle liegen (z. B. ein Anbieter und ein lokales Modell). Beim Aufbau nimmt die Instanz den Satz, der zum eingestellten Modell passt; fehlt er, meldet sie es (kein stilles Ausweichen). Ein offenes, lokal lauffähiges Modell wird angeboten, nicht erzwungen |
| E20 | Was verspricht KnowledgeScout bei „Offline First“? | (1) Lesen, Stöbern, Bearbeiten und Aufbauen aus dem Ordner gehen **immer ohne Netz**. (2) Alles, was ein Modell braucht (Vektorsuche, Antworten, Erschließen), läuft über eine je Library oder Instanz **einstellbare Adresse** (Secretary, lokales Modell); KnowledgeScout setzt keinen bestimmten Anbieter voraus. (3) **Volltextsuche ohne Modell** als zweite Ebene, **sichtbar** gekennzeichnet. (4) Ohne Netz zeigt die Oberfläche, was nicht geht, statt still zu scheitern |
| E21 | Souveränitäts-Probe | **ja, ab Stufe 2 in CI**, blockiert die PR: Instanz ohne Clerk, Azure und US-Dienste baut eine Beispiel-Library aus einem lokalen Ordner auf; wächst mit (Aufbau → Volltextsuche → Vektorsuche mit lokalem Satz) |

### Format der Embedding-Dateien (zu E10, E19)

- Eine Datei je Dokument **und Modell**, abgelegt **im Twin-Ordner** der
  Quelle (`_<Quelldatei>/`). Der Name trägt **nicht** den Dateinamen der
  Quelle oder des Twins — der ist oft schon zu lang, und der Ordner ordnet
  die Datei bereits zu. Name nur aus Anbieter und Modell:
  `emb-<anbieter>-<modell>.bin`, z. B. `emb-voyage-voyage-3-large.bin`.
  Anbieter und Modell werden dafür kurz geschrieben (Kleinbuchstaben,
  Ziffern, Bindestrich; feste Höchstlänge); die vollständigen Angaben stehen
  im Kopf.
- Kopf (lesbar, versioniert): Formatversion, Anbieter, Modell (vollständig),
  Dimension, Zahlentyp (z. B. float16), **welcher Twin eingebettet ist**
  (Artefakt-Schlüssel: Art, Vorlage, Sprache), Fingerabdruck dieses Twins,
  Liste der Abschnitte mit ID **und Text** (Owner 05.12.: die Abschnitte
  schneidet der einbettende Dienst, ohne ihre Texte ließe sich der Index
  nicht ohne ihn aufbauen); danach die Vektoren. Maßgeblich ist der
  Contract `docs/contracts/embedding-datei-format.md`.
- Sollten je Quelle einmal mehrere Twins eingebettet werden (z. B. zwei
  Sprachen), bekommt der Name ein kurzes Kürzel dahinter
  (`emb-<anbieter>-<modell>-<sprache>.bin`), nie den Dateinamen.
- Passt der Fingerabdruck nicht mehr zum Twin, ist der Satz veraltet; die
  Instanz meldet das und erzeugt ihn nur auf Anforderung neu.
- Die Spezifikation kommt als Contract ins Repo (Gegenprüfung S6), damit
  fremde Software die Dateien lesen kann.
- Im Index der Instanz bekommt jeder Satz seinen eigenen Vektorraum
  (Dimension aus dem Kopf); Sätze verschiedener Modelle werden nie gemischt.

E2 (Antworten brauchen ein Sprachmodell übers Netz) gilt weiter: Aufbauen
geht ohne Sprachmodell, Fragen beantworten nicht.

## 9. Risiken

- **Embedding-Dateien** vergrößern den Ordner und damit OneDrive/Nextcloud.
  Gegenmittel: halfvec, nur Dokumente im Index, eigener Unterordner.
- **Gleichzeitiges Bearbeiten** im Raum We: Der Dateitransport kennt nur
  „letzte Fassung gewinnt“ bzw. Konfliktkopien. Twins sind aus Quellen neu
  erzeugbar; Konfliktkopien müssen erkannt und angezeigt werden (Stufe 5).
- **Veröffentlichter Stand im Raum Us** folgt dem Ordner. Wer lokal etwas
  ändert, ändert nach dem Nachziehen auch die öffentliche Seite. Deshalb
  Nachziehen zuerst von Hand (E14).
- **Bestand ohne Dateien** (Libraries mit `persistToFilesystem=false`):
  vor Stufe 2 ins Verzeichnis schreiben, sonst lassen sie sich nicht
  aufbauen.

## 10. Nächste Schritte

1. **Stufe 1, erste Welle (Server, MongoDB) — gebaut 05.12.2026:**
   `.knowledgescout/library.json` schreiben und lesen (E11; Contract
   `docs/contracts/library-datei-format.md`), Vorlagen als Datei maßgeblich
   (`templates-contracts` §6), `persistToFilesystem` als Pflicht mit
   Bestands-Export der Twins (`shadow-twin-contracts` §4). Bedienung:
   `verzeichnis_pruefen` / `verzeichnis_schreiben` und
   `scripts/verzeichnis-bestand.ts`. **Offen beim Owner:** der Bestandslauf
   in Dev und Prod. Reste: Wizard-Abläufe haben noch kein Dateiformat;
   `.knowledgescout/` und `templates/` sind vom Quellen-Scan nicht eigens
   ausgenommen; tote Zweige `!persistToFilesystem` in `external-jobs/`.
2. **Stufe 1, zweite Welle — gebaut 05.12.2026:** Embedding-Dateien je
   Dokument und Modell mit Kopf (E10, E19; Contract
   `docs/contracts/embedding-datei-format.md`), Veröffentlichungsstand im
   Frontmatter der Twins (`twin-datei-contract` §3.2b; library-weit in
   `library.json`), `instanzdaten_exportieren` (E16; Contract
   `docs/contracts/instanzdaten-export-format.md`). Bedienung über
   `verzeichnis_pruefen` / `verzeichnis_schreiben` (`embeddings`,
   `veroeffentlichung`, seitenweise) und die Skripte.
   **Entscheide beim Bauen (Owner 05.12.):** Anbieter aus
   `chat.embeddings.embeddingProvider`, sonst aus der Tabelle bekannter
   Modelle; die Datei trägt die **Texte der Abschnitte** (der Kopf ist
   damit nicht mehr „klein“, dafür reicht die Datei allein zum Aufbau);
   Bestand gilt als mit dem Modell der Library eingebettet, geprüft gegen
   die Dimension. **Reste:** Ingest und Publizieren ziehen Embedding-Datei
   und Frontmatter noch nicht selbst nach (von Hand, Abstand in
   `verzeichnis_pruefen`); Dokumente, deren Twin nach dem Einbetten
   geändert wurde, bleiben `nicht-belegbar` bis zum nächsten
   `index_aktualisieren`; Übersetzungen (`docMetaJson.translations`) liegen
   nur in der Datenbank; mehrere eingebettete Twins je Quelle (Kürzel im
   Namen) sind im Format vorgesehen, aber nicht gebaut.
   **Reste aus Stufe 1 — gebaut 05.12.2026:** Ingest, Publizieren,
   Zurückziehen und `index_entfernen` ziehen Embedding-Datei und Frontmatter
   selbst nach (`verzeichnis-nachziehen.ts`); `verzeichnis_pruefen` meldet
   Alt-Reste neben der Quelle (`altRestePruefen`), `verzeichnis_schreiben`
   räumt nur entbehrliche auf Schalter auf (`altResteAufraeumen`);
   `veroeffentlichungPruefen` liest die Twin-Datei im Twin-Ordner, nicht die
   Datenbank.
3. **Stufe 2 — gebaut 05.12.2026 (Brücke 2.112):** `bibliothek_aus_verzeichnis`
   mit den Schritten `einstellungen`, `vorlagen`, `twins` (Preset `import`),
   `index` (Ingest mit den Vektoren aus der Embedding-Datei, kein
   Embedding-Aufruf; Vermerk `verzeichnisAufbau` am Meta-Dokument, damit nur
   Geändertes nachgezogen wird, E14); `instanzdaten_importieren` (nur
   Fehlendes, Storage-Ids über Pfade). **Probe erledigt 05.12.2026:** eine
   bestehende Library in einer leeren Instanz aus ihrem Ordner aufgebaut und
   je Dokument verglichen; vier Befunde behoben (Library-Datei als Kennung
   lokaler Ordner, eigene Index-Sammlung, Anhänge und Cover der
   Sammeldateien), Checkliste `docs/guides/probe-bibliothek-aus-verzeichnis.md`.
   **Geplant:** Souveränitäts-Probe
   in CI (E21; braucht eine Datenbank mit Vektorsuche im CI, die es heute
   nicht gibt). **Reste aus Stufe 2 — gebaut 05.12.2026 (Brücke 2.113):**
   Übersetzungen liegen als `uebersetzungen.json` im Twin-Ordner (Contract
   `uebersetzungen-datei-format`; der Ingest behält sie jetzt, Entscheid A1),
   Kapitel-Vektoren in der Embedding-Datei (`kapitel-<chapterId>`, B1),
   Website- und Wizard-Bilder als Kopie unter `.knowledgescout/medien/`
   (`library-datei-format` §8, C1; Schritt `medien` lädt sie in die eigene
   Ablage und schreibt die Adressen in der Datenbank um). Alle drei zieht
   der Ingest selbst nach, `verzeichnis_pruefen` zeigt sie, der Bestand
   kommt mit `verzeichnis_schreiben`. **Probe der Reste 05.12.2026**
   (start.klar. und Klimakaffee Erfahrungen, leere Datenbank): 4.984 von
   4.984 Index-Einträgen je Feld gleich bis auf Instanz-Werte; 10 Medien
   abgelegt und umgeschrieben; Übersetzungen gleich; `frage_stellen` mit
   demselben Modell zieht dieselben 27 Dokumente in derselben Reihenfolge.
   Befunde: Verweise auf Medien einer anderen Library bleiben auf deren
   Ablage (`fremd`); Abschnitte aus Ingests vor November tragen Listenfelder
   (`galleryImageUrls`, `attachments_url`), die der heutige Ingest nicht
   mehr schreibt; eine Library ohne Bestandslauf der Stufe 1 hat keine
   Embedding-Datei und baut keinen Index. Kapitel-Vektoren gibt es im
   Bestand nicht, b) ist nur durch Tests belegt. **Reste:** Twin-Dateien und Texte der
   Abschnitte behalten die Medien-Adressen des Originals; Wizard-Bilder kommen
   erst mit dem Ingest in den Ordner (ADR 0004). Die Library muss in der
   Instanz schon angelegt sein (`bibliothek_anlegen`; eine fremde
   `library.json` im Ordner bleibt dabei stehen); teilen sich mehrere
   Instanzen einen Ordner, führt nur die zuletzt übernehmende die Datei, die
   anderen sehen `fremd` (`library-datei-format` §6). Cover und
   Anhänge einer Sammeldatei baut der Aufbau aus dem Ordner neu
   (`_media_files`, `_source_files`; Probe 05.12.: 33 von 33 Cover, 31 von
   31 Anhänge wie im Original); Sterne und Kommentare zeigen im Ziel auf die Quelle, deren Pfad die
   Sicherung nannte — eine seither verschobene Datei ist `nicht-zuordenbar`.
4. Unabhängig davon: **L1–L2** (Anmeldung selbst betrieben, E18) und
   **A1–A3** (ADR 0016). L vor A ist sinnvoll: Dann verbinden Co-Creators
   ihren Speicher gleich am neuen Konto.
5. Volltextsuche ohne Modell (E20) mit Stufe 2 oder 3.
6. Danach Repo-Naht schließen, Stufe 3 (Desktop), dann E12. **Umfang von
   P1–P6 für Stufe 3:** Abschnitt 11 (Domänenliste, 06.12.2026).

## 11. Domänen der Desktop-Instanz (Stufe 3)

Stand 06.12.2026, **vom Owner freigegeben am 06.12.2026** (mit dem
Erfassungs-Assistenten auch lokal, ohne Wartekorb). Legt fest,
welche Sammlungen eine Desktop-Instanz im Raum Me braucht (UC6 aufbauen,
UC7 stöbern und fragen, UC8 lokal erschließen) und damit den Umfang von
P1–P6 für Stufe 3. ADR 0015: SQL nur für die Domänen, die eine Instanz
braucht; der Server bleibt auf MongoDB (E12), die Domänen mit „ja“ gibt es
also in zwei Umsetzungen hinter **einer** Repo-Schnittstelle.

Grundlage: Sammlungsliste der
[Analyse §2.1](../../analysis/mongodb-zu-postgresql-analyse-und-empfehlung.md)
(22 feste, 6 je Library) und der heutige Code: Seit September sind 9
Sammlungen dazugekommen (in der Tabelle mit * markiert). Wellen wie in
Analyse §10; „—“ heißt: keine SQL-Umsetzung in Stufe 3.

**Leitregel für „nein“:** Was im lokalen Modus ausgeblendet ist (O3:
Mitglieder, Einladungen, Mails, öffentliches Publizieren und Website,
MCP-Kontoschlüssel), was nur der Betrieb des Servers braucht (Kosten,
Verwaltung, Prüfläufe), und was ein Sprachmodell berechnet hat, ohne als
Datei im Ordner zu liegen (eine leere Desktop-Datenbank könnte es nicht
aufbauen, Leitsatz 2).

### 11.0 Funktionen: online, offline oder beides

„Online“ heißt hier die Web-Instanz auf dem Server (MongoDB), „offline“ die
Desktop-Instanz mit eigener Datenbank (PGlite, Raum Me). Offline heißt nicht
„ohne Netz“: Was ein Sprachmodell oder den Secretary braucht, geht auch auf
dem Desktop nur mit Netz (E2, E20); das steht als „(Netz)“ dabei. Aus dieser
Tabelle folgen die Sammlungen in 11.1 und 11.2.

| Funktion | nur online | auch offline | nur offline | Begründung |
|---|:-:|:-:|:-:|---|
| Library anlegen und einstellen | | ✓ | | Desktop mit Speicher `local`, ein Besitzer (O1); `libraries` |
| Library aus dem Ordner aufbauen und nachziehen (`bibliothek_aus_verzeichnis`) | | ✓ | | UC6 und UC9, ohne Sprachmodell; schreibt Index, Twins, Vorlagen, Einstellungen |
| Archiv durchsehen, Datei-Vorschau, Twins ansehen | | ✓ | | Dateien im Ordner, Twin-Index in `shadow_twins__` |
| Erschließen: transkribieren, transformieren, in den Index aufnehmen | | ✓ (Netz) | | UC8; läuft als Job im Worker der App (`external_jobs`, `worker_heartbeats`), Secretary über das Netz; Verbrauch in `erschliessung_verbrauch__` |
| Transkript korrigieren | | ✓ | | liest und schreibt `transcript_segments__` |
| Vorlagen bearbeiten | | ✓ | | Datei maßgeblich, `templates` als Index |
| Galerie stöbern, Facetten, Volltext- und Feldsuche | | ✓ | | UC7; Index `doc_meta__` |
| Teppich der Dokumente, ähnliche Dokumente | | ✓ | | aus den Vektoren gerechnet, ohne Sprachmodell; liegt im Index (`teppich_*`, `similarity_neighbors`) |
| Fragen an die Library (Chat, Story-Modus) | | ✓ (Netz) | | UC7; Vektorsuche lokal, Antwort braucht Sprachmodell; `chats`, `queries`, `llm_models`, `user_story_perspektiven` |
| Sterne und Notizen an Dokumenten | | ✓ | | eigene im Raum Me; Galerie sortiert danach (ADR 0012); `source_user_states`, `source_comments` |
| Übersetzungen der Dokumente anzeigen | | ✓ | | liegen im Ordner (`uebersetzungen.json`) und im Index; neu übersetzen braucht Netz |
| Verbrauch je Library ansehen | | ✓ | | aus `erschliessung_verbrauch__` |
| Ohne Anmeldung starten (lokaler Besitzer) | | | ✓ | O1 Modus `lokal`; der Server bleibt auf Clerk |
| Medien im Datenordner der App ablegen | | | ✓ | O2 Modus `lokal`; der Server legt nach Azure |
| Sicherung durch Kopieren des Datenordners | | | ✓ | O3; der Server sichert über den Datenbank-Betrieb |
| Mitglieder, Co-Creators, Einladungen, Zugriffsanfragen | ✓ | | | Desktop hat einen Besitzer; im Raum We ist die Ordnerfreigabe die Hürde (O3) |
| Öffentlich publizieren, Website, öffentliche Startseite | ✓ | | | Besucher erreichen nur die Web-Instanz (Raum Us); `app_config` |
| Mails (Einladungen, Kontaktformular) | ✓ | | | kein Mail-Versand im lokalen Modus; `mail_log` |
| Speicher-Verbindungen OneDrive und Nextcloud am Konto | ✓ | | | Desktop arbeitet in Stufe 3 mit einem lokalen Ordner (auch einem von OneDrive gespiegelten); `storage_connections` |
| MCP-Brücke für Claude | ✓ | | | Brücke zur Desktop-Instanz ist Stufe 4; `mcp_account_keys`, `aktions_protokoll` |
| Werkbank, Agentensicht, Sitzungs-Register | ✓ | | | Arbeitsfläche des Wissensarchivs, bedient über die Brücke (Stufe 4); `agent_view_*` |
| Erfassungs-Assistent (Creation-Wizard) | | ✓ | | Owner 06.12.: Der Assistent vereinfacht die Erfassung, auch für den Besitzer selbst; `wizard_sessions` |
| Wartekorb des Assistenten (Einreichung, Freigabe, Promotion) | ✓ | | | Owner 06.12.: lokal nicht nötig; im Raum Me schreibt der Assistent direkt in den Ordner (Nachtrag zu ADR 0004, Umsetzung mit O3); `wizard_submissions` |
| Graph-Modus mit Unterstützungs-Kanten | ✓ | | | Kanten berechnet ein Sprachmodell, sie liegen nicht im Ordner; `doc_relations__` |
| Überschneidungs- und Synergie-Bericht | ✓ | | | eigener Job mit Sprachmodell, nicht im Ordner; `overlap_reports` |
| Videos mit Anmeldung abrufen (Cookie-Datei) | ✓ | | | mit `webseite_erschliessen` auf dem Desktop später; `video_logins` |
| Instanzdaten exportieren und importieren | ✓ | | | UC14 zwischen Server-Instanzen; Desktop später (Stufe 4/5) |
| Sprachmodelle pflegen (Verwaltung) | ✓ | | | Pflege auf dem Server; der Desktop liest die Liste, wie sie dorthin kommt, klärt O3 |
| Kosten, Speichermessung, Prüf- und Integrationsläufe | ✓ | | | Betrieb des Servers; `kostenbelege`, `speicher_schnappschuesse`, `library_verifications`, `integration_tests` |
| Event-Monitor, Session-Manager | ✓ | | | Alt-Weg des Servers (ADR 0001); `event_*` |
| DIVA-Texture (Bildwahl je Archiv-Item) | ✓ | | | Sonderfall einer Library; `archive_item_properties__` |

### 11.1 Je Library (`<domäne>__<libraryId>`)

| Sammlung | Desktop | Welle | Begründung |
|---|---|---|---|
| `doc_meta__` / Index-Sammlung (Meta, Abschnitte, Kapitel, Vektoren, Übersetzungs-Korrekturen) | **ja** | P6 | Kern von UC6/UC7: Galerie, Facetten, Retriever, Vektorsuche; Stufe 2 baut ihn aus Twins und Embedding-Dateien |
| `shadow_twins__` | **ja** | P5 | Twins sind Datei im Ordner, die Datenbank ist ihr Index (Stufe 2, Preset `import`); UC8 schreibt neue Twins |
| `transcript_segments__` * | **ja** | P5 | Schreibt die Audio-Transkription (UC8), Transkript-Korrektur liest sie; gehört zur Twin-Familie |
| `erschliessung_verbrauch__` * | **ja** | P1 | Jeder Pipeline-Schritt schreibt den Verbrauch mit; ohne Sammlung bräuchte die Pipeline einen Sonderweg für den lokalen Modus |
| `doc_relations__` | nein | — | Graph-Kanten aus einer Sprachmodell-Phase, nicht im Ordner; Graph-Modus später, wenn die Kanten als Datei vorliegen |
| `agent_view_coverage__`, `agent_view_worklists__`, `agent_view_sitzungen__` * | nein | — | Werkbank und Sitzungs-Register des Wissensarchivs; Betrieb über die Brücke (Stufe 4) |
| `archive_item_properties__` | nein | — | nur DIVA-Texture (Bildwahl je Archiv-Item) |

### 11.2 Fester Name (eine Sammlung je Instanz)

| Sammlung | Desktop | Welle | Begründung |
|---|---|---|---|
| `libraries` (`MONGODB_COLLECTION_NAME`) | **ja** | P2 | Library-Konfiguration; auf dem Desktop ein Besitzer (O1), keine geteilten Libraries |
| `templates` | **ja** | P1 | Vorlagen für UC8; die Datei ist maßgeblich, die Sammlung ihr Index (`templates-contracts` §6) |
| `llm_models` | **ja** | P1 | Modellwahl für Antworten (UC7, E2) und Transformationen; Befüllung auf dem Desktop klärt O3 |
| `chats`, `queries` | **ja** | P3 | Fragen und Verlauf (UC7), Antwort-Cache |
| `source_user_states` (Sterne), `source_comments` | **ja** | P3 | Die Galerie-Abfrage verbindet sie (`$lookup`, Sortierung nach Sternen, ADR 0012); eigene Sterne und Notizen im Raum Me. Im Raum We als Datei je Person (E13, Stufe 5) |
| `user_story_perspektiven` * | **ja** | P3 | Story-Perspektive der Person (UC7) |
| `external_jobs` | **ja** | P4 | UC8: Erschließen läuft als Job im Worker der App (O3: eigener Pool je Installation) |
| `worker_heartbeats` * | **ja** | P4 | Herzschlag des Workers; verwaiste Jobs werden daran erkannt |
| `library_members`, `library_access_requests` | nein | — | Mitglieder und Einladungen sind im lokalen Modus ausgeblendet (O3); im Raum We ist die Ordnerfreigabe die einzige Hürde |
| `mcp_account_keys` | nein | — | O3; die Brücke zur Desktop-Instanz bekommt in Stufe 4 einen lokalen Schlüssel |
| `aktions_protokoll` | nein | — | Begründungen der Brücken-Aktionen; kommt mit Stufe 4 (P1) |
| `mail_log` | nein | — | keine Mails im lokalen Modus (O3) |
| `storage_connections` * | nein | — | Zugänge zu OneDrive/Nextcloud am Konto; Stufe 3 arbeitet mit Speicher `local` (ein von OneDrive synchronisierter Ordner ist für die App lokal) |
| `video_logins` * | nein | — | Cookie-Datei für Video-Abrufe; mit `webseite_erschliessen` auf dem Desktop nachziehen |
| `app_config` | nein | — | nur `rootLibrarySlug` der öffentlichen Startseite |
| `event_jobs`, `event_batches`, `event_sessions` | nein | — | Event-Monitor und Session-Manager (ADR 0001), Alt-Weg des Servers |
| `wizard_sessions` | **ja** | P3 | Owner 06.12.: Erfassungs-Assistent auch lokal; Zwischenstand eines Durchlaufs |
| `wizard_submissions` | nein | — | Owner 06.12.: kein Wartekorb lokal; der Assistent schreibt im Raum Me direkt in den Ordner (Nachtrag zu ADR 0004) |
| `overlap_reports` | nein | — | eigener Berichts-Job mit Sprachmodell, nicht im Ordner |
| `kostenbelege` *, `speicher_schnappschuesse` * | nein | — | Kostenverteilung und Speichermessung des Servers (Admin) |
| `library_verifications`, `integration_tests` | nein | — | Prüf- und Reparaturläufe des Servers |

**Ergebnis:** 15 Sammlungen kommen auf den Desktop (P1: 3, P2: 1, P3: 6,
P4: 2, P5: 2, P6: 1), 22 nicht. P1 schrumpft gegenüber der Analyse auf
`templates`, `llm_models` und `erschliessung_verbrauch`; die übrigen
Blattdomänen der Analyse (`app_config`, `mail_log`, `aktions_protokoll`,
`mcp_account_keys`, `overlap_reports`, `integration_tests`,
`library_verifications`, `archive_item_properties`, `agent_view_*`) bleiben
auf MongoDB, bis eine spätere Stufe sie braucht.

### 11.3 Folgen für den Code

- Was im lokalen Modus „nein“ ist, darf auf dem Desktop nicht erreicht
  werden: Oberfläche und Routen blenden es über die Fähigkeit der
  Anmelde-Schicht aus (O3, „mehrere Nutzer“), nicht über eine
  Datenbank-Abfrage. Wird eine Nein-Domäne doch erreicht, meldet das Repo
  einen Fehler (kein stilles Leer-Ergebnis).
- Repos, die Nein-Domänen mitlesen, bekommen dort eine Fähigkeit statt
  einer SQL-Umsetzung: `LibraryService.hasSharedAccess` (Mitglieder,
  Zugriffsanfragen), `instanzdaten-repo` (liest sammlungsübergreifend),
  die Galerie-Abfrage nur für Sterne und Kommentare (beide „ja“).
- Zwei Stellen tragen die Mongo-Form über die Repo-Grenze und werden in
  P6 entschieden: der **Index-Schlüssel** `libraryKey`
  (`getCollectionNameForLibrary`, heute ein Sammlungsname) und die
  **Filter der Retriever** (`built.mongo`, Mongo-Filterobjekte aus
  `src/lib/chat/`). Die Drizzle-Umsetzung übersetzt beide; die Naht
  verschiebt sie nicht.
- Wartungsskripte (`src/lib/storage-remap/**`) und Nein-Domänen werden in
  der Naht nur aufgelistet, nicht umgebaut (Wächter-Test, Ausnahmeliste).

### 11.4 Stand der Naht (06.12.2026)

Die Naht ist geschlossen: Außerhalb von `src/lib/repositories/`,
`src/lib/db/` und `src/lib/mongodb-service.ts` greift kein Code einer
Desktop-Domäne mehr direkt auf MongoDB zu. Der Wächter
`tests/unit/repositories/mongo-naht.test.ts` hält das fest; er meldet
Treffer außerhalb der Ausnahmeliste und Ausnahmen, die nicht mehr greifen.

| Domäne (Welle) | Neue oder erweiterte Repos | Vorher direkt in |
|---|---|---|
| `libraries` (P2) | `libraries-repo`, `libraries-suche-repo`, `library-geteilter-zugang` | `LibraryService`, `chat/loader`, Route `access-request` |
| `external_jobs`, `worker_heartbeats` (P4) | `worker-herzschlag-repo`, `external-jobs-wartung-repo`, `external-jobs-fair-share-queries` (verschoben) | `external-jobs/worker-herzschlag`, `verwaiste-jobs`, Route `start` |
| Index (P6) | `index-meta-lesen`, `index-abschnitte-repo`, `index-meta-schreiben`, `vector-index-verwaltung` | 11 Routen unter `api/chat/[libraryId]`, DIVA-Klassifikation, Retriever `chunks`/`chunk-summary`, `facetten-aus-meta`, `golden-set/lauf`, vier Graph-Dienste |

Die übrigen Ja-Domänen (P1, P3, P5) lagen schon vorher hinter Repos.

**Ausnahmen** (mit Grund im Wächter):

- Repos neben dem Ordner: `external-jobs-repository` (mit `start-lock`,
  P4) und `wizard-session-repository` (P3) ziehen mit ihrer
  Drizzle-Umsetzung um; `event-job-repository`, `session-repository`
  gehören zur Event-Domäne (nein).
- Server-Werkzeuge: `storage-remap/**`, `thumbnail-repair-service`,
  `speicher/library-aufschluesseln`, `speicher/sammlungen-lesen`,
  `admin/alle-libraries`, `public/public-library-owner`,
  `library-verification/document-source`, `integration-tests/validators`,
  Routen `db-test`, `debug-libraries` und die Atlas-Diagnose
  `index-status-extended` (der Desktop braucht in P6 eine eigene).
- Später: `instanzdaten-format`, `instanzdaten-import` (Owner 06.12.2026).

### 11.5 Welle P1 (06.12.2026)

`templates`, `llm_models` und `erschliessung_verbrauch__` haben je zwei
Umsetzungen hinter einer Schnittstelle in `src/lib/repositories/`
(`*-speicher.ts`; Umsetzungen `*-mongo.ts` und `*-sql.ts`). Die Fassaden
(`TemplateRepository`, `db/llm-models-repo`, `db/llm-models-admin-repo`,
`erschliessung-verbrauch-repo`, `erschliessung-hochrechnung-repo`) behalten
ihre Namen und Signaturen; Aufrufer ändern sich nicht.

- **Treiberwahl:** `KS_DB_MODE` (`mongodb` | `postgres`), ausdrücklich
  gesetzt wie `KS_AUTH_MODE` und `KS_MEDIA_MODE` (`src/lib/db/modus.ts`,
  Wahl in `src/lib/db/umsetzung.ts`). Server, CI, Vitest und die heutige
  Desktop-App stehen auf `mongodb`; O3 setzt `postgres` mit
  `DATABASE_URL=pglite:<datenordner>`. Unter `postgres` gehen nur die
  Domänen mit SQL-Umsetzung über `src/lib/db/`, alle anderen bleiben bis
  zu ihrer Welle auf MongoDB.
- **Schema:** `src/lib/db/schema/` je Domäne, Migration
  `drizzle/0001_p1_blattdomaenen.sql`. Der Verbrauch ist eine Tabelle mit
  Spalte `library_id` statt einer Sammlung je Library. Zeitangaben, die
  MongoDB als ISO-Text hält, bleiben Text (Filter vergleichen Text wie
  dort); `templates` nutzt `timestamptz`.
- **Gewollte Abweichungen in SQL:** Reihenfolge der Sprachmodelle und
  Hochrechnung schreiben in einer Transaktion (alles oder nichts); der
  Verbrauchs-Aufruf ist ein einziger Ausdruck (`ON CONFLICT … WHERE NOT
  aufrufe @> …`) statt Upsert mit Wiederholung.
- **Contract-Tests:** `tests/unit/repositories/*-vertrag.test.ts` fahren
  dieselben Fälle über die Fassaden gegen eine Mongo-Attrappe
  (`tests/unit/db/mongo-attrappe.ts`) und PGlite im Speicher; mit
  `KS_TEST_POSTGRES_URL` zusätzlich gegen PostgreSQL 18.
- **Entfernt:** `TemplateRepository.migrateTemplateId` (ohne Aufrufer; lief
  in MongoDB ohnehin in den eindeutigen Index).
- **Offen für O3:** Wer die Migrationen beim Start einspielt
  (`migrieren()` aus `postgres.ts`) und wie die Sprachmodell-Liste auf den
  Desktop kommt (Tabelle 11.2).

### 11.6 Welle P2 (06.12.2026)

`libraries` hat zwei Umsetzungen hinter einer Schnittstelle
(`libraries-speicher.ts`): Konten in `libraries-mongo.ts` /
`libraries-sql.ts`, Abfragen über alle Konten in `libraries-suche-mongo.ts` /
`libraries-suche-sql.ts`. Die Fassaden `libraries-repo` und
`libraries-suche-repo` behalten Namen und Signaturen; `LibraryService`
ändert sich nur bei `hasSharedAccess`.

- **Schema:** `src/lib/db/schema/libraries.ts`, Migration
  `drizzle/0002_p2_libraries.sql`. Aus dem MongoDB-Dokument je Konto
  `{ email, name, libraries[], lastUpdated }` werden zwei Tabellen:
  `library_accounts` (E-Mail, Name, Zeitstempel) und `libraries` (eine
  Zeile je Library mit Besitzer `owner_email`, Stelle `position`, Kennung
  `id` und der ganzen Library als JSON in `daten`). Die Spalte Besitzer
  trägt die Web-Instanz mit vielen Konten; der Desktop hat dort einen Wert
  (Zielbild Betriebsarten §11, Leitplanke 3).
- **Schnittstelle ohne Treiber-Formen:** Ein- und Ausgaben sind einfache
  Daten; die Mongo-Umsetzung gibt Konten ohne `_id` heraus. Der Durchlauf
  `scanOwnerEmailByLibraryId(libraryId, sammlungsName)` entfällt;
  Chat-Loader (Migrationspfad) und Zugriffsanfrage nutzen
  `findOwnerEmailByLibraryId`. Gleiches Ergebnis, solange
  `MONGODB_COLLECTION_NAME` fehlt oder `libraries` heißt (Server,
  Desktop-App); der Loader las bisher fest `libraries`.
- **Geteilter Zugang als Fähigkeit (§11.3):** `geteilterZugang()` aus
  `library-geteilter-zugang.ts` antwortet je Library auf `moeglich(id)`
  (MongoDB ja, SQL nein) und prüft erst dann `hatZugang`.
  `LibraryService.hasSharedAccess` fragt zuerst die Fähigkeit; ohne sie ist
  die Antwort ausdrücklich „kein Zugriff“. `library_members` und
  `library_access_requests` werfen unter `postgres` einen Fehler
  (`verlangeMongoDb` aus `src/lib/db/umsetzung.ts`), statt leer zu antworten
  oder still nach MongoDB zu gehen.
- **Gewollte Abweichungen in SQL:** Eine E-Mail hat höchstens ein Konto
  (Primärschlüssel; MongoDB erzwingt das nicht, der Dienst legt aber nur an,
  wenn keins existiert). Schreiben ersetzt die Libraries eines Kontos in
  einer Transaktion. Mehrere Treffer (dieselbe Library in zwei Konten)
  kommen nach Besitzer und Stelle statt in natürlicher Reihenfolge. Felder
  mit `undefined` fehlen in `daten`, MongoDB schreibt dort `null`.
- **Contract-Tests:** `libraries-vertrag`, `libraries-suche-vertrag` und
  `library-service-vertrag` (Anlegen, Lesen, Ändern, Auflisten, Löschen
  über `LibraryService`; Fähigkeit; Nein-Domänen). Die Mongo-Attrappe kennt
  dafür Aggregation, `$regex`, `$nin` und `$set` mit positionalem `$`
  (`tests/unit/db/mongo-attrappe-stufen.ts`).
- **Build:** `LibraryService` liegt per dynamischem Import im Client-Graphen
  der `StorageFactory` (`storage-factory` → `onedrive/token-db`). Wie MongoDB
  lagert `next.config.js` im Browser-Bündel deshalb auch die SQL-Treiber
  (`postgres`, `@electric-sql/pglite`, `drizzle-orm/pglite|postgres-js`) und
  `node:`-Module aus; der Server-Build bleibt unverändert.
- **Bleibt auf MongoDB:** die Server-Werkzeuge der Ausnahmeliste in §11.4,
  die `libraries` direkt lesen (`admin/alle-libraries`,
  `public/public-library-owner`, `storage-remap/**`, Routen `db-test`,
  `debug-libraries`).
- **Offen für O3:** `getSharedLibrariesForUser` liest Mitglieder und
  Anfragen; unter `postgres` meldet das Repo den Fehler, den der Dienst
  heute protokolliert und mit einer leeren Liste beantwortet. Die Route
  blendet die geteilten Libraries mit der Fähigkeit der Anmelde-Schicht
  aus (O3).

### 11.7 Welle P3 (06.12.2026)

Sterne (`source_user_states`), Kommentare (`source_comments`), Chats
(`chats`), Fragen-Log und Antwort-Cache (`queries`), Story-Perspektiven
(`user_story_perspektiven`) und die Sitzungen des Erfassungs-Assistenten
(`wizard_sessions`) haben je zwei Umsetzungen hinter einer Schnittstelle in
`src/lib/repositories/` (`*-speicher.ts`, `*-mongo.ts`, `*-sql.ts`). Die
Fassaden behalten Namen und Signaturen: `source-user-states-repo`,
`source-comments-repo`, `db/chats-repo`, `user-story-perspektive-repo`,
`db/queries-repo`, `db/queries-popular`, `db/queries-verbrauch`,
`db/queries-verwaltung`. `wizard_submissions` gehört nicht dazu.

- **Schema:** `src/lib/db/schema/sterne-kommentare.ts`, `chats-fragen.ts`,
  `perspektiven-assistent.ts`; Migration `drizzle/0003_p3_sterne_chats.sql`.
  Jede Sammlung wird eine Tabelle; Personen stehen als E-Mail-Spalte darin
  (Leitplanke 3). Was gesucht oder sortiert wird, ist Spalte; der Rest eines
  Fragen-Logs, einer Perspektive oder einer Assistenten-Sitzung liegt als
  JSON in `daten`. Sterne haben den Schlüssel (Library, Datei, Person).
- **Umzug:** `src/lib/wizard-session-repository.ts` liegt jetzt als
  `repositories/wizard-session-repo.ts` bei den anderen Repos; die Ausnahme
  im Wächter `mongo-naht.test.ts` ist gestrichen. `getQueriesCollection` ist
  keine öffentliche Funktion mehr.
- **Index-Zählung für den Cache-Hash:** `getDocumentCount` und
  `getFilteredDocumentCount` zählen Meta-Dokumente des Index (Domäne P6).
  Die Abfrage steht jetzt in `index-meta-lesen.ts`
  (`countMetaDocs`, neu `countMetaDocsByFilter`) und zieht mit P6 um;
  `queries-repo` holt keine rohe Sammlung mehr.
- **Bausteine für P6:** Die Galerie verbindet den Index mit Sternen und
  Kommentaren per `$lookup` in `vector-repo` (`buildFavoriteLookupStages`,
  `buildCommentLookupStages`, jetzt in `source-user-states-mongo.ts` und
  `source-comments-mongo.ts`). Einen Weg über zwei Datenbanken baut P3
  nicht. Für P6 stehen bereit: `sterneJeQuelle` (Sterne je Datei mit
  Namen), `quellenMitMindestSternen` (`fileIdsMitMindestSternen`, Filter
  `starred=<k>`) und `zahlen` (Kommentare je Datei). Unter `postgres` liegen
  die Tabellen in derselben Datenbank wie der künftige Index; P6 kann sie
  direkt verbinden.
- **Gewollte Abweichungen in SQL:** Ausgaben beider Umsetzungen kommen ohne
  MongoDB-`_id` (Chat-Liste, Assistenten-Sitzungen, Fragen-Logs; Aufrufer
  lasen sie nicht). Felder mit `undefined` fehlen in `daten`, MongoDB
  schreibt `null`; `teilweiseAendern` mit `undefined` lässt ein Feld in SQL
  stehen. Kommentar-Kennungen sind in SQL 24 Hex-Zeichen wie eine ObjectId.
  Gleiche Zeitstempel ordnet SQL zusätzlich nach Kennung. Eine
  Perspektive ersetzt in SQL das ganze Objekt (MongoDB `$set` auf dieselben
  Felder, gleiches Ergebnis). Die Gruppen der Verwaltungssicht zählt SQL mit
  Fensterfunktionen statt `$group`; die Suche nimmt den Text wörtlich
  (MongoDB: maskierter `$regex`).
- **Contract-Tests:** `sterne-vertrag`, `kommentare-vertrag`,
  `chats-vertrag` (Chats und Perspektiven), `wizard-sitzungen-vertrag`,
  `fragen-vertrag`, `fragen-verwaltung-vertrag`. Was die Attrappe dafür
  zusätzlich kann (`$addToSet`, `$push` mit `$each`/`$position`, ObjectId,
  Sortierung und Projektion an `find`, weitere Aggregationsstufen), steht
  in `tests/unit/db/mongo-attrappe-p3*.ts` und gilt nur für Testdateien,
  die es importieren.
- **Bleibt auf MongoDB:** die Galerie-Abfrage mit `$lookup` (P6), die
  Server-Werkzeuge der Ausnahmeliste in §11.4, Instanzdaten-Export und
  -Import sowie `storage-remap`, die diese Sammlungen direkt lesen.
- **Offen für O3:** wer die Migrationen beim Start einspielt (wie P1, P2).

### 11.8 Welle P4 (06.12.2026)

`external_jobs` und `worker_heartbeats` haben je zwei Umsetzungen hinter
einer Schnittstelle (`external-jobs-speicher.ts`,
`worker-herzschlag-speicher.ts`; Umsetzungen `*-mongo*.ts` und `*-sql*.ts`).
`ExternalJobsRepository` liegt jetzt unter `src/lib/repositories/` (mit der
Basisklasse für Lesen und Worker); `src/lib/external-jobs-repository.ts`
leitet nur weiter, damit die rund 95 Aufrufer bleiben, wie sie sind. Die
Fassaden `worker-herzschlag-repo` und `external-jobs-wartung-repo` behalten
Namen und Signaturen. Die Ausnahme für `external-jobs-repository` und
`start-lock` im Wächter `mongo-naht.test.ts` entfällt (§11.4). Die
Event-Domäne (ADR 0001) bleibt unberührt.

- **Schema:** `src/lib/db/schema/external-jobs.ts`, Migration
  `drizzle/0004_p4_auftraege.sql` (vom Generator; von Hand nur die
  Kopfzeilen). **Eigene Spalten** bekommt, was der Worker zum Holen,
  Sperren und Aufräumen filtert oder sortiert: Kennung, Art, Status,
  Pool (`worker_pool_id`, Pflicht), Worker (`worker_id`), `claimed_at`,
  Start-Sperre (`start_lock`, JSON), Nutzer, Library, `created_at`,
  `updated_at`. **JSON bleibt** der Rest des Auftrags in `daten`
  (Schritte, Trace, Log, Parameter, Ergebnis, Fehler, Meta): Er wird
  nur ganz gelesen und von der Pipeline frei erweitert. Die fünf Felder,
  nach denen Listen und „neuester Auftrag“ suchen (Quelle-ID und -Name,
  Ergebnis-ID, Batch-ID und -Name), sind **generierte Spalten** aus
  `daten`, damit Indizes greifen, ohne dass sie doppelt geschrieben
  werden. Datumswerte in `daten` tragen die Form `{ "$date": ISO }`, damit
  sie als `Date` zurückkommen. `worker_heartbeats`: Worker, Pool, PID,
  Rechner, Beginn, letztes Lebenszeichen.
- **Holen ohne Doppelvergabe:** In SQL ein einziger Ausdruck: Köpfe je
  Library wählen (wenigste laufende, am längsten wartend, Library-Kennung
  nach Bytes, ohne Library zuletzt, wie `pickNextLibrary`), die Zeile mit
  `FOR UPDATE SKIP LOCKED` sperren und im selben Ausdruck auf `running`
  setzen. Läuft auf PostgreSQL und PGlite gleich. Die Start-Sperre ist ein
  bewachtes `UPDATE … WHERE start_lock IS NULL OR status = 'failed'`,
  wie der Mongo-Filter `startLockFreiFilter` (zog von `start-lock.ts` in
  `external-jobs-mongo-sammlung.ts`).
- **Gewollte Abweichungen in SQL:** Greifen zwei Worker zugleich nach zwei
  wartenden Aufträgen, bekommt in SQL jeder einen; in MongoDB kann der
  zweite leer ausgehen und holt beim nächsten Takt. Doppelt vergeben wird
  in keiner Umsetzung. Mehrteilige Änderungen (Status mit Span, Meta,
  Schritte) laufen in einer Transaktion. Der Pool ist Pflicht und wird auf
  Gleichheit geprüft (kein Altbestand ohne Pool). Der Herzschlag hat
  keinen TTL-Index; alte Einträge (über 7 Tage) löscht das Schreiben.
  Gleichstände in Listen ordnet zusätzlich die Auftrags-Kennung. Leere
  Felder fehlen im gelesenen Auftrag, MongoDB liefert dort teils `null`.
  „Geändert“ heißt in SQL „Zeile getroffen“.
- **Contract-Tests:** `external-jobs-vertrag` (Schreiben, Start-Sperre
  gleichzeitig, Neuversuch, Trace), `external-jobs-lesen-vertrag` (Listen,
  Filter, Zähler) und `external-jobs-worker-vertrag` (gerechte Verteilung,
  „zwei Worker greifen gleichzeitig zu, nur einer bekommt den Auftrag“,
  Pools, hängende Aufträge, Herzschlag, verwaiste Aufträge über
  `raeumeVerwaisteJobs`), gegen die Mongo-Attrappe und PGlite, mit
  `KS_TEST_POSTGRES_URL` auch gegen PostgreSQL 18. Die Attrappe kennt
  dafür Pipeline-Updates, `arrayFilters` und `findOneAndUpdate`
  (`tests/unit/db/mongo-attrappe-p4.ts`).
- **Build:** Die Fassade zieht die SQL-Umsetzung nur auf dem Server; im
  Browser-Bündel lagert `next.config.js` die Treiber seit P2 aus.
- **Offen für O3:** eigener Pool je Installation (`JOBS_WORKER_POOL_ID`),
  Start des Workers in der Desktop-App, Migrationen beim Start.

### 11.9 Welle P5 (06.12.2026)

Twin-Index (`shadow_twins__<libraryId>`) und Transkript-Abschnitte
(`transcript_segments__<libraryId>`) haben je zwei Umsetzungen. Der Kern
liegt hinter `shadow-twin-speicher.ts` (`ShadowTwinSpeicher`,
`ShadowTwinPflege`, `ShadowTwinAbfragen`) mit `shadow-twin-mongo.ts` und
`shadow-twin-sql.ts` (dazu `-sql-hilfen`, `-sql-abfragen`, `-pflege-sql`);
die Abschnitte hinter `transcript-segments-speicher.ts`. Die Fassaden
`shadow-twin-repo` und `transcript-segments-repo` behalten Namen und
Signaturen; Prüfung, Auswahl der Artefakte und das Abflachen bleiben dort.
Die kleinen Twin-Repos (`shadow-twin-check-stand`, `-location`,
`-index-vermerk`, `-sammeldatei`, `-suche`, `-transformationen`,
`-uebergabe`, `twin-familien-seite`, `bestand-zaehlen`,
`textumfang-zaehlen`) behalten ihren MongoDB-Code an Ort und Stelle und
wählen über `waehleUmsetzung()` die SQL-Schwester; `src/lib/shadow-twin/**`
ändert sich nicht. `ArtifactKey` bleibt, wie er ist.

- **Schema:** `src/lib/db/schema/shadow-twins.ts`, Migration
  `drizzle/0005_p5_twins.sql`. Je Domäne eine Tabelle mit Spalte
  `library_id`, Primärschlüssel `(library_id, source_id)` wie der
  eindeutige Index in MongoDB. Eigene Spalten mit Index für das, was
  gefiltert, sortiert oder eindeutig gehalten wird: `parent_id`,
  `source_name`, `source_content_hash`, `composite_sources` (Textliste,
  GIN-Index). Artefakte, Bild-Fragmente, Sync-Stand, Prüfstand und
  Quell-Frontmatter bleiben JSON (`jsonb`). Die Quell-Kennung ist eine
  einfache Textspalte ohne Annahme, dass sie stabil bleibt.
- **Anlegen oder ersetzen wie in MongoDB:** Ein Artefakt schreiben ist
  `INSERT … ON CONFLICT (library_id, source_id) DO UPDATE`; der Kopf
  (Besitzer, Name, Ordner) kommt nur beim Anlegen hinein wie `$setOnInsert`.
  Das Artefakt wird am Pfad `artifacts.<art>.<vorlage>.<sprache>` in einem
  Ausdruck eingesetzt, ohne die übrigen Artefakte zu lesen; zwei Läufe an
  verschiedenen Artefakten derselben Quelle überschreiben sich nicht.
- **Gewollte Abweichungen in SQL:**
  - Ein Bild-Fragment ersetzen ist ein Ausdruck statt `$pull` und `$push`.
  - Wo MongoDB in natürlicher Reihenfolge liefert (alle Twins, Fragment-
    und Korrektur-Suche), sortiert SQL nach Anlage und Quell-Kennung.
  - Sortieren nach Namen und Blättern nach Kennung vergleichen Bytes
    (`COLLATE "C"`) wie MongoDB; fehlende Namen kommen zuerst.
  - Die Fragment-Suche vergleicht klein geschrieben (`lower()`) statt mit
    einem Muster ohne Groß-/Kleinschreibung; Sonderzeichen im Namen wirken
    nicht als Muster.
  - Die Prüfung „Text unverändert“ vor einem Neuschreiben liest nur den
    Markdown-Text des Artefakts.
  - Vorlagen-Namen mit Punkt landen verschachtelt wie unter MongoDB.
  - Zählungen und Korrektur-Suche gehen mit Frontmatter, das kein Objekt
    ist, nachsichtiger um (es zählt als leer).
  - `undefined` wird wie bei BSON zu `null`.
- **Contract-Tests:** `shadow-twins-vertrag` (Aufbau aus dem Ordner,
  Erschließen) und `shadow-twins-umzug-vertrag` (Umbenennen, Verschieben
  mit neuer Kennung, Transkript-Korrektur, Sammeldatei, Suche, Übergabe)
  gegen Mongo-Attrappe und PGlite. Die Attrappe lernt dafür `$unset`,
  `$pull`, `updateMany`, `$gt`, Pfad-Projektion und mehr Aggregation
  (`tests/unit/db/mongo-attrappe-p5.ts`). Korrektur-Suche, Index-Vermerke,
  Bestand und Textumfang laufen über Aggregationen, die die Attrappe nicht
  kennt; `shadow-twins-zaehlungen-sql` prüft sie nur gegen PGlite mit den
  Werten, die die MongoDB-Abfrage liefert.
- **Bleibt auf MongoDB:** Server-Werkzeuge, die die Sammlung direkt lesen:
  `storage-remap/**` (Umschlüsseln und Sicherung),
  `speicher/library-aufschluesseln`, `image/thumbnail-repair-service`.
- **Offen:** Wechselnde Datei-Kennungen (Z2) sind nicht gelöst; die
  Tabelle verlässt sich auf keine stabile Kennung. Wer die Migration
  einspielt, entscheidet O3.

### 11.10 Welle P6 (07.12.2026)

Der Index je Library (`doc_meta__<libraryId>`, Name aus
`config.chat.vectorStore.collectionName`: Meta-Dokument je Datei,
Abschnitte, Kapitel, Vektoren, Übersetzungen und ihre Korrekturen) hat
zwei Umsetzungen. Die beiden Stellen aus §11.3, die die MongoDB-Form über
die Repo-Grenze trugen, sind ersetzt:

- **Index-Ort statt Sammlungsname.** Die Index-Repos bekommen einen
  `IndexOrt` (`index-ort.ts`: `libraryId`, dazu `sammlung` nur für die
  MongoDB-Umsetzung); `indexOrtFuer(library)` leitet ihn ab und wirft ohne
  Sammlungsnamen mit demselben Text wie `getVectorCollectionName`.
  `waehleIndex(ort, { mongodb, postgres })` ist die eine Stelle, an der ein
  Index-Repo die Umsetzung wählt (über `waehleUmsetzung`).
- **Filterbeschreibung statt MongoDB-Filter.** `index-filter.ts` beschreibt
  Filter als reine Daten (`gleich`, `ungleich`, `einer`, `keiner`,
  `vorhanden`, `groesser`, `istListe`, `muster`, `musterAlsText`, `oder`,
  `und`; Hilfen `f.*`, `auswahlAlsFilter`, `rohauswahlAlsFilter`).
  `inMongoFilter` (`index-filter-mongo.ts`) ergibt das Objekt, das Routen,
  Retriever und Repos vorher selbst bauten; zwei Bedingungen, die sich nicht
  zusammenführen lassen, sind ein Fehler statt eines stillen Überschreibens.
  `filterSql` (`index-filter-sql.ts`) übersetzt in SQL über JSON-Pfade. Die
  Retriever bekommen `built.index` statt `built.mongo`; Publikations-,
  Entwurfs-, Website- und Typ-Ausschluss, Suche und Facetten-Auswahl liefern
  Bedingungen, die der Aufrufer anhängt.

Umgestellt sind die Repos `vector-repo`, `vector-repo-sums`, `vector-rekey`,
`index-meta-lesen`, `index-meta-schreiben`, `index-abschnitte-repo`,
`index-dokumente-repo`, `index-aufbau-vermerk`, `doc-meta-felder`,
`doc-meta-liste`, `chunk-publication-status`, `website-file-ids`,
`textumfang-zaehlen`, `bestand-zaehlen`, `vector-index-verwaltung` und ihre
Aufrufer (Routen unter `api/chat/[libraryId]`, DIVA-Klassifikation,
Retriever, Ingestion, Graph-Dienste, Brücken-Werkzeuge, Aufbau aus dem
Ordner, Golden Set, Hochrechnung).

- **Schema:** `src/lib/db/schema/index-dokumente.ts`, Migration
  `drizzle/0006_p6_index.sql`. Eine Tabelle `index_dokumente`,
  Primärschlüssel `(library_id, id)` (`id` = `_id` des MongoDB-Dokuments),
  eigene Spalten für `kind` und `file_id` (Indizes je Library), das übrige
  Dokument als `jsonb` in der Form des MongoDB-Dokuments. Der Vektor steht
  in `embedding` (pgvector, 4 Byte je Wert) **ohne feste Dimension**, die
  Dimension je Zeile daneben: Libraries rechnen mit verschiedenen Modellen.
- **Galerie:** `index-sql-galerie.ts` verbindet Index, Sterne
  (`source_user_states`) und Kommentare (`source_comments`) in einer
  Abfrage, wie die `$lookup`-Pipeline: Mitglied bekommt Zahl, Namen und
  „eigener Stern“, Gast bei `starCountsPublic` nur die Zahl, sonst nichts
  (ADR 0012); Sortierung nach Sternen, Priorität und Datum wie
  `buildGallerySort`, Spalten-Sortierung mit leeren Werten am Ende.
  Facetten (`index-sql-facetten.ts`) zählen wie `$facet`: Wert oben oder in
  `docMetaJson`, Listen je Element, Auswahl der eigenen Facette
  ausgenommen, aufsteigend. Gruppen (`findDocsGrouped`) und Summen wie
  bisher.
- **Vektorsuche:** `index-sql-vektoren.ts`, exakt nach Kosinus-Abstand
  (`<=>`), ohne Näherungs-Index. Bedeutung wie `$vectorSearch`: ohne
  `kind` nur Abschnitte und Kapitel, Score = (1 + Kosinus) / 2 wie Atlas
  bei `cosine`. Ein HNSW-Index bräuchte eine feste Dimension (und höchstens
  2.000 Werte bei `vector`); Modelle mit 2.048 Werten gibt es im Bestand.
  **Gemessene Grenze** (PGlite im Prozess, 2.048 Werte je Vektor, topK 20,
  Median aus 5 Läufen, Test `index-vektoren-messung` mit
  `KS_P6_MESSUNG=1`, Entwicklungsrechner unter Windows, 07.12.2026):

  | Abschnitte | ohne Filter | mit Filter (Facette, ¼ der Abschnitte, + Entwurfs-Ausschluss) | Schreiben |
  |---|---|---|---|
  | 5.000 | 310 ms | 168 ms | 66 s |
  | 10.000 | 575 ms | 270 ms | 61 s für 5.000 dazu |
  | 20.000 | 1.540 ms | 579 ms | 134 s für 10.000 dazu |

  Die Suche wächst mit der Zahl der Abschnitte (bei 20.000 etwas stärker
  als linear). **Grenze:** Bis etwa 10.000 Abschnitte je Library bleibt
  eine Frage unter 0,6 s, bei 20.000 sind es 1,5 s ohne Filter. Große
  Konferenz-Libraries haben über 40.000 Abschnitte; für sie braucht die
  Desktop-Instanz einen Näherungs-Index (offen für O3). Schreiben
  kostet rund 13 s je 1.000 Vektoren (Aufbau aus dem Ordner).
- **Laut statt still:** Ein Vektor mit anderer Länge als die Dimension der
  Library wird beim Schreiben abgelehnt; eine Anfrage anderer Länge, oder
  Vektoren anderer Länge im Index der Library, sind bei der Suche ein
  Fehler. Nichts wird gekürzt oder umgerechnet.
- **Index-Verwaltung und Diagnose:** `vektorSuchArt()` meldet `exakt`; die
  Routen `index` und `index-status` antworten dann „exakte Suche, kein
  Suchindex“ mit den Zahlen, statt Atlas zu fragen; `ensureVectorIndex`,
  `dropVectorIndex` und `ensureFacetIndexes` haben nichts zu tun.
  `index-status-extended` (Atlas-Diagnose mit Schreib-/Lese-Test) antwortet
  unter `postgres` mit 501 und klarer Meldung; eine eigene Desktop-Diagnose
  ist nicht gebaut.
- **Gewollte Abweichungen in SQL:**
  - Muster (`muster`) sind POSIX-Ausdrücke (`~`, `~*`) statt PCRE; für
    die Muster im Code (Anfang, Text, Ziffern) gleich.
  - Gleichstände ordnet zusätzlich die Kennung (Bytes); `favoriteVoters`
    stehen nach Zeitpunkt des Sterns.
  - Datumswerte kommen als ISO-Text zurück (der Index speichert sie so).
  - Vektoren speichert SQL als float32, MongoDB als float64; Scores
    weichen ab der siebten Stelle ab.
  - Kein Zeitlimit für Textumfang und Vektorsuche (PGlite kennt kein
    `statement_timeout` je Abfrage); `maxTimeMS` wirkt nur unter MongoDB.
  - Gruppen-Schlüssel, die Listen sind, und Sortieren nach Listenfeldern
    sind ein Fehler statt MongoDBs Sonderregeln.
  - Falsche Vektorlänge wirft nur unter SQL (MongoDB unverändert).
  - Ein Dokument ohne Kennung, Art oder `fileId` (Text) oder mit fremder
    `libraryId` lehnt SQL beim Schreiben ab; MongoDB nimmt es an.
  - Der Website-Ausschluss mit einer Website-Seite ohne `fileId` wirft,
    statt sie still zu ersetzen.
- **Contract-Tests:** `index-aufbau-vertrag` (Ingest, zweiter Ingest,
  Vektoren zurücklesen, Seiten nach `fileId`, Aufbau-Vermerk, Umschlüsseln
  und Löschen) und `index-galerie-vertrag` (Filter aller Arten) gegen
  Mongo-Attrappe und PGlite; Galerie mit Sternen (ADR 0012), Seiten und
  Facetten sowie `index-vektoren-vertrag` (Kosinus, Filter, Dokumentsuche,
  Längenfehler, Index-Verwaltung) nur gegen PGlite mit festen Werten, weil
  die Attrappe `$lookup`, `$facet` und Atlas `$vectorSearch` nicht
  nachbildet. `index-filter-mongo` belegt, dass die Beschreibung unter
  MongoDB die alten Objekte ergibt; die vorhandenen Tests der Filter
  (`publication-filter`, `docs-suchfilter`, `facet-scope`,
  `website-ausschluss`, `stern-filter`) vergleichen über `inMongoFilter`
  mit den alten Objekten. Neue Fähigkeiten der Attrappe (Suchindex-Meldung,
  `bulkWrite` mit Upsert, `$type`, `$gt`, `$expr` mit `$regexMatch`,
  Pfad-Projektion an `find`): `tests/unit/db/mongo-attrappe-p6.ts`.
- **Bleibt auf MongoDB:** `index-status-extended`, `storage-remap`
  (`remap-index`), `integration-tests/validators`, `speicher/**`, Skripte
  unter `scripts/`, die alte Sammlung `doc_meta` (`doc-meta-repo`,
  nur `computeDocMetaCollectionName` wird noch genutzt) und
  `doc_relations` (nicht Teil von P6).
- **Vorgefunden, nicht behoben:** `summaryTask` in `chunks.ts` filtert mit
  `kind: 'chunk'`; `convertShortTitleToFileIds` vergleicht mit der ganzen
  Liste; die Summary-Retriever schließen Entwürfe nicht aus; Suchbegriffe
  gehen unmaskiert als Muster in die Abfrage; `getDocumentCount` und
  `getFilteredDocumentCount` liefern bei einem Fehler still 0.
- **Offen für O3:** wer die Migration beim Start einspielt (pgvector lädt
  `src/lib/db/pglite.ts` schon seit P0); ein Näherungs-Index, falls eine
  Library über der gemessenen Grenze liegt (feste Dimension je Library
  nötig, z. B. eigene Spalte oder Teil-Index je Dimension).
