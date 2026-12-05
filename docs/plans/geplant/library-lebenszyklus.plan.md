---
name: library-lebenszyklus
overview: "Lebenszyklus einer Library als Anwendungsfälle, die Entwicklung dagegen gemappt. Leitsatz: Die Datei ist die Wahrheit. Jede Instanz (Web, Desktop) hat ihre eigene Datenbank als abgeleiteten Index und baut ihn aus dem Verzeichnis, ohne Sprachmodell. Abgleich nur über das Dateisystem. Räume: Me (allein, lokal), We (geteilter Ordner, jeder mit eigener lokaler Datenbank), Us (Web-Instanz, veröffentlichen)."
status: geplant
todos:
  - id: d0-entscheide
    content: "D0 — Owner-Entscheide E10–E17, ADR 0015 (Datei ist die Wahrheit) annehmen."
    status: pending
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
    content: "A1–A3 — Co-Creators über das eigene Speicher-Konto ausweisen (Clerk bleibt für Lesende und Kommentierende); Speicher-Verbindung je Person, Prüfstelle, Nextcloud-Login-Flow; nur nach E17 und eigenem ADR."
    status: pending
  - id: stufe-6-smartphone
    content: "Stufe 6 — Smartphone als Oberfläche einer Desktop-Instanz im eigenen Netz (gekoppelt, nicht anonym)."
    status: pending
---

# Lebenszyklus einer Library: Anwendungsfälle und Stufen

