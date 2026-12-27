> Harte technische Invarianten fuer das Modul `storage` (Provider, Factory, Helper)
>
> **Gilt für:** `src/lib/storage/**/*.ts`, `src/app/api/storage/**/*.ts`, `tests/unit/storage/**/*.ts`

# Contracts: `storage`

Diese Regel ergaenzt die Architektur-Rule
[`storage-abstraction.mdc`](storage-abstraction.md)
um **harte technische Invarianten** auf Code-Ebene. Sie ist der Vertrag,
gegen den `tests/unit/storage/**` und kuenftige Provider implementiert werden.

Die Architektur-Rule erklaert das **Warum** (UI muss storage-agnostisch sein,
Factory ist einziger Einstiegspunkt). Diese Rule erklaert das **Wie genau**
auf Funktions- und Fehler-Ebene.

## Quellen der Wahrheit (zuerst lesen)

- Interface: `src/lib/storage/types.ts` (`StorageProvider`, `StorageItem`,
  `StorageError`, `StorageValidationResult`)
- Factory: `src/lib/storage/storage-factory.ts` (`StorageFactory`,
  Singleton, Provider-Auswahl, Server-Kontext)
- Server-Provider: `src/lib/storage/server-provider.ts`
  (`getServerProvider`); Server-Teil der Factory mit den Treibern:
  `src/lib/storage/storage-factory-server.ts` (`getServerStorageFactory`,
  `server-only`, Welle L6)
- Provider-Implementierungen: `filesystem-provider.ts`, `nextcloud-provider.ts`,
  `onedrive-provider.ts` (Server-direkt) und die Client-Proxies in
  `storage-factory.ts` (`LocalStorageProvider`, `NextcloudClientProvider`)
- Helper: `provider-request-cache.ts`, `request-deduplicator.ts`,
  `non-portable-media-url.ts`, `shadow-twin-folder-name.ts`,
  `supported-types.ts`

## §1 Determinismus & Vertrag des `StorageProvider`-Interface

- Jede neue Provider-Klasse implementiert das **vollstaendige**
  `StorageProvider`-Interface aus `types.ts`. Optionale Zusatzmethoden wie
  `saveAndExtractZipInFolder` (Filesystem-spezifisch) sind via
  Feature-Detection erlaubt, gehoeren aber **nicht** ins Interface.
- Methoden sind **idempotent fuer Lese-Operationen** (`listItemsById`,
  `getItemById`, `getBinary`, `getPathById`, `getStreamingUrl`,
  `getDownloadUrl`, `getPathItemsById`, `validateConfiguration`,
  `isAuthenticated`).
- `id` ist die `library.id`. `name` ist ein Display-String fuer Debug/UI
  (kein Vertrags-Identifier).
- Reihenfolge der Argumente ist Teil des Vertrags, insbesondere
  `(parentId, name)` bei `createFolder` und `(parentId, file)` bei
  `uploadFile`.
- `listItemsById('root')` ist der **einzig** zulaessige Einstiegspunkt fuer
  die Root-Auflistung; jeder Provider erkennt `'root'` als Sonderwert.

## §2 Fehler-Semantik

- Jeder ungueltige oder unbekannte Eingabewert **wirft**, statt `undefined`
  oder leere Listen zu returnieren. Insbesondere:
  - Unbekannte `libraryId` in `StorageFactory.getProvider` → wirft
    `LibraryNotFoundError` (Name + `errorCode='LIBRARY_NOT_FOUND'` +
    `libraryId`-Feld). **Kein** Fallback auf "default-Library".
  - Unbekannter `library.type` in `StorageFactory.getProvider` → wirft
    `UnsupportedLibraryTypeError` (Name + `errorCode='UNSUPPORTED_LIBRARY_TYPE'`
    + `libraryType` + `libraryId`). **Kein** stiller Default auf `'local'`.
  - `Mongo-Shadow-Twin-IDs` (`mongo-shadow-twin:*`) duerfen nicht an die
    Filesystem-API geleitet werden → `LocalStorageProvider.deleteItem`
    wirft, statt zu schweigen.
- Provider werfen typisierte Fehler. Bevorzugt:
  - `StorageError` (aus `types.ts`) mit `code` und `provider`-Feld fuer
    semantische Provider-Fehler (Auth, Rate-Limit, Config).
  - Native `Error` mit aussagekraeftigem Text fuer triviale Faelle (z.B.
    HTTP-Status nicht ok).
