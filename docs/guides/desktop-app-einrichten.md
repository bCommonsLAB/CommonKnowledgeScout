# Desktop-App einrichten

## Was ist das?

Die Desktop-App „Knowledge Scout" (Windows-Installer `Knowledge-Scout-Setup-*.exe`
aus den GitHub-Releases) arbeitet seit Welle O3 **lokal**: ohne Anmeldung, ohne
Server, mit einer eigenen Datenbank auf dem Gerät. Sie bringt **keine
Zugangsdaten** mit und fragt beim Start auch keine ab.

## Warum?

Repo und Releases sind öffentlich; jeder kann den Installer herunterladen. Die
Datei im Library-Ordner ist die Wahrheit (ADR 0015); die Datenbank auf dem Gerät
baut sich daraus auf. Dafür braucht die App weder Clerk noch MongoDB.

## Erster Start

1. Installer ausführen, App starten.
2. Die App legt ihren Datenordner an und richtet die Datenbank ein (beim ersten
   Mal einige Sekunden). Es erscheint kein Einrichtungsfenster.
3. Das Hauptfenster öffnet das Archiv. Ohne Library führt es zu **„Erste
   Bibliothek erstellen"**; als Quelle gibt es auf dem Desktop nur **„Ordner auf
   diesem Gerät"** (Speicher `local`, absoluter Pfad).

Kann die Datenbank nicht eingerichtet werden, zeigt die App ein Fenster
**„Knowledge Scout kann nicht starten"** mit dem Grund in Klartext und dem Pfad
des Protokolls, und beendet sich. Sie startet nie mit einer halb eingerichteten
Datenbank.

## Was die App beim Start setzt

An einer Stelle, `electron/start-umgebung.js`:

| Schlüssel | Wert |
|---|---|
| `KS_AUTH_MODE` | `lokal` (eine Person, keine Anmeldung) |
| `KS_DB_MODE` | `postgres` |
| `DATABASE_URL` | `pglite:<Datenordner>/datenbank` |
| `KS_MEDIA_MODE` | `lokal` |
| `KS_MEDIA_DIR` | `<Datenordner>/medien` |
| `JOBS_WORKER_POOL_ID` | `electron-<zufällig>`, einmal erzeugt und in `jobs-worker-pool-id.txt` gemerkt |

Setzt die Systemumgebung einen der ersten fünf Schlüssel anders, startet die App
nicht und sagt, welcher Schlüssel stört — sie überschreibt nichts still.

Die Schema-Migrationen (`drizzle/0000…`) spielt der Hauptprozess vor dem ersten
Fenster ein (`electron/datenbank-start.js`). Was schon eingespielt ist, spielt er
nicht noch einmal ein.

## Wo die Daten liegen

Unter Windows meist:

```
%APPDATA%\@bcommonslab\common-knowledge-scout\daten\datenbank   (PGlite)
%APPDATA%\@bcommonslab\common-knowledge-scout\daten\medien      (Bilder, PDFs)
%APPDATA%\@bcommonslab\common-knowledge-scout\jobs-worker-pool-id.txt
```

Die Dateien der Libraries selbst bleiben in den Ordnern, die man bei der Anlage
gewählt hat. Updates lassen den Datenordner unangetastet.

## Verarbeitung (Secretary)

Transkription und Transformation laufen über den Secretary-Dienst. Adresse und
Schlüssel trägt man unter **Einstellungen → Erweitert → Verarbeitung** ein
(„Eigene Konfiguration"). Fehlt beides, startet ein Auftrag nicht still, sondern
endet als fehlgeschlagen mit dem Hinweis, wo die Angaben einzutragen sind.

## Mit einer Web-Instanz verbinden

Freiwillig und jederzeit wieder lösbar: **Einstellungen → Verbindung →
Web-Instanz**. Man gibt die Adresse der Web-Instanz ein (`https://…`) und
meldet sich in dem Fenster an, das sich öffnet, wie im Browser. Danach holt
sich die App selbst einen eigenen Zugang für dieses Gerät; man sieht ihn nie
und muss nichts abschreiben.

- Der Zugang liegt verschlüsselt im Schlüsselbund des Betriebssystems
  (Datei `verbindung\web-instanz.bin` im Datenordner). Steht kein Schlüsselbund
  zur Verfügung (manche Linux-Systeme), verbindet die App nicht und sagt warum.
- Die Libraries der Web-Instanz erscheinen auf derselben Seite unter
  „Libraries der Web-Instanz“, getrennt von denen auf diesem Gerät. Öffnen
  lassen sie sich noch nicht (kommt mit Welle H2).
- **Trennen** löscht den Zugang auf dem Gerät und meldet ihn an der
  Web-Instanz ab. Ist die Web-Instanz gerade nicht erreichbar, sagt die App
  das; dann unter **Mein Konto → Verbundene Geräte** in der Web-Instanz
  trennen. Dort lässt sich auch ein verlorenes Gerät abmelden.
- Kein Neustart, kein Moduswechsel: die eigenen Libraries bleiben, wie sie
  sind.

## Was es auf dem Desktop nicht gibt

Mitglieder und Einladungen, Mails, öffentliches Publizieren und Website,
MCP-Kontoschlüssel, Zugänge am Konto und der Wartekorb. Die Oberfläche blendet
sie aus (Fähigkeit `multipleUsers` der Anmeldeschicht), und alte Links darauf
antworten mit „Diese Funktion gibt es nur in der Web-Instanz mit Anmeldung".

## Was im Installer steht

`electron/public.env` mit `NEXT_PUBLIC_*`-Werten (öffentlich, wie in jeder
ausgelieferten Webseite), die Migrationen unter `drizzle/` und PGlite mit seinen
Erweiterungen (entpackt neben dem Archiv). Der Workflow `electron-build` prüft
vor dem Paketieren mit `scripts/check-electron-bundle-secrets.js`, dass kein
Clerk-Secret und keine MongoDB-Adresse mit Benutzer und Passwort ins Paket geht.
Der Test `tests/unit/electron/electron-build-ohne-geheimnisse.test.ts` hält fest,
dass Workflow und `electron-builder.yml` keine `.env` hineinreichen.

## Für Entwickler

- `pnpm electron:dev`: liest die `.env` im Projektordner (Systemumgebung hat
  Vorrang) und spielt die Migrationen ein, wenn dort `KS_DB_MODE=postgres` steht.
  Für einen lokalen Lauf wie im Installer genügen die fünf Schlüssel aus der
  Tabelle oben, mit einem leeren Testordner als `DATABASE_URL`.
- Lokal paketieren (`pnpm electron:pack`): vorher `electron/public.env` anlegen,
  nur mit `NEXT_PUBLIC_*`-Zeilen (die Datei ist in `.gitignore`).
- Paketierte App mit eigenem Datenordner starten, ohne eine echte Installation zu
  berühren: `"Knowledge Scout.exe" --user-data-dir=C:\tmp\ks-test`.
- Verbinden mit einer Web-Instanz: Welle O4 (`docs/plans/geplant/offline-desktop.plan.md`).
  Ohne Electron (`pnpm dev`) fehlt die Geräte-Brücke; die Seite sagt dann,
  dass nur die Desktop-App den Zugang sicher ablegt.

Code: `electron/start-umgebung.js` (Umgebung, Pool), `electron/datenbank-start.js`
(Migrationen), `electron/schema-vorab.js` (Protokoll-Registrierung vor dem
Bereitsein), `electron/desktop-config.js` (öffentliche Werte),
`electron/geraete-bruecke.js` (Ablage des Zugangs, Anmelde-Fenster).
