# ADR 0008 — Deployment-Ziele: Eine Instanz, viele Sites; Compilate nur bei anderer Laufzeit

- **Status**: Akzeptiert (2026-09-09; inkl. der beiden Owner-Nachträge vom
  2026-08-29: Embed nur öffentlich, Headless-API mit MCP-Konto-Schlüssel;
  Status nachgezogen, siehe `docs/STAND.md`)
- **Datum**: 2026-08-25
- **Kontext**: Erweitert [ADR 0007](0007-modularisierung-monorepo-schale-module.md).
  Grundlage: [`library-steckbriefe.md`](../architecture/library-steckbriefe.md)
  (Deployment-Anforderungen der realen Libraries) und die ausdrückliche
  Owner-Anforderung, die Deployment-Infrastruktur NICHT zu verkomplizieren
  (heute: eine GitHub Action + eine Instanz bedient alle Libraries und Use Cases).
- **Entscheider**: Repo-Owner

## Kontext

Die Steckbriefe verlangen sehr unterschiedliche Auslieferungsformen: Einbettung
in fremde Webseiten (SFSCON, CAST, Naturmuseum, Tamera, AECED), eine
React-Komponente + externe API für eine Fremdanwendung (AECED), PWA fürs Handy
(Naturmuseum), Electron/local-first für private bzw. Massen-Daten (Peters
Archiv, Diva-Texturen), MCP für Agenten (Peters Archiv) — und weiterhin die
öffentliche Multi-Library-Plattform. Die naive Deutung „pro Site ein eigenes
Deployment" würde die heutige Ein-Instanz-Infrastruktur zerstören.

## Entscheidung

### 1. „Ein Deployment, viele Sites" ist der Default

Die Deployment-Infrastruktur bleibt wie heute: EINE Pipeline, EINE Instanz,
alle Libraries und Sites. Es gibt KEIN Deployment pro Site.

- **Multi-Site-Runtime statt Multi-Build**: Die Instanz löst die SiteConfig
  ZUR LAUFZEIT pro Host auf — Verallgemeinerung des existierenden Musters
  `PUBLIC_DOMAIN_LIBRARY_MAP` + `getRootLandingTargetForHost()`
  (`src/lib/root-landing.ts`, `src/lib/domain-library-map.ts`). SiteConfigs
  sind DATEN (Host→Config-Registry), keine Build-Artefakte.
- **Der „schlanke Loader" ist Next.js-Code-Splitting entlang der
  Modulgrenzen**: Route-basiertes Splitting existiert bereits; die Schale lädt
  Module zusätzlich über `next/dynamic` NUR, wenn die SiteConfig sie aktiviert.
  Der Browser eines Site-Besuchers lädt so nur die Chunks der aktiven Module —
  das ist das eigentliche „kein unnötiger Code"-Ziel.
- **Ehrliche Einschränkung**: Das SERVER-Bundle der einen Instanz enthält alle
  Module und alle (per SiteConfig gegateten) API-Routen. Das kostet Disk/RAM
  auf dem Server, nicht Bandbreite beim Besucher — für das heutige Setup
  unerheblich. „Wirklich nicht ausgeliefert" gäbe es nur per separatem Build;
  kein Steckbrief braucht das.

### 2. Eigene Compilate NUR, wo die Laufzeit es erzwingt

Nie zur Bundle-Optimierung, sondern nur bei anderer Laufzeit-Hülle:

- **`electron`** — Peters Archiv (privat, local-first), Diva-Werkbank
  (Massenverarbeitung), Naturmuseum-Experten. Existiert heute schon als
  eigener Build (`electron/`, `electron-builder.yml`).
- **`embed` als npm-React-Komponente** — AECED: Paket-Publish (Registry
  existiert), KEIN Server-Deployment; die Fremdanwendung baut die Komponente
  in IHRE Pipeline ein und spricht per `@ks/api-client` remote gegen die
  Zentral-Instanz. iframe-Embed als leichtgewichtige Alternative auf derselben
  Grundlage.
- **Self-Hosting einzelner Sites durch Dritte** — bleibt als MÖGLICHKEIT der
  Paketstruktur erhalten, ist aber keine Pflicht und kein Planungsziel.

### 3. Achsenmodell zur Beschreibung eines Ziels

Jedes Auslieferungsziel wird beschrieben als `Modul-Set × Hülle × Datenzugang`:

- **Hüllen**: `next-app` (die EINE Multi-Site-Instanz), `embed` (npm/iframe),
  `electron`, `headless` (nur API/MCP, keine UI); `pwa` ist ein Flag auf
  `next-app` (Manifest + Service Worker pro Site).