- **Verbotene Anti-Pattern** (genuegen `no-silent-fallbacks.mdc`):
  - `} catch {}` ohne Kommentar, der den bewussten Schluck dokumentiert.
  - `?? defaultValue` als Ersatz fuer eine Validierung.
  - `return undefined` statt `throw`, wenn der Aufrufer keinen sinnvollen
    Fallback hat.
- **Erlaubte gefangene Fehler** (mit Kommentar, optional Logging):
  - JSON-Parsing eines Error-Bodies (`response.json().catch(...)` zur
    Extraktion einer optionalen Detail-Message).
  - Optionale Pfad-Aufloesungen, deren Fehlen den Hauptpfad nicht bricht
    (z.B. zusaetzlicher Item-Lookup beim Pfad-Aufbau).

## §3 Erlaubte / verbotene Abhaengigkeiten

`src/lib/storage/**`:

- **DARF abhaengen von**:
  - `@/types/library`, `@/lib/services/library-service`
  - `@/lib/debug/logger` (`AuthLogger`, `FileLogger`)
  - `@/lib/auth` (nur in `server-provider.ts`)
  - Externe Pakete fuer Backend-Anbindung (`webdav`, Microsoft Graph via
    `fetch`, `node:fs`/`node:path` ausschliesslich in API-Routes oder im
    `filesystem-provider.ts`).
- **DARF NICHT abhaengen von**:
  - `src/components/**` (UI-Code)
  - `src/contexts/**` (React-Context)
  - `src/hooks/**` (React-Hooks)
  - `src/app/**`, **ausser** API-Route-Implementierungen unter
    `src/app/api/storage/**` und `src/app/api/auth/onedrive/**` (Aufrufer-Richtung
    UI/Route → Storage, niemals umgekehrt).

## §4 Skip- / Default-Semantik (gegen stille Fallbacks)

- `getProvider()` hat **keinen Default-Provider**. Unbekannter Typ wirft
  (siehe §2). Der Aufrufer-Layer (Context oder Service) entscheidet, wie
  er den Fehler darstellt; Storage selbst rateft nicht.
- `setLibraries([])` ist Sonderfall fuer Initialisierung: behaelt die
  bestehende Liste, statt sie zu loeschen. Dieser Sonderfall ist
  **dokumentiert** in `storage-factory.ts:644-664` und absichtlich (sonst
  haetten leere Initial-Renderings existierende Provider invalidiert).
  Neue Sonderfaelle bitte mit Begruendung im Code-Kommentar versehen.
- Ohne Server-Treiber arbeitet die Factory im Client-Kontext (mit
  HTTP-Proxy-Providern). Server-seitige Aufrufer **muessen** sie ueber
  `getServerStorageFactory()` holen, sonst landen Calls im falschen
  HTTP-Pfad. `getServerProvider` macht das automatisch. Die Factory
  selbst importiert keinen Treiber, auch nicht per `import()`: Sie liegt
  im Browser-Code (Welle L6).
- Mongo-Shadow-Twin-IDs sind virtuelle IDs (siehe
  `shadow-twin-architecture.mdc`). Storage-Provider, die diese IDs sehen,
  werfen statt sie zu interpretieren. Aufloesung passiert ausschliesslich
  im Service-Layer.

## §5 Helper-Funktionen statt direkter `library.type`-Checks

Code, der wissen muss, ob eine Library auf einem bestimmten Backend liegt,
nutzt zentrale Helper aus `src/lib/storage/`. **Keine** direkten
`library.type === '...'`-Vergleiche in UI/Hooks.

- **Bevorzugt** (Schritt 4 dieser Welle fuehrt sie ein):
  - `isFilesystemBacked(library)` aus `storage/library-capability.ts` —
    `true` fuer `library.type === 'local'` oder fuer den Mongo-Shadow-Twin-
    `persistToFilesystem`-Modus.
- Storage-spezifische Eingabefelder in Settings-Formularen sind die
  **einzige** dokumentierte Ausnahme (siehe `storage-abstraction.mdc` §3).

## §6 OneDrive-Sub-Module (Welle 1, Schritt 4)