Stand 05.12.2026. Owner-Vorgabe vom selben Tag, **Vorschlag, Abnahme offen**.
Ersetzt den Entwurf „Datenort je Library“ (PR #562, erste Fassung) und
schlägt [ADR 0015](../../adr/0015-datei-ist-die-wahrheit.md) vor. Ergänzt
[`offline-desktop.plan.md`](offline-desktop.plan.md).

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
| UC15 | Us | Co-Creator weist sich über das eigene Speicher-Konto aus (OneDrive, Nextcloud): Ordnerfreigabe ist die Bedingung fürs Mitgestalten; Lesende und Kommentierende melden sich weiter über Clerk an | Clerk für alle, Co-Creators mit Zugang des Owners | Speicher-Verbindung je Person, Prüfstelle (Abschnitt 6a) | A1–A3 |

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
| **Embeddings** | nur in der Datenbank | **neu**: eine Datei je Dokument neben dem Twin (E10) |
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

## 6a. Co-Creators über den Speicher ausweisen (Vorschlag)

**Owner 05.12.2026, erste Idee:** Anmeldung nur über den Speicher, Clerk
entfällt. **Präzisiert am selben Tag:** Clerk bleibt für alle, die sich nur
ausweisen müssen (Kommentieren, Sterne, nicht-öffentliche Library lesen) —
einfach, viele Anbieter fertig eingebunden. **Co-Creators** weisen sich
zusätzlich über den Speicher aus: Wer mitgestalten will, braucht ein eigenes
Speicher-Konto, das den Library-Ordner erreicht.

**Empfohlene Form:** Clerk bleibt der *einzige* Anmelde- und
Sitzungsmechanismus. Das Speicher-Konto ist kein zweiter Login, sondern ein
**Zugangsnachweis**, den die Person in ihrem Konto verbindet (wie heute eine
OneDrive-Verbindung). Damit entfallen eigene Sitzungen, eigenes
Konten-Register und das Verknüpfen mehrerer Identitäten — das bleibt bei
Clerk.

**Regel:** Rolle „mitgestalten“ = Einladung in der Instanz **und** eigenes
Speicher-Konto, das den Ordner schreibend erreicht. Die Instanz prüft beides
beim Annehmen der Einladung und bei jedem schreibenden Zugriff (Ergebnis
kurz zwischengespeichert). Wird die Ordnerfreigabe entzogen, endet das
Mitgestalten von selbst; Lesen und Kommentieren über Clerk bleiben.

**Was das löst:** Die zwei Hürden aus UC5 laufen nicht mehr auseinander —
die Ordnerfreigabe ist die maßgebliche, die Instanz prüft sie statt sie zu
duplizieren. Und geschrieben wird mit dem Zugang der Person, nicht mit dem
des Owners; die Urheberschaft im Speicher stimmt.

| Punkt | Bewertung |
|---|---|
| Umfang im Code | mittel: Speicher-Verbindung je Person (gibt es je Library schon), Prüfstelle „erreicht Ordner schreibend“ im Provider-Interface, Rollenprüfung (ADR 0011 sieht eine Prüfstelle ohnehin vor) |
| OneDrive | eigene Microsoft-Anmeldung, Zugriff auf „Mit mir geteilt“ — passt |
| Nextcloud | Co-Creator braucht ein Konto auf diesem Server (oder eine föderierte Freigabe); Verbinden über den Login-Flow v2 statt App-Passwort von Hand |
| Lokaler Ordner (Server-Dateisystem) | keine Freigabe möglich → Co-Creators nur bei OneDrive/Nextcloud, oder weiter nach ADR 0011 mit dem Zugang des Owners |
| Jobs im Hintergrund | laufen mit dem Zugang der Person, die sie auslöst (Refresh-Token nötig) |
| Desktop (Me, We) | unberührt: kein Clerk, lokaler Besitzer (O1); im Raum We ist die Ordnerfreigabe ohnehin die einzige Hürde |
| ADR 0011 | ändert „Co-Creators arbeiten mit dem Speicherzugang des Owners“ zu „mit eigenem Zugang“ (Richtung ADR 0005); Urheberschaft `erstellt_von` bleibt |
| Bestand | bestehende Co-Creators werden aufgefordert, ihr Speicher-Konto zu verbinden; Übergangsfrist |

**Wellen, falls angenommen:** A1 Speicher-Verbindung je Person (OneDrive),
Prüfstelle „Ordner erreichbar“; A2 Rolle „mitgestalten“ daran binden,
Einladung prüft beides, Bestand überführen; A3 Nextcloud-Login-Flow. → E17

## 7. Was gegenüber PR #562 (erste Fassung) entfällt

Datenort je Library, Datenbank-Verbindungen, `datenFuer(libraryId)`,
Library umziehen (Datenbank zu Datenbank), Spiegel S2, Desktop mit Register
vom Server. Das Register (Konten, Mitglieder) ist je Instanz: auf dem Server
wie heute, auf dem Desktop ein lokaler Besitzer (O1), im Raum We gar keins.
Bleibt aus der ersten Fassung: die Repo-Naht schließen (79 Dateien mit
direktem Mongo-Zugriff hinter Repos), nötig vor Stufe 3.

## 8. Offene Entscheide (Owner)

| # | Frage | Empfehlung |
|---|---|---|
| E10 | Embeddings als Datei: Format und Ort? Größe je Abschnitt bei 2048 Dimensionen etwa 4 KB (halfvec), ein Dokument mit 50 Abschnitten rund 200 KB | eine Datei je Dokument neben dem Twin, binär mit kleinem Kopf (Modell, Dimension, Abschnitt-IDs); bei Modellwechsel neu erzeugen |
| E11 | Ort der Library-Datei | `.knowledgescout/library.json` im Wurzelordner der Library, ohne Geheimnisse |
| E12 | Server später auf PostgreSQL (dann eine Familie), oder MongoDB dauerhaft? | nach Stufe 3 entscheiden; Wechsel kostet dann nur Neuaufbau |
| E13 | Sterne und Kommentare im Raum We als Dateien je Person? | ja, `.knowledgescout/personen/<person>/…`; Chats und Fragen nicht |
| E14 | Nachziehen von Hand (Brücke, Knopf) oder selbsttätig? | zuerst von Hand; selbsttätig später über die Fingerabdrücke |
| E15 | Smartphone: über das lokale Netz an die Desktop-Instanz, mit Kopplung | ja, als Ausbaustufe; ab jetzt nicht verbauen (5a); ohne Kopplung kein Zugriff |
| E16 | Wohin geht der Export der Instanzdaten? | in einen Ordner, den der Owner beim Export wählt; Standard **nicht** der geteilte Library-Ordner, weil Chats und Fragen personenbezogen sind; Sterne dürfen in den Library-Ordner (E13) |
| E17 | Co-Creators über das eigene Speicher-Konto ausweisen, Clerk bleibt für alle anderen? Ändert ADR 0011 (eigener statt Owner-Zugang) | dafür, in der Form „Clerk als einziger Login, Speicher als Zugangsnachweis“; eigenes ADR 0016; Co-Creators bei rein lokalem Server-Ordner klären |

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