- **Datenzugang**: `local` (eigene API + DB in derselben Instanz), `remote`
  (`@ks/api-client` gegen die Zentral-Instanz — Normalfall für `embed`),
  `local-first` (Electron: Daten bleiben auf dem Gerät).

### 4. Folge-Invarianten für die Pakete

- Jedes `@ks/module-*` exportiert eine **montierbare React-Wurzelkomponente
  mit Props** und verlässt sich NICHT auf Next.js-Datei-Routing. Das ist die
  Voraussetzung für `next/dynamic`-Loading in der Multi-Site-Runtime, für den
  AECED-Embed UND für Electron. Gilt ab Welle M4.
- **MCP ist eine Modul-Oberfläche** wie die HTTP-API: `@ks/module-agent-view`
  exportiert seine MCP-Tools (heute `src/lib/mcp/tools-*.ts` +
  `src/app/api/mcp/[transport]/`); Sites aktivieren sie per SiteConfig.

## Konsequenzen

- Positiv: Deployment bleibt so einfach wie heute; neue Sites sind
  Konfigurations-Einträge; Embed/Electron nutzen dieselben Pakete ohne Fork.
- Negativ/Aufwand: Die Schale braucht einen Host→SiteConfig-Resolver und
  `next/dynamic`-Ladepunkte pro Modul; API-Routen brauchen ein SiteConfig-Gate
  (Modul inaktiv ⇒ 404); PWA-Manifest muss pro Site generiert werden.
- Belegt durch die Steckbriefe: AECED (embed + headless), Peters Archiv
  (electron + mcp + local-first), Naturmuseum (pwa auf der Instanz + electron
  + embed), Diva (electron), Oldies for Future / SwapToLearn / Tamera (Sites
  auf der einen Instanz).

## Nachtrag (2026-08-29): Die Hülle `embed` liefert ausschließlich öffentliche Inhalte

**Entschieden vom Owner.** Die offene Frage „Auth im Remote-Modus" (P2 in
[`einsatz-szenarien.md`](../architecture/einsatz-szenarien.md), Konzept-Lücke 1)
ist damit für die Einbettung geschlossen — und zwar nicht vertagt, sondern
verneint.

### Die Regel

Eine eingebettete Galerie oder Story zeigt **nur, was auch ohne Anmeldung
sichtbar ist**. Es gibt im Embed keine geschützten Inhalte, keine
Besucher-Anmeldung und keinen Site-Token.

Wer geschützte Inhalte braucht, nutzt KnowledgeScout **als eigenständige
Anwendung** und meldet sich dort an. Das ist kein Notbehelf, sondern die
vorgesehene Antwort: Die Voll-App hat bereits alles dafür.

### Was das ausschließt

Zwei Ausbaustufen, die vorher als „später" galten, sind hiermit **kein
Planungsziel mehr**:

- Ein Schlüssel pro Partner-Seite, damit deren Besucher eine geschützte
  Bibliothek sehen.
- Übertragung fremder Besucher-Identitäten in die Rechteprüfung von
  KnowledgeScout (Vertrauensbeziehung zwischen zwei Anmeldesystemen).

Beide würden `@ks/embed` an fremde Anmeldesysteme binden. Genau das entfällt.

### Was daraus folgt

- **`@ks/embed` braucht keine Anmelde-Mechanik.** Kein Token-Handling, kein
  Clerk, keine Sitzungsweitergabe. Die Wurzelkomponente bekommt eine Basis-URL
  und eine Library — mehr nicht.
- **Die Lese-API für den Remote-Modus ist anonym.** Für sie gilt CORS und
  öffentlicher Lese-Zugriff; sie darf per Definition nichts liefern, was eine
  Rechteprüfung bräuchte.
- **Die offene TopNav-Frage wird kleiner.** Die Schale muss Auth nicht
  „abschaltbar" tragen — im Embed ist sie schlicht nicht vorhanden.
- **P8 bleibt unberührt.** Die Headless-API für Fremdanwendungen ist etwas
  anderes als eine eingebettete Oberfläche; sie behält ihre API-Token pro
  Konsument (`api/libraries/[id]/tokens`).

### Warum das trägt

Die Grenze verläuft dort, wo sie ohnehin verläuft: Eine fremde Seite kann
nicht wissen, wer bei uns angemeldet ist, und wir wollen ihr das auch nicht
beibringen müssen. Öffentlich bleibt öffentlich, geschützt bleibt in der
eigenen Anwendung. Das hält `@ks/embed` klein genug, um es überhaupt
auszuliefern.