Mit dem Split von `onedrive-provider.ts` (2.108 Zeilen) gilt fuer das
OneDrive-Backend:

- Verzeichnis: `src/lib/storage/onedrive/`
- Sub-Module:
  - `auth.ts` — OAuth-Flow, Token-Refresh, Token-Persistierung
  - `items.ts` — `listItemsById`, `getItemById`, `createFolder`,
    `deleteItem`, `moveItem`, `renameItem`, `uploadFile`
  - `binary.ts` — `getBinary`, `getStreamingUrl`, `getDownloadUrl`
  - `cache.ts` — Request-Queue, Rate-Limit-Handling, Pending-Request-Map
  - `errors.ts` — gemeinsame Error-Helper (z.B. URL-Sanitizer fuer Logs,
    Retry-After-Parser)
  - `oauth-server.ts` — eingegrenzter OAuth-Server-Helper (vorher
    `onedrive-provider-server.ts`), implementiert `StorageProvider`
    **NICHT**.
- `onedrive-provider.ts` bleibt als duenne Fassade (~200 Zeilen), die das
  `StorageProvider`-Interface implementiert und die Sub-Module komponiert.
- Aufrufer von `onedrive-provider-server.ts` (genau eine API-Route) wird
  auf den neuen Pfad migriert.

## §7 Code-Review-Checkliste

Wenn du im Modul `storage` Code anfasst:

- [ ] Implementiert ein neuer Provider das **komplette** `StorageProvider`-
      Interface aus `types.ts`?
- [ ] Wirft jede unbekannte/ungueltige Eingabe (libraryId, library.type,
      virtuelle Mongo-ID) statt still zu defaulten?
- [ ] Faengt jeder `try/catch` einen **konkreten** Fehler ab oder enthaelt
      einen Kommentar, warum der Schluck bewusst ist?
- [ ] Importiert die Datei nichts aus `src/components/**`, `src/contexts/**`
      oder `src/hooks/**`?
- [ ] Pruefst du Library-Faehigkeiten via Helper (`isFilesystemBacked`)
      statt via `library.type === '...'`?
- [ ] Liegen OneDrive-spezifische Erweiterungen unter
      `src/lib/storage/onedrive/`, nicht in einer Mega-Datei?

## §9 Versionierung, Selbstauskunft, generischer Schreibweg (ab Welle ST1/ST4)

Zwei **optionale** Faehigkeiten ergaenzen das Pflicht-Interface. Beide liegen
in eigenen Dateien unter `packages/contracts/src/` und werden per
Feature-Detection abgefragt — nach §1 gehoeren optionale Zusatzmethoden nicht
ins Pflicht-Interface.

### `StorageVersioning` (`storage-versioning.ts`)

- `StorageItemMetadata.version` ist ein **undurchsichtiger** Wert (OneDrive/
  Nextcloud: eTag, Filesystem: mtime+size). Nur auf Gleichheit pruefen —
  keine Ordnung, kein Zaehler, kein Parsen.
- `updateFile(itemId, content, { ifVersion })` ersetzt eine BESTEHENDE Datei
  an Ort und Stelle. `ifVersion` ist Pflicht, nicht optional.
- Bei Nichtuebereinstimmung wirft der Provider `StorageVersionConflictError`
  mit der aktuellen Version. Den aktuellen INHALT haengt die aufrufende
  Schicht an (MCP: `konflikt.ts`) — er gehoert nicht in den Provider-Fehler.
- **Kein Rueckfall auf `deleteItem` + `uploadFile`.** Das ist die stille
  Ueberschreibung, gegen die die Faehigkeit gebaut ist; ausserdem wechselt die
  itemId dabei (Befund: gespeicherte fileIds liefen danach in `NOT_FOUND`).
- Wer `updateFile` ergaenzt, traegt es in die Mutations-Positivliste in
  `provider-request-cache.ts` ein — sonst liefern Reads im selben Request den
  Stand von VOR dem Schreiben.

### `StorageCapabilities` (`storage-capabilities.ts`)

- Jeder Provider beschreibt sich selbst. Aufrufer verzweigen ueber diese
  Auskunft, **nicht** ueber `library.type` (§5, `storage-abstraction.md` §3).
