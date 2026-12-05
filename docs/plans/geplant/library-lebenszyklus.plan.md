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
    content: "A1–A3 — Anmeldung über den Speicher statt Clerk (Microsoft, dann Nextcloud-Login-Flow), Library-Liste aus erreichbaren Ordnern; nur nach E17 und eigenem ADR."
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
| UC15 | alle | Anmelden mit dem Speicher-Konto (OneDrive, Nextcloud) statt mit Clerk; danach erscheinen die Libraries, deren Ordner dieses Konto erreicht; mehrere Speicher-Konten gleichzeitig | — | Anmeldung über den Speicher (Abschnitt 6a) | A1–A3 |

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
| **A1–A3** Anmeldung über den Speicher | parallel zu Stufe 1–3 möglich, Abschnitt 6a | UC15, UC5 mit einer Hürde | — |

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

## 6a. Anmeldung über den Speicher statt Clerk (Vorschlag)

**Idee (Owner 05.12.2026):** Jede Library braucht ohnehin einen Speicher.
Also meldet man sich beim Speicher an (Microsoft-Konto für OneDrive,
Nextcloud-Konto), und die Instanz zeigt die Libraries, deren Ordner dieses
Konto erreicht. Mehrere Speicher-Konten gleichzeitig sind möglich. Clerk
entfällt.

**Was das vereinfacht:**

- Ein externer Dienst weniger, keine Clerk-Kosten, kein Clerk-Ausfall.
- Heute zwei Anmeldungen (Clerk, danach OneDrive verbinden), künftig eine:
  Die Anmeldung liefert zugleich den Zugang zum Speicher.
- **UC5 verliert eine Hürde:** Wer den Ordner geteilt bekommt, sieht die
  Library. Die Freigabe im Speicher *ist* die Mitgliedschaft; die Instanz
  ergänzt nur die Rolle (lesen, mitgestalten).
- Das passt zum Leitsatz: Auch der Zugang kommt vom Dateisystem.

**Was es kostet und wo es hakt:**

| Punkt | Bewertung |
|---|---|
| Umfang im Code | klein: Clerk steckt seit O1 hinter `src/lib/auth` (5 Dateien) plus eine Route; ein dritter Modus neben `clerk` und `lokal` |
| Sitzungen | die Instanz führt sie selbst (signiertes Cookie); Sicherheit (CSRF, Ablauf, Abmelden) wird eigene Verantwortung |
| OneDrive | Microsoft-Anmeldung liefert Identität (OpenID Connect) und Zugang — passt |
| Nextcloud | heute App-Passwort; nötig wird der Nextcloud-Login-Flow (v2), der App-Passwort und Kontonamen liefert. Identität ist dann „Konto auf Server“, nicht unbedingt eine E-Mail |
| Eine Person, zwei Speicher | zwei Identitäten; die Instanz muss sie zu einem Konto verknüpfen (kleines eigenes Konten-Register) |
| Nur-Lesende ohne Speicher-Konto | wer nur in einer nicht-öffentlichen Library lesen soll, braucht künftig ein Speicher-Konto; bei Nextcloud ein Konto auf diesem Server oder eine föderierte Freigabe |
| Öffentliche Besucher | unverändert anonym (ADR 0008 Nachtrag a) |
| Desktop (Me, We) | braucht keine Anmeldung: lokaler Besitzer (O1); Speicher-Anmeldung nur, um den Ordner zu erreichen |
| ADR 0011 | ADR 0011 sagt: Co-Creators arbeiten mit dem Speicherzugang des Owners. Mit Speicher-Anmeldung arbeitet jede Person mit ihrem eigenen Zugang zum geteilten Ordner (Richtung von ADR 0005). Das ist eine Änderung an einer akzeptierten Entscheidung |
| Bestand | bestehende Clerk-Konten über die E-Mail zuordnen; MCP-Schlüssel bleiben am Konto |

**Wellen, falls angenommen:** A1 Anmeldung über Microsoft (Modus `speicher`,
Sitzung, Konten-Register), A2 Nextcloud-Login-Flow und Verknüpfen mehrerer
Speicher, A3 Library-Liste aus den erreichbaren Ordnern, Rollen je Library,
Übernahme der Clerk-Konten, Clerk entfernen. → E17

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
| E17 | Clerk ersetzen durch Anmeldung über den Speicher? Damit Änderung an ADR 0011 (eigener Speicherzugang je Person) | dafür; eigenes ADR 0016; Reihenfolge A1 (Microsoft) vor A2 (Nextcloud); Nur-Lesende ohne Speicher-Konto klären |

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