## Nachtrag (2026-08-29): Die Headless-API (P8) nutzt den MCP-Konto-Schlüssel

**Entschieden vom Owner.** Für Fremdanwendungen, die Inhalte abfragen, wird
**kein zweiter Schlüssel-Mechanismus** gebaut. Es gilt derselbe API-Key wie für
die MCP-Brücke: ein Schlüssel, eine Verwaltung, eine Rotation.

### Korrektur am Konzeptpapier

[`einsatz-szenarien.md`](../architecture/einsatz-szenarien.md) nannte bei P8
`api/libraries/[id]/tokens` als „vorhandenen Baustein". **Das ist falsch.**
Diese Route liefert die OAuth-Zugangsdaten des Speicher-Anbieters
(`accessToken`, `refreshToken`, `tokenExpiry` aus der Library-Konfiguration) —
also OneDrive-Credentials, keine Konsumenten-Schlüssel. Sie hat mit P8 nichts
zu tun.

Der tatsächlich vorhandene Baustein ist der **MCP-Konto-Schlüssel**:

- `src/lib/mcp/account-key.ts` — Format und Signatur (edge-tauglich)
- `src/lib/mcp/account-key-service.ts` — Erzeugen, Rotieren, Auflösen
- `src/app/api/account/mcp-key/route.ts` — Ausgabe an den Besitzer

### Wie der Schlüssel gebaut ist

```
ksm_<b64url(email)>~<nonceHex>~<hmacHex>
```

HMAC-SHA256 über `email.nonce`, Secret ist `MCP_API_KEY`. Zwei Prüfungen
hintereinander:

1. **Middleware** (Edge, ohne Datenbank) prüft nur die Signatur — sie muss
   valide Schlüssel erkennen, ohne Mongo erreichen zu können.
2. **Route** prüft zusätzlich den Hash gegen die Datenbank. Deshalb entwertet
   eine Rotation alte Schlüssel trotz gültiger Signatur.

Der Klartext existiert genau einmal: als Rückgabe beim Rotieren.

Das Trennzeichen ist `~` und nicht `.` — drei punktgetrennte Segmente sehen für
Clerk wie ein Session-JWT aus, und die Clerk-Middleware wirft dann einen 500
(Live-Befund aus dem Pilot-Smoke-Test).

### Die Folge, die dabei mitgekauft wird

Der Schlüssel löst zu **einer Person** auf und gilt anschließend mit **deren
vollen Rechten**. Er kennt heute **keine Bereiche (Scopes)** und keine
Beschränkung auf eine Bibliothek.

Praktisch heißt das: Wer einen Schlüssel bekommt, kann damit nicht nur die
Lese-API benutzen, sondern auch die MCP-Werkzeuge — darunter schreibende wie
`datei_schreiben`, `verschieben`, `loeschen`. P8 fordert im Konzeptpapier
„Token-Scopes read-only"; die gibt es noch nicht.

**Das ist kein Widerspruch zur Entscheidung, sondern ihre offene Kante.** Zwei
Wege stehen offen, wenn ein Konsument dazukommt, dem man nicht schreiben
anvertrauen will:

- Ein Nur-Lese-Kennzeichen am Schlüssel, das die schreibenden MCP-Werkzeuge
  und die schreibenden Routen ablehnen.
- Ein technisches Konto pro Konsument, das nur Leserechte auf die freigegebene
  Bibliothek hat — ohne Änderung am Schlüssel-Mechanismus.

Der zweite Weg kommt ohne neuen Code aus und ist deshalb der Vorschlag, bis
ein Fall den ersten erzwingt. **Bis dahin gilt: Einen Schlüssel bekommt nur,
wem man auch Schreibzugriff anvertraut.**

### Abgrenzung zum Embed

Das Embed (P2) ist davon unberührt: Es liefert nur öffentliche Inhalte und
braucht überhaupt keinen Schlüssel (siehe vorheriger Nachtrag). Schlüssel
gibt es ausschließlich für Fremdanwendungen ohne KnowledgeScout-Oberfläche.

## Nachtrag 2026-10-04 (Owner-Entscheidung, bindend): Story-Modus im Embed darf fragen