- **`null` heisst „weiss ich nicht" und ist eine erlaubte Antwort.** Eine
  geratene Unicode-Normalform oder ein geratenes Pfadlimit ist schlimmer als
  keines: der Agent baut darauf. Was unsicher ist, gehoert nach `hinweise`.
- `papierkorbVorhanden` traegt die Archiv-Grundregel „Geloescht wird nie" und
  darf nie wohlwollend gerundet werden. Der Filesystem-Provider hat KEINEN
  Papierkorb; `loeschen` verweigert dort den Papierkorb-Modus.
- Was der Provider kann, sagt der Provider; was die aufrufende SCHICHT daraus
  macht (`unterstuetzt.patch/delta/binaer`), sagt die Schicht.

### `StorageZugriffe` (`packages/contracts/src/storage-zugriffe.ts`)

- Optional: `liesZugriffe()` nennt, fuer wen der Library-Ordner im Speicher
  freigegeben ist. Aufrufer pruefen `supportsZugriffe`. Liest nur Freigaben,
  auch die der Elternordner, nie deren Inhalte. Regeln:
  [`zugriffe-anzeigen.md`](zugriffe-anzeigen.md).

### Schreibschutz auf Pfadmustern

Der generische Schreibweg darf die Fachwerkzeuge nicht umgehen. `_INDEX.md`
gehoert `stand_setzen`/`themen_setzen`, Artefakte unter `_`-Ordnern gehoeren
`twins_synchronisieren`. Der Fehler NENNT das zustaendige Werkzeug und wirft,
statt still zu ueberspringen (ein uebergangener Schreibvorgang saehe fuer den
Aufrufer aus wie ein erfolgter).

## §8 Checkliste: Neues Storage-Backend hinzufuegen

(verschoben aus `storage-abstraction.mdc`)

1. `StorageProvider`-Interface implementieren (Server-seitiger Provider)
2. Client-Proxy-Provider implementieren (HTTP-Proxy über API-Route)
3. API-Route erstellen (`/api/storage/[typ]`)
4. `StorageFactory.getProvider()` erweitern (Client + Server-Kontext)
5. `StorageProviderType` in `src/types/library.ts` erweitern
6. `SUPPORTED_LIBRARY_TYPES` in `src/lib/storage/supported-types.ts` erweitern
7. Settings-Formulare anpassen (`storage-form.tsx`, `library-form.tsx`)
8. `StorageContext` anpassen (Status-Handling)
9. `getServerProvider` / `server-provider.ts` prüfen
10. Filesystem-API-Route aktualisieren (Typ-Weiche)
11. `library-service.ts` → `toClientLibraries` für neue Config-Felder erweitern

## §10 Speichertyp `helfer` — „Dateien bei den Helfern“ (Welle H3b)

Eine Library an der Web-Instanz ohne eigenen Speicherzugang; jede
Desktop-App liest die Dateien in einem eigenen Ordner (z. B. dasselbe NAS,
je Rechner anders eingebunden).

- **Kein eigener Provider:** Server `FileSystemProvider` auf dem Ordner
  dieses Rechners (Treiber `helfer` in `storage-factory-server.ts`),
  Browser `LocalStorageProvider` auf `/api/storage/filesystem`, die den
  Ordner ebenso aufloest. `library.path` der Web-Instanz bleibt leer und
  gilt auf dem Geraet nicht.
- **Pfad je Rechner** nur in der verschluesselten Verbindungsdatei
  (`verbindung-ablage.ts`, Feld `dateien`), nie an der Web-Instanz.
- **Kennungspruefung** (`kennungs-stichprobe.ts`) bei jedem Oeffnen: eine
  Stichprobe aus dem Index der Web-Instanz gegen die Pfad-Kennung, die
  dieser Rechner bildet (`pfad-kennung.ts`, dieselbe Funktion wie die
  Datei-Route). Nur `gleich` und `leer` fuer genau diesen Ordner geben die
  Dateien frei; sonst wirft jeder Zugriff mit Klartext, es wird nichts
  geschrieben.
- **Laut statt still:** An der Web-Instanz (ohne Geraete-Bruecke), ohne
  gewaehlten Ordner oder nach nicht bestandener Pruefung wirft der Treiber;
  die Datei-Route antwortet 423 (`HELFER_ORDNER_GESPERRT`). Einstellungen
  bieten den Typ nur mit der Faehigkeit `multipleUsers`; `PATCH
  /api/libraries/[id]` lehnt unbekannte Typen, `inbox` und `helfer` ohne
  mehrere Nutzer ab (`grundGegenSpeichertyp`).

