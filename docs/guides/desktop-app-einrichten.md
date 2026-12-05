# Desktop-App einrichten

## Was ist das?

Die Desktop-App „Knowledge Scout" (Windows-Installer `Knowledge-Scout-Setup-*.exe`
aus den GitHub-Releases) bringt **keine Zugangsdaten** mit. Beim ersten Start fragt
sie die Werte ab, die sie für Anmeldung und Datenbank braucht, und legt sie auf dem
eigenen Rechner ab.

## Warum?

Repo und Releases sind öffentlich; jeder kann den Installer herunterladen. Deshalb
gehen nur öffentliche Werte (`NEXT_PUBLIC_*`) in den Installer, und die Einrichtung
geschieht beim ersten Start auf dem Rechner, auf dem die App läuft.

## Was man braucht

Von der Betreuung der Installation, auf sicherem Weg (nicht in öffentliche Kanäle,
nicht ins Repo):

| Feld im Fenster | Schlüssel | Form |
|---|---|---|
| Clerk Secret Key | `CLERK_SECRET_KEY` | beginnt mit `sk_live_` oder `sk_test_` |
| MongoDB-Verbindung | `MONGODB_URI` | beginnt mit `mongodb://` oder `mongodb+srv://` |
| Datenbank | `MONGODB_DATABASE_NAME` | Name der Datenbank |
| Sammlung der Libraries | `MONGODB_COLLECTION_NAME` | Name der Sammlung |

Am einfachsten bekommt man alles als fertige Datei (eine Zeile `NAME=wert` je Wert).

## Erster Start

1. Installer ausführen, App starten.
2. Statt des Hauptfensters erscheint **„Knowledge Scout einrichten"**. Oben steht,
   welche Werte fehlen.
3. Entweder **„Datei laden…"** und die erhaltene Datei wählen, oder die vier Felder
   ausfüllen.
4. **„Speichern und neu starten"**. Die App startet neu und öffnet das Hauptfenster.

Fehlt etwas oder hat ein Wert die falsche Form, speichert das Fenster nichts und
zeigt den Fehler am Feld. **„Beenden"** schließt die App; beim nächsten Start
erscheint das Fenster wieder.

## Wo die Werte liegen

In der Datei `.env` im Datenordner der Installation. Den genauen Pfad zeigt das
Einrichtungsfenster („Gespeichert wird in …") und **Hilfe → Konfiguration…**.
Unter Windows ist es meist:

```
%APPDATA%\@bcommonslab\common-knowledge-scout\.env
```

Updates lassen die Datei unangetastet. **„Ordner öffnen"** im Einrichtungsfenster
öffnet den Ordner im Explorer.

Weitere Einstellungen, etwa `SECRETARY_SERVICE_URL`, `SECRETARY_SERVICE_API_KEY`
oder `JOBS_WORKER_POOL_ID` (siehe [Konfiguration](../operations/configuration.md)),
trägt man mit einem Texteditor in dieselbe Datei ein und startet die App neu. Werte
aus den Umgebungsvariablen des Systems haben Vorrang vor der Datei.

Den Anmelde-Modus `KS_AUTH_MODE` setzt die App selbst auf `clerk`, solange er weder
in der Datei noch in der Systemumgebung steht. Den Modus `lokal` (ohne Anmeldung)
schaltet erst eine spätere Version ein. Ebenso die Medienablage `KS_MEDIA_MODE`: Die
App setzt `azure` (Bilder und PDFs in Azure Blob wie auf dem Server); die Ablage im
Datenordner (`lokal`) kommt mit derselben späteren Version.

## Werte ändern

**Hilfe → Einrichtung ändern…** öffnet dasselbe Fenster. Geheime Felder bleiben
leer und zeigen „gesetzt"; ein leeres Feld behält den bisherigen Wert. Nach dem
Speichern startet die App neu.

## Was im Installer steht

Nur `electron/public.env` mit `NEXT_PUBLIC_*`-Werten (Clerk Publishable Key,
Anmelde-Pfade). Diese stehen ohnehin in jeder ausgelieferten Webseite. Der Workflow
`electron-build` schreibt diese Datei und prüft vor dem Paketieren mit
`scripts/check-electron-bundle-secrets.js`, dass kein Clerk-Secret und keine
MongoDB-Adresse mit Benutzer und Passwort ins Paket geht. Der Test
`tests/unit/electron/electron-build-ohne-geheimnisse.test.ts` hält fest, dass
Workflow und `electron-builder.yml` keine `.env` und keine Server-Geheimnisse
mehr hineinreichen.

## Für Entwickler

- `pnpm electron:dev`: Next.js liest wie bisher die `.env` im Projektordner. Das
  Einrichtungsfenster gibt es nur in der paketierten App.
- Lokal paketieren (`pnpm electron:pack`): vorher `electron/public.env` anlegen,
  nur mit `NEXT_PUBLIC_*`-Zeilen (die Datei ist in `.gitignore`). Ohne sie bricht
  der Wächter ab; die App würde sonst beim Start melden, dass das Paket unvollständig ist.
- Paketierte App mit eigenem Datenordner starten, ohne eine echte Installation zu
  berühren: `"Knowledge Scout.exe" --user-data-dir=C:\tmp\ks-test`.

Code: `electron/desktop-config.js` (Laden, Prüfen, Speichern),
`electron/desktop-startup.js` (Startentscheidung), `electron/setup-*` (Fenster).