Seit D6b steht der Story-Modus im Embed (`@ks/embed`, `view="story"`). Die
CORS-Liste (`src/lib/embed/embed-cors.ts`) kannte bis D12x nur die
Lese-Routen der Galerie — Sprachmodelle, Sitzungen, Fragen und der
Antwort-Stream fehlten, auf einer fremden Seite blieb der Story-Modus ein
leeres Geruest (Nachweis 04.10. in `commoning-methods`). Entscheidung: Das
Embed darf von jeder Herkunft aus Fragen stellen — bei oeffentlichen
Libraries, anonym per `X-Session-ID`, mit Kosten beim Sprachmodell der
Instanz. Begruendung: Anonyme Besucher der Instanz duerfen das seit je, und
ausserhalb des Browsers kann es ohnehin jeder; die Freigabe aendert nur, dass
auch der Browser auf einer fremden Seite es darf. Nachtrag (a) oben gilt
weiter: keine Anmeldung, nichts Geschuetztes; Loeschen und Umbenennen bleiben
der eigenstaendigen Anwendung.

## Nachtrag 2026-12-07 (Owner-Entscheidung, bindend): Geräte-Schlüssel der Desktop-App

Die Desktop-App verbindet sich mit einer Web-Instanz über einen **eigenen
Geräte-Schlüssel**, nicht über den MCP-Konto-Schlüssel (Welle O4, Plan
`offline-desktop` §6). Gründe: Ein Gerät soll sich einzeln abmelden lassen,
ohne die Brücke oder andere Geräte zu treffen; und die offene Kante des
MCP-Schlüssels (oben: volle Rechte, schreibende Werkzeuge erreichbar) soll
nicht auf jedes verbundene Gerät übergehen.

- **Form:** `ksg_<64 hex>`, zufällig, ohne Signatur. Auf dem Server liegt nur
  der Prüfwert (SHA-256), dazu Gerätename, angelegt, zuletzt benutzt
  (Tabelle `geraete_schluessel`). Höchstens zehn Geräte je Person.
- **Ausgabe:** nur nach normaler Anmeldung im Fenster der Web-Instanz; die App
  löst einen Einmal-Code (fünf Minuten, einmal) mit einem Prüfwort ein, das
  nur sie kennt (PKCE). Die Person sieht den Schlüssel nie; er liegt auf dem
  Gerät verschlüsselt im Schlüsselbund des Betriebssystems.
- **Reichweite:** genau eine Route, `POST /api/geraete/fern`. Sie prüft bei
  **jedem** Aufruf den Schlüssel und danach die Rechte der Person über die
  bestehende Prüfung (eigene Libraries, Mitgliedschaften). Der Schlüssel kann
  nie mehr als die Person. Die MCP-Brücke und alle anderen Routen nehmen ihn
  nicht an (Test `tests/unit/geraete/fern-route.test.ts`).
- **Widerruf:** unter „Mein Konto → Verbundene Geräte“ oder beim Trennen in
  der App; wirkt beim nächsten Aufruf.

**Offene Kante:** Der Geräte-Schlüssel gilt für alle Libraries der Person.
Die Beschränkung auf einzelne Libraries kommt später (Frage 4 in
`analysis/helfer-schnittstelle-pruefung.md`). Die offene Kante des
MCP-Schlüssels bleibt unverändert und wird nicht vererbt.

## Nachtrag 2026-12-11 (Owner-Entscheidung E22, bindend): Brücke über das Gerät

Die MCP-Brücke der Web-Instanz darf Werkzeug-Aufrufe für eine Büro-Library
(Speichertyp `helfer`, die Web-Instanz liest die Dateien nicht selbst) an ein
verbundenes Gerät weiterleiten (Plan `bruecke-ueber-das-geraet`, Welle H6).
Dafür erreicht der Geräte-Schlüssel **zusätzlich** zu `POST /api/geraete/fern`
zwei Routen der Gegenrichtung:

- `POST /api/geraete/bruecke/abholen`: ausgehende Abfrage des Geräts
  (Long-Poll, rund 25 s), liefert höchstens einen Auftrag **an genau dieses
  Gerät** und vermerkt den Herzschlag.
- `POST /api/geraete/bruecke/antwort`: Ergebnis zu einem Auftrag **genau
  dieses Geräts**; ein fremder Auftrag wird mit 403 abgelehnt.

Regeln:

- **Nur Geräte der Person des MCP-Schlüssels.** Die Weiche wählt unter den
  Geräten der Person, deren MCP-Kontoschlüssel den Aufruf stellt; Geräte
  anderer Personen bekommen nie einen Auftrag.
- **Recht vor der Weiterleitung.** Die Web-Instanz prüft das Recht des
  Werkzeugs wie bisher (mindestens Lesen der Library), bevor sie den Auftrag
  einstellt. Auf dem Gerät gelten danach seine eigenen Wege (Fern-Aufrufe
  mit Rechteprüfung je Aufruf). Der Schlüssel bringt weiterhin keine eigenen
  Rechte mit.