## §11 Der Zugang endet am Library-Ordner

Kein Zugriff ueber eine Library verlaesst ihren Ordner — fuer keine Rolle, auch nicht fuer
Owner. Die Sperre sitzt im Provider, nicht in einzelnen Routen, und gilt fuer JEDE Methode:
auflisten, lesen, binaer, Pfad, Download- und Streaming-Adresse, anlegen, hochladen,
schreiben, verschieben (Quelle UND Ziel), umbenennen, loeschen.

**Gemeinsame Helfer** (`src/lib/storage/library-grenze.ts`; keine eigene Fassung schreiben):

| Helfer | Zweck |
|---|---|
| `pfadAusKennung`, `pruefeRelativenPfad` | Pfad-Kennung bzw. Pfad aufloesen, nach oben fuehrende Teile in jeder Schreibweise abweisen |
| `pruefeEintragsname` | Datei- und Ordnernamen als Eingabe |
| `pruefeNichtWurzel` | der Library-Ordner selbst wird nie geloescht, verschoben, umbenannt |
| `grenzStatus` | HTTP-Status in Routen (400/403) |
| `lokale-grenze.ts` | lokaler Ordner: zusaetzlich symbolische Verknuepfungen |
| `onedrive/grenze.ts` | OneDrive: Zugehoerigkeit ueber die Kennungen der Elternordner |

Regeln:

- Laut abweisen (`LibraryGrenzeFehler`), nie umdeuten oder auf die Wurzel ausweichen. Laesst
  sich die Zugehoerigkeit nicht klaeren: ablehnen.
- Meldungen nennen keine Pfade ausserhalb der Library und keine absoluten Pfade.
- `'root'` ist in jeder Methode der Library-Ordner, nie die Wurzel des Kontos oder Laufwerks.
- Bestaetigungen duerfen kurz und begrenzt gemerkt werden. Loeschen, Verschieben und
  Umbenennen pruefen immer frisch.
- Listen lassen Eintraege aus, die aus dem Ordner hinausfuehren, und vermerken das im Protokoll.
- Umlaute, Prozentzeichen, mehrere Punkte („Teil..2.pdf“) und tiefe Pfade bleiben erlaubt.

**Speicherort setzen** (`src/lib/library/speicherort-pruefen.ts`, aufgerufen in
`LibraryService.updateLibrary`): Auf einer Web-Instanz traegt nur der Betreiber
(`KS_ADMIN_EMAIL`) einen lokalen Ordner ein oder aendert ihn; das Geraet bleibt frei. Eine
Speicher-Verbindung muss dem Konto der Library gehoeren. Neue Wege, die Typ, Pfad oder
Verbindung setzen, speichern ueber `updateLibrary`.

**Einzige Ausnahme: Gast-Library** (ADR 0017). Mit einem Vermerk in `gast_vermerke` nutzt
eine Library die Verbindung des Gastgebers, aber nur fuer genau ihren Ordner. Entschieden
wird allein in `gastZugang` (`src/lib/gast-library/zugang.ts`): beim Speichern und bei jedem
Laden der Verbindung (`loadLibraryConnection`, `toFactoryLibrary`). Den Vermerk legt nur
`legeGastLibraryAn` an. Der Gast erfaehrt nie Konto, Adresse oder Bezeichnung der Verbindung.

**Checkliste fuer neue Provider und Lesewege:**

- [ ] Jede Methode prueft Kennung bzw. Ziel, bevor sie den Speicher anspricht
- [ ] Namen laufen durch `pruefeEintragsname`; Kennungen und Namen sind in Adressen kodiert
- [ ] Verschieben prueft Quelle und Ziel; der Library-Ordner ist geschuetzt
- [ ] Verknuepfungen, geteilte Ordner und umbenannte Ordner bedacht
- [ ] Fehler der Grenze werden nicht in allgemeine Fehler umgewandelt
- [ ] Test je Methode: Zugriff nach aussen abgewiesen, nichts veraendert, normale Faelle gehen
      (Vorbild `tests/unit/storage/*-provider-grenze.test.ts`)