- **Kein Ausweichen.** Ist kein passendes Gerät online, kommt ein Fehler mit
  Klartext, nie eine Ausführung an der Web-Instanz.
- **Keine Route auf dem Gerät.** Das Gerät öffnet nichts; `/api/mcp` bleibt in
  der App (Modus `lokal`) gesperrt. Es führt den Auftrag im eigenen Prozess
  aus (In-Memory-MCP).
- **Protokoll:** Kennungen und Werkzeugname, nie Schlüssel, Argumente oder
  Dateiinhalte. Die MCP-Brücke nimmt den Geräte-Schlüssel weiterhin nicht an.

Die offene Kante oben bleibt: Der Geräte-Schlüssel gilt für alle Libraries
der Person; die Weiche schränkt die Aufträge auf Libraries ein, für die das
Gerät beim Abholen einen geprüften Ordner meldet.

## Nachtrag 2026-12-22 (Owner-Entscheidung, bindend): Link-Sicht eines Wir-Raums und Embed

Seit Welle BR8 kann ein Wir-Raum (nicht öffentliche Library) die Seiten seiner
Website **über den Link** zeigen (`publicPublishing.siteLinkVisible`, Owner).
Diese Link-Sicht ist **„nicht gelistet, aber lesbar“**: keine Übersicht, keine
Startseite, keine Sitemap, `noindex` — aber wer die Adresse kennt, liest die
Website-Seiten ohne Konto. Galerie, Dokumente und Fragen an den Bestand
bleiben den Teilnehmenden.

Verhältnis zu Nachtrag (a) oben:

- **Ein Embed kann höchstens zeigen, was jeder mit dem Link sieht.** Die
  Lese-Routen der Link-Sicht (`public/libraries/[slug]`, `docs` mit
  `detailViewType=website`, `doc-meta` einer Website-Seite) sind anonym und
  unterscheiden nicht, ob die App oder ein Embed fragt. Mehr als die Link-Sicht
  gibt der Server auch einem Embed nicht.
- **Die Sperre im Client ist bewusst.** Das Embed lädt die Link-Sicht nicht:
  `useExplorerLibrary` tut es nur mit `linkSichtErlaubt`, und das setzt allein
  `ExplorerRoot` mit dem Slot `renderSiteOnly` der App. Damit bleibt das Embed
  bei öffentlichen Libraries, wie in Nachtrag (a) festgelegt.
- **Eine serverseitige Unterscheidung kommt später.** Heute kann der Server
  Embed und App nicht auseinanderhalten (beide anonym, gleiche Routen). Wird
  sie gebraucht, entsteht sie als eigene Welle; bis dahin gilt: Was die
  Link-Sicht hergibt, gilt als lesbar für jeden mit dem Link.

Dazu, ebenfalls am 22.12.2026 entschieden: **keine eigene Domain für einen
Wir-Raum (vorerst).** Eine per `PUBLIC_DOMAIN_LIBRARY_MAP` gemappte Domain
bekommt keine Link-Sicht; die Lese-Routen prüfen den Host
(`src/lib/website/link-sicht-host.ts`) und lehnen laut ab.

## Nachtrag 2026-12-25 (Owner-Entscheidung, bindend): eine Website, Sichtbarkeit je Abschnitt

Ersetzt vom 21./22.12.2026: „den Link-Schalter setzt nur der Owner“. Der Rest
des Nachtrags vom 22.12.2026 (Embed, keine eigene Domain) gilt weiter.

- **Eine Website je Raum, eine Adresse.** Fremde und Teilnehmende sehen dieselbe
  Seite. Ein Abschnitt mit `sichtbar=teilnehmende` ist geschützt; in einem
  Wir-Raum sind es Fragen, Themen und Dokumentenliste immer. An seiner Stelle
  steht für Fremde ein Türschild mit „Zugang anfragen“.
- **Der Server filtert.** Geschützter Text verlässt ihn ohne Lesezugang nicht,
  auch nicht über Übersetzungen oder Nebenfelder (`besucher-seite.ts`). Ist
  unklar, was geschützt ist, bleibt der ganze Seitentext zurück. Damit gilt die
  Sperre auch für ein Embed.
- **Freigeben dürfen Owner und Co-Creators:** `siteEnabled`, `siteLinkVisible`
  und eine noch leere Adresse. Alles andere bleibt beim Owner
  ([ADR 0011](0011-zusammenarbeit-in-stufen.md), Nachtrag 25.12.2026).
- **Bekannte Grenze:** Bilder im öffentlichen Speicher bleiben über ihre genaue
  Adresse ladbar; ausgeliefert wird die Adresse Fremden nicht mehr.
