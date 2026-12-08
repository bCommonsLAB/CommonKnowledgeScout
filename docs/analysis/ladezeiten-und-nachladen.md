# Ladezeiten und Nachladen: was die Anwendung beim Start lädt

> Stand: 07.12.2026. Analyse mit Messung, kein Umbau; es wurde kein
> Produktivcode geändert. Gemessen wurde lokal gegen die Entwicklungsdatenbank,
> die Produktion wurde nicht berührt. Die Mess-Skripte waren Wegwerf-Werkzeug
> und liegen nicht im Repo.
>
> Jede Aussage trägt eine von drei Marken:
> **[gemessen]** = Zahl aus Build oder Browser-Lauf,
> **[Code]** = an der genannten Datei belegt,
> **[vermutet]** = begründete Annahme ohne Beleg.
>
> **Nachtrag 07.12.2026:** Die Wellen L1 (ohne Punkt d) und L3 sind gebaut. Der
> Grundstock ist von 3,1 auf 1,2 MB gefallen, die Punktwolke belastet einen
> sechsmal langsameren Rechner im Ruhezustand zu 30 statt 99 %. Ergebnis und
> Messwerte stehen in Abschnitt 13. Die Abschnitte 1 bis 12 beschreiben den
> Stand **vor** diesen Wellen.

## 1. Kurzfassung

**Anlass.** Auf alten, schwachen Rechnern dauert der Start lange. Auf der
Startseite war die Oberfläche schon zu sehen, die Fragen ließen sich aber rund
30 Sekunden lang nicht anklicken.

**Hauptursache.** Jede Seite der Anwendung lädt zuerst rund **3,1 MB
Programmcode** (komprimiert knapp 1 MB), und zwar denselben Grundstock, egal ob
Startseite, Anmeldeseite oder Fehlerseite. Der Server schickt dazu **keine
fertige Seite** mit, nur eine leere Hülle von 12 KB: Bis der Browser den Code
geladen und abgearbeitet hat, bleibt der Bildschirm weiß. Ein schwacher Rechner
braucht für das Abarbeiten ein Vielfaches der Zeit; die Leitung kommt dazu.

| Rechner (nachgestellt) | bis zum ersten Bild | bis die Fragen anklickbar sind |
|---|---|---|
| Messrechner, schnelle Leitung | 1,7 s | 1,4–1,7 s |
| 6-mal langsamer, langsame Leitung | 11 s | 14,5 s |
| 20-mal langsamer, langsame Leitung | 27–45 s | 40–57 s |

**Die 30 Sekunden „sichtbar, aber nicht klickbar" ließen sich nicht
nachstellen.** In allen Läufen waren die Fragen 0,2 bis 3 Sekunden nach ihrem
Erscheinen anklickbar. Belegt sind drei Dinge, die in diese Richtung wirken
(Abschnitt 6, Befunde 2, 3 und 5): eine Kette von sieben Abrufen, bevor die
Fragen überhaupt da sind; die Punktwolke hinter den Fragen, die einen
schwachen Rechner dauerhaft voll auslastet; und große Bilder, die auf einer
langsamen Leitung eine halbe Minute lang nachladen. Was fehlt, um die eine Ursache zu
belegen, steht in Abschnitt 11.

**Bilder.** Der Verdacht des Owners trifft zu, wo eine Seite Bilder in
Originalgröße zeigt: Auf einer lokalen Website-Seite waren **8,2 von 11,2 MB
Bilder**, darunter ein Foto mit 4000 × 3000 Punkten (3,4 MB) in einem Feld von
325 × 183 Punkten. Ausgepackt belegt dieses eine Bild bis zu 46 MB
Arbeitsspeicher. Website-Bilder werden beim Veröffentlichen nicht verkleinert.

**Was am meisten bringt, in dieser Reihenfolge:**

1. Den Grundstock entrümpeln (Welle L1): vier gezielte Eingriffe nehmen
   geschätzt 1,3 MB von 3,1 MB weg, auf der Startseite zusätzlich 1 MB.
2. Bilder nie größer ausliefern als gezeigt (Welle L2).
3. Die Punktwolke im Ruhezustand anhalten (Welle L3).
4. Die Seite fertig vom Server schicken (Welle L4): erstes Bild nach dem
   ersten Abruf statt nach dem ganzen Code.

## 2. Wie gemessen wurde

- **Build:** `pnpm build` einmal nach Löschen von `.next` (3,2 Minuten, ohne
  Fehler). Ausgewertet wurden die Routentabelle des Builds, die
  Manifest-Dateien (`app-build-manifest.json`, `build-manifest.json`,
  `react-loadable-manifest.json`) und eine Liste „welches Modul liegt in
  welcher Datei", die ein Wegwerf-Zusatz in einem zweiten Build schrieb.
  Der Zusatz ist wieder entfernt.
- **Größen:** „roh" ist die Datei auf der Platte, „komprimiert" mit gzip. Die
  Zahl „First Load JS" aus der Routentabelle von Next ist kleiner als das, was
  der Browser wirklich holt; maßgeblich sind hier die Manifest-Zahlen. Der
  Browser bestätigt sie: 55 Skript-Dateien, 1,65 MB übertragen auf der
  Startseite.
- **Laufzeit:** Produktionsstart (`next start`) lokal, Chromium ohne Fenster
  über Playwright, Fenstergröße 1366 × 768, jedes Mal leerer
  Zwischenspeicher. Der Rechner wurde über die Entwicklerschnittstelle des
  Browsers gebremst (Faktor 6 und 20), die Leitung auf 1,6 Mbit/s herunter,
  0,75 Mbit/s hinauf und 150 ms Laufzeit. Gemessen: erstes Bild, Zeitpunkt, zu
  dem die erste Fragen-Kachel sichtbar ist, Zeitpunkt, zu dem ein Klick darauf
  den Abruf der Antwort auslöst, dazu alle Rechenblöcke über 50 ms.
- **Messrechner:** Notebook mit i9-13950HX, 64 GB. Faktor 6 entspricht grob
  einem Büro-Notebook von etwa 2014, Faktor 20 einem sehr schwachen Gerät
  (**[vermutet]**; die Faktoren sind eine Annäherung, kein Ersatz für die
  Messung am echten Gerät).
- **Daten:** zwei öffentliche Libraries der Entwicklungsdatenbank mit
  eingeschalteter Website (Steckbrief-Kürzel SFSCON und Oldies for Future),
  dazu Galerie, Übersicht und Story-Modus. Die Antwort des Sprachmodells wurde
  im Browser abgefangen; es wurde nichts geschrieben. Ausnahme: In einem
  Probelauf griff das Abfangen nicht, ein einzelner Antwort-Abruf erreichte den
  lokalen Server und schlug dort fehl.
- **Punktwolke:** Die Entwicklungs-Library hat keine berechnete Wolke. Für die
  Messung wurden 600 und 2.000 Testpunkte im Browser untergeschoben.

## 3. Karte je Einstieg

Der **Grundstock** ist der Code, den das oberste Layout (`src/app/layout.tsx`)
auf jeder Seite verlangt: **3.130 KB roh, 958 KB komprimiert, 32 Dateien**
**[gemessen]**. Die Tabelle zeigt, was je Einstieg dazukommt.

| Einstieg | erster Code gesamt (roh / komprimiert) | davon über dem Grundstock | größte Brocken des Zusatzes |
|---|---|---|---|
| Startseite `/` (Übersicht und Website-Landingpage) | 4.252 / 1.243 KB | +1.122 / +284 KB | der komplette Symbolsatz `lucide-react` (989 KB), Website-Modul (63 KB) |
| Galerie und Erkunden `/explore/<slug>` | 3.155 / 968 KB, danach nachgeladen 1.994 / 610 KB | +25 KB, nachgeladen +348 / +104 KB | Galerie-Bausteine, Website-Modul, Story-Modul, Transformation, Secretary-Client |
| Story und Fragen (in der Website-Seite) | nachgeladen 363 / 115 KB | +174 / +59 KB | Story-Modul, Chat-Bausteine |
| Archiv `/library` | 3.358 / 1.025 KB | +228 / +66 KB | Archiv-Bausteine (110 KB), Dateiauswahl, Upload |
| Datei-Vorschau im Archiv (nachgeladen) | 1.901 / 576 KB | +633 / +171 KB | Vorschau-Reiter, Editor-Teile |
| Galerie in der App `/library/gallery` | 3.494 / 1.067 KB | +364 / +108 KB | Archiv-Bausteine, Website- und Story-Modul |
| Neue Library `/library/create` | 4.154 / 1.211 KB | +1.023 / +253 KB | wieder der komplette Symbolsatz |
| Einstellungen `/settings` | 3.169 / 973 KB | +39 / +15 KB | Formulare |
| Anmeldeseite, Fehlerseite | 3.134 / 960 KB | +4 KB | (nur Grundstock) |

Woraus der Grundstock besteht (roh, geschätzt aus der Modul-Liste)
**[gemessen]**:

| Anteil | KB | wozu, und braucht es jede Seite? |
|---|---|---|
| `highlight.js` | 844 | Farbige Code-Beispiele in Markdown. Nein. |
| Next.js und React | 419 | Ja. |
| Übersetzungen `@ks/i18n` | 289 | Alle fünf Sprachen gleichzeitig. Nötig wäre eine. |
| `@ks/module-explorer` | 252 | Galerie-Modul. Nur auf Galerie-Seiten nötig. |
| `autolinker`, `remarkable` | 181 | Markdown-Umwandlung. Nein. |
| `zod`, `react-hook-form` | 89 | Formulare (Assistent „Neue Library"). Nein. |
| `@ks/ui`, `recharts`, `lodash`, Bedienelemente | rund 250 | Sammel-Einstieg des UI-Pakets zieht alles mit. Teilweise. |
| Clerk (Anmeldung) | rund 80 | Auf öffentlichen Seiten nur für die Frage „angemeldet?". |
| Speicher-Anbindung (`src/lib/storage`) | 53 | Nur für angemeldete Nutzer im Archiv. |
| Rest (Zustand, Abfragen, Hinweise, Stile) | rund 670 | gemischt |

**Was `next/dynamic` und `import()` wirklich aufschieben** **[gemessen]**: Von
446 Code-Dateien (9,1 MB roh) werden nur 41 (1,9 MB) echt später geladen.
Wirksam sind die Galerie auf der Erkunden-Seite, die Datei-Vorschau, der
Story-Teil der Website-Seite, der Dokumenten-Graph und die ZIP-Bibliothek.

**Was nur so aussieht** **[Code]**:

- `website-story-detail` wird nachgeladen, steht in der Galerie aber fest in
  der Liste der Detail-Ansichten (`src/app/library/gallery/client.tsx:9`).
- Die PDF-Einstellungen (`phase-stepper.tsx:26`) hängen über
  `pdf-bulk-import-dialog.tsx:27` und `library-header.tsx:13` fest am Archiv.
- `jszip` in `batch-archive-dialog.tsx:266` ist in
  `batch-process-dialog.tsx:18` fest eingebunden.
- Das Story-Modul wird in `story-root-mount` nachgeladen, derselbe
  Sammel-Einstieg ist in `story-chronik-mount.tsx:14` fest eingebunden.
- `src/app/page.tsx` bindet Übersicht und Website-Landingpage beide fest ein;
  gezeigt wird immer nur eine.

## 4. Messwerte zur Laufzeit

Startseite im Website-Betrieb (Kürzel SFSCON), Ziel ist die erste
Fragen-Kachel **[gemessen]**:

| Lauf | erstes Bild | Fragen sichtbar | Klick wirkt | Rechner blockiert (Summe) | längster Block |
|---|---|---|---|---|---|
| ungebremst, kalter Server | 4,2 s | 5,8 s | – | – | – |
| ungebremst, warm | 1,7 s | 1,4 s | 1,7 s | 0,2 s | 0,2 s |
| Faktor 6, schnelle Leitung | 3,6 s | 5,8 s | 6,1 s | 3,3 s | 1,5 s |
| Faktor 6, langsame Leitung | 11,0 s | 14,5 s | 14,9 s | 3,7 s | 2,1 s |
| Faktor 20, langsame Leitung | 27–45 s | 40–57 s | 45–59 s | 41–46 s | 12–24 s |

Die beiden Läufe mit Faktor 20 liefen teils neben anderen Messungen und
streuen deshalb stark; sie zeigen die Größenordnung, nicht den genauen Wert.

Weitere Seiten bei Faktor 6 und langsamer Leitung **[gemessen]**:

| Seite | erstes Bild | Rechner blockiert | letzter Abruf fertig | übertragen | davon Bilder |
|---|---|---|---|---|---|
| Startseite Website (SFSCON) | 11,0 s | 3,7 s | 15,2 s | 2,1 MB | 0,2 MB |
| Übersicht `/` | 11,5 s | 3,9 s | 16,9 s | 2,6 MB | 0,9 MB |
| Galerie (SFSCON) | 8,6 s | 7,0 s | 17,8 s | 2,2 MB | 0,2 MB |
| Story-Modus (SFSCON) | 8,6 s | 4,6 s | 14,1 s | 2,0 MB | – |
| Website-Seite (Oldies for Future) | 9,4 s | 5,8 s | 27,2 s | 4,1 MB | 1,1 MB |

Für diese Seiten gab es keine verlässliche Marke „jetzt bedienbar"; die Spalte
„letzter Abruf fertig" ist die obere Grenze dafür. Auf der Website-Seite
blieben in diesem Lauf die großen Kartenbilder aus (nur 1,1 MB Bilder); ohne
Bremse wurden sie ohne Rollen geladen (Abschnitt 5). Ob ein Bild weiter unten
früh geladen wird, hängt davon ab, wie hoch die Seite in dem Moment gerade
ist **[vermutet]**.

Eine reine Textseite (`/info`) braucht bei Faktor 6 und schneller Leitung
3,2 Sekunden bis zum ersten Bild und blockiert den Rechner 2,8 Sekunden lang:
Das ist der Preis des Grundstocks allein.

**Ruhelast der Punktwolke** (Startseite fertig geladen, niemand klickt,
10 Sekunden beobachtet) **[gemessen]**:

| Punkte | Rechner ungebremst | Faktor 6 |
|---|---|---|
| keine | 4 % ausgelastet | 32 % |
| 600 | 16 % | **99 %**, Bildwechsel teils nur alle 33 ms |
| 2.000 | 32 % | **100 %**, Bildwechsel alle 50–67 ms |

**Server** **[gemessen]**: `next start` ist nach 0,9 Sekunden bereit. Der
erste Abruf nach dem Start dauerte 3,5 Sekunden (erste Verbindung zur
Datenbank 0,3 Sekunden, dazu der erste Aufbau der Seite), jeder weitere rund
0,3 Sekunden.

## 5. Ladevolumen und Bilder

Gemessen ohne Bremse, einmal ohne und einmal nach Durchrollen der Seite
**[gemessen]**:

| Seite | Abrufe | gesamt | Code | Bilder | Bilder ausgepackt im Speicher | dafür nötig wären |
|---|---|---|---|---|---|---|
| Website-Seite (Oldies for Future) | 103 | 11,2 MB | 2,6 MB | **8,2 MB** (10 Bilder) | 72 MB | 1,4 MB |
| Übersicht `/` | 76 | 4,1 MB | 1,5 MB | 0,8 MB (6 Bilder) | 10 MB | 3,8 MB |
| Galerie (SFSCON) | 123 | 3,1 MB | 1,4 MB | 1,2 MB (139 Bilder) | 38 MB | 0,5 MB |
| Startseite Website (SFSCON) | 89 | 2,0 MB | 1,6 MB | 0,2 MB (11 Bilder) | 8 MB | 0,2 MB |
| Galerie mit Vorschaubildern (Klimamaßnahmen) | 90 | 1,9 MB | 1,4 MB | 0,3 MB (18 Bilder) | 6 MB | 5,8 MB |

„Ausgepackt im Speicher" ist Breite × Höhe × 4 Byte je Bild: so viel braucht
der Browser höchstens, um das Bild zu zeigen, unabhängig von der Dateigröße.

Die größten Einzelfälle **[gemessen]**:

| Bild | Datei | Original | gezeigt | zu viele Bildpunkte |
|---|---|---|---|---|
| Karte auf der Website-Seite | 3,4 MB JPEG | 4000 × 3000 | 325 × 183 | 200-fach |
| Karte auf der Website-Seite | 2,7 MB PNG | 1896 × 971 | 325 × 183 | 31-fach |
| Karte auf der Website-Seite | 0,5 MB JPEG | 1200 × 1600 | 325 × 183 | 32-fach |
| Porträt in der Galerie-Liste | 0,26 MB WebP | 1366 × 1366 | 44 × 44 | 960-fach |
| Kopfbild der Übersicht | 0,27 MB JPEG | 1711 × 769 | 432 × 222 | 14-fach |

Woher das kommt **[Code]**:

- **Website-Bilder werden beim Veröffentlichen nicht verkleinert.** Das
  Werkzeug dafür (`src/lib/mcp/tools-website-bilder.ts`) legt die Datei ab, wie
  sie kommt. Die Bausteine der Seite binden sie als schlichtes `<img>` ein, ohne
  Größenangabe und ohne kleinere Fassungen (`hero-band.tsx:44`,
  `hero-cover.tsx:51`, `website-landing-blocks.tsx:91`).
- **Karten nehmen das Vorschaubild, und wenn es fehlt, das Original**
  (`standard-card.tsx:89`, `session-card.tsx:38`). Sie sagen dem Bild-Baustein
  zugleich „nicht verkleinern" (`unoptimized`), weil Vorschaubilder schon klein
  sind. Fehlt das Vorschaubild, geht das Original ungebremst durch. Bei sechs
  Karten der Entwicklungs-Library war das so.
- **Wo Next verkleinert, bestellt es zu groß.** Die Porträts in der Galerie
  laufen über die Bildverkleinerung von Next (`/_next/image`), aber ohne Angabe
  der gezeigten Größe. Next nimmt dann die volle Fensterbreite an und liefert
  die Fassung für 1920 Punkte Breite, für ein Feld von 44 Punkten
  (`speaker-icons.tsx:140`, `next-bild.tsx`).
- **„Erst laden, wenn sichtbar" greift spät.** Die Bilder weiter unten tragen
  `loading="lazy"`, wurden auf der 3.500 Punkte hohen Seite aber alle ohne
  Rollen geladen. Browser laden solche Bilder schon weit vor dem sichtbaren
  Bereich, auf langsamen Leitungen noch früher.

**Bremsen große Bilder den Rest?** Versuch **[gemessen]**: Startseite bei
Faktor 6 und langsamer Leitung, einmal wie sie ist, einmal mit zwei großen
Bildern (zusammen 6 MB), die in dem Moment zu laden beginnen, in dem die
Überschrift steht.

| Lauf | Fragen sichtbar | Klick wirkt | Leitung belegt bis | übertragen |
|---|---|---|---|---|
| ohne zusätzliche Bilder | 14,5 s | 14,9 s | 15,2 s | 2,1 MB |
| mit 6 MB Bildern ab Sekunde 11,3 | 14,6 s | 15,2 s | **43,9 s** | 8,3 MB |

Ergebnis: Die Fragen kamen nur 0,3 Sekunden später. Zwei große Bilder halten
die Fragen also **nicht** auf; die kleinen Abrufe bekommen ihren Anteil der
Leitung. Die Bilder selbst brauchten aber 32 Sekunden, und so lange ist die
Seite sichtbar unfertig. Mit zehn statt zwei großen Bildern teilen sich die
kleinen Abrufe die Leitung mit entsprechend mehr Mitbewerbern; das wurde nicht
gemessen **[vermutet]**. Große Bilder erklären damit lange Wartezeiten, bis
eine Seite vollständig ist, und fehlende Bilder, nach dieser Messung aber
nicht, dass sich die Fragen nicht anklicken lassen.

**Wenig Grafikspeicher.** Ein Bild mit 4000 × 3000 Punkten belegt ausgepackt
bis zu 46 MB, eine Seite mit zehn Originalfotos schnell mehrere hundert MB.
Dass ein schwaches Gerät ein solches Bild deshalb gar nicht zeigt, ist bei
Browsern bekannt, ließ sich hier aber nicht nachstellen: Die Menge an
Grafikspeicher lässt sich im Mess-Browser nicht begrenzen **[vermutet]**.

**Ein fehlendes Kopfbild hat eine zweite, belegte Ursache, die nichts mit dem
Rechner zu tun hat.** Steht im Dokument der Seite ein Bild als Pfad in den
Library-Speicher statt als veröffentlichte Adresse, holt die Seite es über
`/api/library/<id>/web/...`. Diese Route verlangt eine Anmeldung und
Mitarbeiter-Rechte (`src/app/api/library/[libraryId]/web/[...path]/route.ts:98-120`).
Ein Besucher ohne Anmeldung bekommt statt des Bildes eine Fehlermeldung; lokal
blieben so das Kopfbild und drei weitere Bilder einer Website-Seite leer
**[gemessen]**. Ob das bei der vom Owner genannten Library der Grund war, ist
offen: Sie liegt nicht in der Entwicklungsdatenbank. Prüfen lässt es sich in
einer Minute: dieselbe Seite auf dem eigenen Rechner in einem privaten Fenster
öffnen. Fehlt das Kopfbild auch dort, ist es die Adresse, nicht die Hardware.

**Bilder auf dem Server verkleinern: geht das bei uns?** Ja. Die
Bildverkleinerung von Next ist nicht an einen besonderen Anbieter gebunden; sie
läuft auf jedem Server, auf dem die Anwendung mit `next start` läuft, also
auch im eigenen Container. Die Anwendung nutzt sie schon (Porträts in der
Galerie), die nötige Bibliothek `sharp` ist eingebunden **[gemessen, Code]**.
Drei Dinge sind dabei zu wissen:

- Der eigene Server rechnet. Die erste Anfrage je Bild und Größe kostet
  Rechenzeit und Speicher, danach liegt die Fassung im Zwischenspeicher des
  Servers (`.next/cache/images`). Der ist nach jedem neuen Deployment leer,
  solange er nicht auf einem bleibenden Laufwerk liegt.
- Sie wirkt nur, wenn die gezeigte Größe angegeben ist (siehe oben).
- Sie gibt es nicht überall: Die einbettbare Fassung (`@ks/embed`) hat keinen
  Next-Server hinter sich (ADR 0008), und in der Desktop-App würde derselbe
  Prozess rechnen, der auch die Seiten ausliefert.

Deshalb der Vorschlag in Welle L2: kleinere Fassungen **einmal beim
Veröffentlichen** erzeugen und neben dem Original ablegen (wie heute schon die
Vorschaubilder der Karten). Das wirkt in allen Betriebsarten, auch im Embed und
auf dem Desktop. Die Verkleinerung von Next bleibt die zweite Stufe für Bilder
fremder Herkunft.

## 6. Befunde nach Gewicht

**1. Die Seite entsteht erst im Browser, und dafür ist der Grundstock zu
groß.** `LocaleGate` (`packages/i18n/src/react/locale-gate.tsx`) gibt nichts
aus, bis im Browser die Sprache feststeht; alles darunter, also die ganze
Anwendung, fehlt deshalb in der Antwort des Servers **[Code]**. Die Antwort
ist 12 KB groß und leer **[gemessen]**. Erst nach 3,1 MB Code erscheint etwas.
Der Grundstock enthält Dinge, die die meisten Seiten nie brauchen:

- `highlight.js`, `remarkable`, `autolinker` (rund 1 MB): Die Brücke
  `src/components/providers/viewer-logger-bridge.tsx` holt eine kleine
  Funktion aus dem Sammel-Einstieg von `@ks/viewers`; der zieht
  `packages/viewers/src/md-renderer.ts:19-26` mit, das alle Sprachen von
  `highlight.js` lädt und sofort einen Umwandler anlegt **[Code]**.
- Alle fünf Wörterbücher (`packages/i18n/src/core.ts:12-16`) **[Code]**.
- Das Galerie-Modul, weil das Layout vier Bausteine aus
  `@ks/module-explorer/react` braucht **[Code]**.
- Der Assistent „Neue Library" samt Formular-Bibliotheken, fest eingebunden in
  `src/components/top-nav.tsx:43` **[Code]**.

**2. Bis die Fragen da sind, laufen sieben Abrufe nacheinander.** Leere Hülle,
Code, Anmelde-Dienst, dann `docs?detailViewType=website`, dann `doc-meta`, dann
der nachgeladene Story-Teil, dann `config`, `llm-models`, `teppich`,
beliebte Fragen (`use-website-landing-data.ts`, `website-landing-live.tsx`,
`website-story-sektion.tsx`) **[gemessen, Code]**. Jeder Schritt wartet auf den
davor, jeder kostet auf langsamer Leitung mindestens eine Laufzeit. Zwei der
Abrufe liefen doppelt. In dieser Zeit ist der Kopf der Seite schon zu sehen,
die Fragen noch nicht: Das passt zur Beobachtung „sichtbar, aber die Fragen
gehen nicht", erklärt bei Faktor 6 aber nur rund 3,5 Sekunden.

**3. Die Punktwolke rechnet ohne Pause.** `website-teppich.tsx` zeichnet in
jedem Bildwechsel alle Punkte neu, auch im Ruhezustand
(`teppich-szene.ts`, Funktion `bild`) **[Code]**. Ungebremst fällt das nicht
auf. Bei Faktor 6 ist der Rechner mit 600 Punkten zu 99 % ausgelastet
**[gemessen]**. Klicks kamen in der Messung trotzdem nach 0,4 bis 0,6 Sekunden
durch; auf einem noch schwächeren Gerät oder ohne Grafikbeschleunigung kann
daraus ein Stillstand werden **[vermutet]**.

**4. Die Startseite lädt den kompletten Symbolsatz.**
`src/components/home/library-grid.tsx:18` holt mit `import * as LucideIcons`
alle Symbole (989 KB), ebenso `src/app/library/create/page.tsx:10`. Weil
`src/app/page.tsx` die Übersicht fest einbindet, trifft das auch die
Website-Landingpage, die die Übersicht nie zeigt **[gemessen, Code]**.

**5. Bilder in Originalgröße.** Siehe Abschnitt 5 **[gemessen, Code]**.

**6. Warten auf die Anmeldung, auch für Besucher.** Die Erkunden-Seite zeigt
nur „Lädt", bis der Anmelde-Dienst geantwortet hat
(`packages/module-explorer/src/react/explorer-root.tsx:63`), und holt die
Library danach ein zweites Mal (`use-explorer-library.ts`) **[Code, gemessen]**.
Der Anmelde-Dienst liegt auf fremden Servern (neun Abrufe, rund 300 KB).

**7. Dauerverbindung für alle.** Das Auftrags-Panel
(`src/components/shared/job-monitor-panel.tsx:127, 523-534`) öffnet beim
Einbau eine Dauerverbindung zu `/api/external/jobs/stream`, auch für Besucher
ohne Anmeldung auf `/explore/*` **[Code]**.

**8. Fast alles ist Browser-Code.** 432 von 526 Dateien unter
`src/components` tragen `use client`, 17 von 54 Seiten ebenfalls; es gibt
keine einzige `loading.tsx` **[gemessen]**. Die Regel aus `CLAUDE.md`
(„`use client` begrenzen, Server-Komponenten bevorzugen") ist nicht
eingehalten.

## 7. Wie weit der Modul-Schnitt trägt (ADR 0007, 0008)

ADR 0008 sagt: Module werden nur geladen, wenn die Site sie braucht. Für die
**Seiteninhalte** stimmt das überwiegend: Galerie, Story-Teil und
Datei-Vorschau kommen nach **[gemessen]**. Für die **Schale** stimmt es nicht:

- Das oberste Layout bindet Bausteine aus `@ks/module-explorer`, `@ks/viewers`,
  `@ks/ui` und `@ks/i18n` über deren Sammel-Einstiege ein. Ein Sammel-Einstieg
  reicht alles weiter, was das Paket hat; wer eine Kleinigkeit holt, bekommt
  den Rest dazu **[Code]**.
- Nur vier von zehn Paketen sagen dem Build, dass ihre Dateien ohne
  Nebenwirkung weggelassen werden dürfen (`sideEffects: false`): `i18n`,
  `module-explorer`, `module-story`, `module-website`. Es fehlt bei `ui`,
  `shell`, `util`, `viewers`, `contracts`, `api-client` **[Code]**.
- `@ks/ui` reicht 43 Bausteine in einem Zug weiter, darunter Diagramme
  (`recharts`), Befehlspalette und Formular-Bibliothek **[Code]**.
- Die Galerie zieht über ihre Detail-Ansichten die Transformation, den
  Secretary-Client und darüber die Speicher-Fabrik mit **[Code]**.
- Im `package.json` stehen Bibliotheken, die im Code niemand mehr nutzt
  (`mermaid`, `shiki`, `react-syntax-highlighter`, `date-fns`, `rehype-*`).
  Sie landen nicht im Browser, verlängern aber Installation und Build
  **[Code]**.

Unfertig an der Auslagerung ist also nicht der Schnitt der Module, sondern die
Schale: Sie ist der Ort, an dem alles wieder zusammenläuft.

## 8. Start des Servers und der Desktop-App

**Server** **[gemessen]**: bereit nach 0,9 Sekunden, erster Abruf
3,5 Sekunden, danach 0,3 Sekunden. Die Startseite fragt bei jedem Abruf, welche
Library zur Adresse gehört (für 60 Sekunden gemerkt).

**Desktop-App** **[Code]**, nicht gemessen:

- Next läuft im selben Prozess wie das Fenster-Programm
  (`electron/main.js`, `next-electron-rsc`). Alle rund 90 Abrufe einer Seite
  gehen durch diesen einen Prozess.
- Das Fenster entsteht erst, wenn Next bereit ist, und wird erst gezeigt, wenn
  die erste Seite fertig geladen ist. Bis dahin sieht der Nutzer **nichts**,
  auch keinen Startbildschirm.
- Die erste Seite baut die erste Verbindung zur Datenbank auf. Ist der
  Datenbank-Server nicht erreichbar, wartet die Verbindung bis zu 30 Sekunden
  (`src/lib/mongodb-service.ts:119-127`), und so lange bleibt das Fenster zu.
  Die Verbindung hält außerdem mindestens fünf Leitungen offen, auch auf dem
  Einzelplatz.
- Der Code der Anmeldung (Clerk) ist auch im Betrieb ohne Anmeldung im Bündel
  (`src/lib/auth/client.tsx`).
- Die geplante Datenbank auf dem Gerät hält den Prozess während jeder Abfrage
  an, wenn sie nicht in einem eigenen Thread läuft (Messung in
  [`pglite-probe.md`](pglite-probe.md): 9,6 Sekunden gegen 17 ms). Das ist
  dort schon als Bedingung festgehalten.
- Das Protokoll der App (`logs/main.log` im Benutzerordner) trägt Zeitstempel
  für jeden Schritt des Starts. Daraus lässt sich der Start auf einem
  schwachen Gerät ohne weiteres Werkzeug ablesen.

## 9. Regeln für den laufenden Umbau (Betriebsarten, zweite Datenbank)

Damit die Anwendung trotz fünf Betriebsarten leicht bleibt:

| Regel | Stand heute |
|---|---|
| **R1. Treiber-Code erreicht nie den Browser.** Datenbank-, Speicher- und Medien-Treiber liegen nur auf dem Server. | **Seit L6 gehalten** (Abschnitt 13, „Nach L6"): keine Browser-Datei mit Treiber-Code, `server-only` an Treibern und Repositories, Gewichts-Test prüft es. Vorher **verletzt** **[gemessen]**. Die Speicher-Fabrik (`src/lib/storage/storage-factory.ts:802-870`) lädt Treiber per `import()` und liegt selbst im Browser-Code (`src/contexts/storage-context.tsx:35`). Der Build erzeugt deshalb Browser-Dateien mit Azure-Speicher (356 KB), WebDAV (101 KB), Drizzle und den Datenbank-Diensten; `next.config.js` muss `mongodb`, `postgres` und `pglite` eigens ausklammern. Im normalen Betrieb holt der Browser sie nicht, aber nur eine Zeile trennt ihn davon. Das Paket `server-only`, das so etwas beim Build abfängt, wird nirgends benutzt. |
| **R2. Was nur eine Betriebsart braucht, lädt nur sie.** | **Verletzt** **[Code]**. Clerk ist auch ohne Anmeldung im Bündel; der OneDrive-Anbieter (2.272 Zeilen) ist fest im Speicher-Kontext jeder Seite; das Auftrags-Panel läuft überall. |
| **R3. Die Betriebsart entscheidet der Server, nicht der Browser nach dem Laden.** | Teilweise. `KS_DB_MODE` wird nur in `src/lib/db/` ausgewertet (Leitplanke des Zielbilds, eingehalten). Im Browser hängen aber Sprache, Anmeldung und Library-Auswahl an Abrufen nach dem Laden. |
| **R4. Die Schale hat ein Gewicht, das geprüft wird.** Ein Test liest nach dem Build die Größe des Grundstocks und schlägt bei Überschreitung an, so wie `paket-schnitt.test.ts` die Paketgrenze prüft. | Seit L6: `tests/unit/schale/schale-gewicht.test.ts`, Grenze 1.060 KB. |
| **R5. Die Schale holt nichts über Sammel-Einstiege.** | Verletzt (Abschnitt 7). |
| **R6. Der Start der Datenbank liegt nie vor dem ersten Bild.** Fenster zuerst, Datenbank danach, Datenbank auf dem Gerät im eigenen Thread. | Verletzt in der Desktop-App (Abschnitt 8). |

## 10. Vorschlag in Wellen

Kleinste wirksame Schritte zuerst. Gewinn-Zahlen sind aus der Karte
abgeleitet, nicht nachgemessen; bei L1 und L3 steht die Messung nach dem Bau
daneben.

| Welle | Inhalt | erwarteter Gewinn | Risiko |
|---|---|---|---|
| **L0 Messen am echten Gerät** | Auf einem der schwachen Rechner die Startseite einmal mit der Aufzeichnung des Browsers laden; für die Desktop-App `main.log` einsammeln. | Belegt die 30 Sekunden oder schließt sie aus. | keines |
| **L1 Grundstock entrümpeln** (gebaut ohne d, Abschnitt 13) | (a) Brücke holt ihre Funktion nicht mehr über den Sammel-Einstieg; Markdown-Umwandlung und `highlight.js` laden erst, wenn Markdown gezeigt wird. (b) Symbole einzeln statt als ganzer Satz. (c) Nur die aktive Sprache laden. (d) Assistent „Neue Library" erst beim Öffnen laden (wartet auf Welle O3). (e) `sideEffects: false` in den übrigen Paketen. | Grundstock von 3,1 auf etwa 1,8 MB; Startseite zusätzlich minus 1 MB. Bei Faktor 6 geschätzt 3 bis 5 Sekunden früher. **Gemessen:** Grundstock 3,1 → 1,2 MB (komprimiert 960 → 363 KB), Startseite 4,3 → 2,4 MB; bei Faktor 6 und langsamer Leitung erstes Bild nach 6,9–7,6 statt 11,0 s, Fragen anklickbar nach 9,8–10,4 statt 14,9 s. | gering; (c) braucht Sorgfalt beim Sprachwechsel |
| **L2 Bilder passend ausliefern** | Beim Veröffentlichen kleinere Fassungen erzeugen (Kopfbild, Abschnittsbild, Karte); Karten ohne Vorschaubild bekommen eine kleine Fassung statt des Originals; gezeigte Größe an Next melden; Bildpfade in den Speicher beim Veröffentlichen in öffentliche Adressen umsetzen oder laut melden; Bestand einmal nachziehen. | Website-Seite von 11 auf etwa 3 MB; Speicherbedarf der Bilder von 72 auf wenige MB; Kopfbild für alle Besucher sichtbar. | gering bis mittel (Nachziehen im Bestand) |
| **L3 Punktwolke ruht** (gebaut, Abschnitt 13) | Im Ruhezustand nicht neu zeichnen oder nur wenige Male je Sekunde; bei langsamen Bildwechseln auf ein stehendes Bild umschalten; Wunsch „weniger Bewegung" des Betriebssystems achten. | Rechner im Ruhezustand frei statt zu 99 % belegt. **Gemessen** bei Faktor 6: mit 600 Punkten 30–33 statt 99 %, mit 2.000 Punkten 30 statt 100 %; mit „weniger Bewegung" 8–9 % und kein Bild. | gering; das „Schweben" wird ruhiger, Owner-Entscheid |
| **L4 Seite kommt fertig vom Server** | Sprache schon auf dem Server festlegen (Cookie und Browser-Sprache werden dort bereits gelesen), `LocaleGate` entfällt; Inhalt der Website-Landingpage auf dem Server holen und als fertige Seite schicken; Fragen und beliebte Fragen gleich mitgeben. | Erstes Bild nach dem ersten Abruf: bei Faktor 6 und langsamer Leitung geschätzt 1 bis 2 statt 11 Sekunden. Kette aus Befund 2 entfällt. | mittel; berührt den Vertrag `website-landingpage` und die Paketgrenze von `@ks/module-website` |
| **L5 Schale teilen** | Öffentliche Seiten bekommen eine schlanke Schale ohne Speicher-Kontext, Auftrags-Panel und Navigation der App; Anmelde-Dienst blockiert Besucher nicht mehr; keine Dauerverbindung ohne Anmeldung. | Grundstock öffentlicher Seiten geschätzt unter 1 MB; ein Abruf weniger in der Kette. | mittel |
| **L6 Server-Code aus dem Browser-Bündel** (gebaut, Abschnitt 13) | Speicher-Fabrik in Browser- und Server-Teil trennen, `server-only` an Treibern und Repositories, Sonderregeln in `next.config.js` streichen, Gewichts-Test (R4). | Kein Laufzeitgewinn heute; verhindert, dass die zweite Datenbank im Browser landet. **Gemessen:** Grundstock 1.010 → 1.006 KB; Browser-Dateien mit Treiber-Code 4 (500 KB) → keine; Browser-Bündel insgesamt 9,7 → 8,5 MB. | mittel; gehört in den laufenden Umbau |
| **L7 Desktop-Start** | Fenster sofort mit Startbildschirm; Datenbank-Verbindung nicht im Weg der ersten Seite, kurze Wartezeit mit klarer Meldung; Clerk nicht im Bündel ohne Anmeldung. | Sofort sichtbare Rückmeldung; kein stummes Warten bis 30 Sekunden. | mittel; überschneidet sich mit Welle O3, erst danach |

L1 bis L3 sind voneinander unabhängig und lassen sich getrennt bauen.

## 11. Was nicht gemessen wurde und was fehlt

- **Die 30 Sekunden selbst.** Es fehlt: welche Seite und Library, Browser oder
  Desktop-App, angemeldet oder nicht, und eine Aufzeichnung vom schwachen
  Gerät (Welle L0).
- **Wenig Grafikspeicher** lässt sich im Mess-Browser nicht nachstellen.
- **Archiv und Einstellungen zur Laufzeit:** brauchen eine Anmeldung; hier
  liegen nur die Größen aus dem Build vor.
- **Desktop-App:** Start nicht gemessen, nur am Code gelesen; `electron/**`
  ist gerade in Arbeit (Welle O3).
- **Produktion:** nicht berührt. Leitungsweg, Zwischenspeicher vor dem Server
  und der Anmelde-Dienst im Produktionsbetrieb können abweichen. Die genannte
  Library mit dem fehlenden Kopfbild wurde nicht angesehen.
- **Echte Punktwolke:** nur mit Testpunkten gemessen.

## 12. Nebenbei aufgefallen (nicht Teil dieser Analyse)

- Die `.env` im Haupt-Checkout zeigt auf die Produktions-Datenbank und setzt
  `KS_DB_MODE` nicht. Wer lokal startet, arbeitet auf Produktionsdaten.
- `src/instrumentation.ts:21-31` startet den Auftrags-Worker in einem
  `try/catch`, das Fehler verschluckt (Vertrag `no-silent-fallbacks`).
- `package.json` verweist auf `scripts/prepare-package.js`, die Datei gibt es
  nicht.

## 13. Nach L1, L3 und L6 (gemessen, 07.12.2026)

Gebaut sind Welle L1 ohne Punkt (d) und Welle L3. Gemessen wurde mit demselben
Verfahren wie in Abschnitt 2; „vorher" ist der Stand der Abschnitte 1 bis 12.

### Was gebaut wurde

**Welle L1, Grundstock entrümpeln**

- **(a) Das Layout holt seine Bausteine über Unterpfade statt über
  Sammel-Einstiege** (`@ks/ui/tooltip`, `@ks/ui/toaster`,
  `@ks/module-explorer/viewer`). Das war der größte Hebel und ist die genauere
  Fassung von Befund 1: Das Layout ist eine Server-Komponente. Holt eine
  Server-Komponente einen Baustein über einen Sammel-Einstieg, nimmt der Build
  **alle** Browser-Bausteine dahinter in den ersten Code auf, hier alle 43
  Bedienelemente (mit Diagrammen und Formular-Bibliothek) und die ganze Galerie
  samt Markdown-Umwandlung **[gemessen]**. Die Logger-Brücke holt
  `@ks/viewers/logger` statt des Sammel-Einstiegs.
- **(b) Symbole nach Namen** laufen über
  `src/components/shared/icon-by-name.tsx`: Die angebotenen Namen sind fest
  eingebaut, der ganze Satz liegt nur noch in einer nachgeladenen Datei. Ein
  unbekannter Name zeigt das Ersatz-Symbol der Stelle (auf der Übersicht das
  Buch) und meldet sich einmal im Protokoll des Browsers.
- **(c) Der Browser lädt nur die aktive Sprache.** Jede Sprache ist eine eigene
  Datei (53 bis 63 KB, komprimiert rund 20 KB) statt aller fünf im Grundstock
  (zusammen 292 KB, komprimiert 99 KB). Der Server behält alle fünf. Ein
  Besucher mit deutscher Oberfläche lädt eine Datei, jeder andere zwei: die
  eigene und die deutsche, weil 35 Texte nur auf Deutsch vorliegen. Der
  Sprachwechsel zur Laufzeit geht weiter: Der alte Text bleibt stehen, bis das
  neue Wörterbuch da ist; schlägt das Laden fehl, erscheint ein Fehler statt
  einer halben Übersetzung (`packages/i18n/src/woerterbuch.ts`,
  `react/locale-gate.tsx`). Das Embed-Bündel behält alle Sprachen fest
  eingebaut (`packages/embed/src/embed-locale.tsx`).
- **(e) `sideEffects: false`** steht in allen Paketen.
- **Wächter-Tests:** Das Layout holt keine Sammel-Einstiege, der ganze
  Symbolsatz liegt nur in der nachgeladenen Datei
  (`tests/unit/components/shared/icon-by-name.test.tsx`); Browser-Code holt die
  Wörterbücher nicht fest, und der Sprachwechsel zeigt nie einen rohen
  Schlüssel (`tests/unit/i18n/nur-aktive-sprache.test.tsx`).

Nebenbei behoben: Ein in den Einstellungen gewähltes Library-Symbol wurde auf
der Übersicht **nie** gezeigt. Die alte Prüfung erwartete eine Funktion, die
Symbolbibliothek liefert aber Objekte; der ganze Symbolsatz wurde also geladen
und nie benutzt. Jetzt erscheint das gewählte Symbol.

**Nicht gebaut: (d), Assistent „Neue Library" erst beim Öffnen laden.** Die
Kopfleiste (`src/components/top-nav.tsx`) wird gerade in Welle O3 umgebaut und
steht deshalb unverändert auf dem Stand von `master`. Der nachladende Baustein
(`src/components/flows/create-library-wizard-lazy.tsx`) ist vorhanden und wird
im Dialog „Neue Bibliothek erstellen" schon benutzt; in der Kopfleiste sind es
nach O3 zwei Zeilen. Solange das fehlt, liegt der Assistent mit rund 210 KB
(komprimiert 64 KB) im Grundstock **[gemessen]**.

**Welle L3, Punktwolke ruht**

- Im Ruhezustand zeichnet die Wolke **höchstens 15 Bilder je Sekunde** statt
  60. Braucht ein Bild lange, wird die Pause länger: höchstens ein Fünftel der
  Zeit gehört dem Zeichnen, die längste Pause ist eine Sekunde. Der Takt misst
  dafür die Zeichenzeit und merkt zusätzlich, wenn der nächste Bildwechsel
  verspätet kommt (`teppich-ruhe-takt.ts`, `use-teppich-schleife.ts`).
- Mit der Einstellung **„weniger Bewegung"** des Betriebssystems zeichnet die
  Wolke im Ruhezustand gar nicht.
- **In Bewegung bleibt alles wie bisher:** Suche, Flug zu den Belegen,
  Rückflug, Umbau der Ansicht, die Wolke, bis ihre Physik zur Ruhe kommt, und
  das Ziehen zeichnen jedes Bild (`TeppichSzene.lebhaft`). Jede Änderung am
  Stand (neue Daten, andere Größe, andere Sicht) wird sofort gezeichnet.
- Tests: `tests/unit/packages/module-website/teppich-ruhe.test.ts` und
  `teppich-ruhe-takt.test.ts`.

**Was sichtbar anders ist:** Im Ruhezustand schweben die Punkte weiter, das
Bild wird aber nur noch rund 13-mal je Sekunde erneuert statt 60-mal, auf sehr
schwachen Rechnern seltener; wer „weniger Bewegung" eingestellt hat, sieht in
Ruhe ein stehendes Bild.

Abweichung vom Vorschlag in Abschnitt 10: Bei langsamen Bildwechseln schaltet
die Wolke nicht auf ein stehendes Bild um, sie zeichnet nur seltener (bis
einmal je Sekunde). So bleibt das Schweben auf jedem Rechner erhalten.

### Größen nach dem Build **[gemessen]**

Roh / komprimiert in KB.

| Einstieg | vorher | nachher | Unterschied roh |
|---|---|---|---|
| Grundstock (jede Seite) | 3.130 / 960 | **1.213 / 363** | −61 % |
| Anmeldeseite | 3.134 / 961 | 1.216 / 365 | −61 % |
| Galerie und Erkunden `/explore/<slug>` | 3.155 / 970 | 1.238 / 373 | −61 % |
| Archiv `/library` | 3.358 / 1.027 | 1.493 / 446 | −56 % |
| Einstellungen `/settings` | 3.152 / 968 | 1.428 / 428 | −55 % |
| Neue Library `/library/create` | 4.154 / 1.218 | 1.252 / 377 | −70 % |
| Startseite `/` | 4.252 / 1.249 | 2.427 / 755 | −43 % |
| Galerie in der App `/library/gallery` | 3.494 / 1.069 | 3.098 / 946 | −11 % |

Dazu kommt je Besuch das Wörterbuch: eine Datei von rund 60 KB (komprimiert
20 KB) bei deutscher Oberfläche, sonst zwei.

Der Code ist nicht verschwunden, er wird nur dort geladen, wo eine Seite ihn
braucht. Deshalb gewinnen Seiten wenig, die fast alles brauchen (Galerie in der
App), und die Startseite gewinnt weniger als der Grundstock: Sie zeigt
Markdown und lädt dafür weiter die Umwandlung samt `highlight.js` (0,8 MB).

Zwischenstand zum Vergleich: Mit (d) und ohne (c) lag der Grundstock bei
1.293 / 398 KB. Die Sprachen nehmen 292 KB heraus, der Assistent bringt 210 KB
zurück.

### Laufzeit nach dem Build **[gemessen]**

Faktor 6 und langsame Leitung, gleiche Messung wie in Abschnitt 4. Wo zwei
Zahlen stehen, sind es die Grenzen aus zwei oder drei Läufen.

| Seite | erstes Bild vorher → nachher | Rechner blockiert vorher → nachher | letzter Abruf fertig vorher → nachher |
|---|---|---|---|
| Startseite Website (SFSCON) | 11,0 → **6,9–7,6 s** | 3,7 → 1,9–2,2 s | 15,2 → 10,1–10,7 s |
| Übersicht `/` | 11,5 → 7,4 s | 3,9 → 2,2 s | 16,9 → 11,8 s |
| Galerie (SFSCON) | 8,6 → 4,9–5,0 s | 7,0 → 5,2–5,3 s | 17,8 → 17,7 s (siehe unten) |
| Story-Modus (SFSCON) | 8,6 → 4,9–5,5 s | 4,6 → 3,1–3,2 s | 14,1 → 13,4–13,7 s |

- **Fragen anklickbar** auf der Startseite: nach **9,8 bis 10,4 statt 14,9
  Sekunden**; bei schneller Leitung nach 4,5 bis 5,1 statt 6,1 Sekunden. Der
  längste einzelne Rechenblock ist von 2,1 auf 0,4 bis 0,6 Sekunden gefallen.
- **Italienische Oberfläche** (lädt zwei Wörterbücher): erstes Bild nach 7,7,
  Fragen anklickbar nach 11,3 Sekunden (ein Lauf).
- **Punkt (c) ist in der Laufzeit nicht messbar.** Der Zwischenstand ohne (c)
  und mit (d) kam auf 7,2 Sekunden bis zum ersten Bild und 10,2 Sekunden bis
  zum Klick; das liegt in der Streuung der jetzigen Läufe. Die Sprachen sparen
  im Grundstock netto nur rund 80 KB, solange der Assistent wieder darin liegt.
- **Galerie, letzter Abruf:** Dieser Lauf lud 23 Vorschaubilder, der Lauf vor
  dem Umbau keines. Die Zahl ist deshalb nicht vergleichbar; woher der
  Unterschied kommt, ist nicht geklärt **[vermutet]**: andere Daten in der
  Entwicklungsdatenbank.
- Der jeweils erste Lauf von Galerie und Story war deutlich langsamer (erstes
  Bild nach 6,2 und 7,1 Sekunden) und ließ sich nicht wiederholen; er ist als
  Ausreißer nicht in der Tabelle.

### Ruhelast der Punktwolke **[gemessen]**

Startseite fertig geladen, niemand klickt, 10 Sekunden beobachtet, Testpunkte
wie in Abschnitt 4. Die Zahl sagt, wie viel der Zeit der Rechner beschäftigt
ist.

| Punkte | ungebremst vorher → nachher | Faktor 6 vorher → nachher | gezeichnete Bilder in 10 s (Faktor 6) |
|---|---|---|---|
| keine | 4 → 1–4 % | 32 → 11–12 % | 119–132 |
| 600 | 16 → 5–9 % | **99 → 30–33 %** | 121–132 |
| 2.000 | 32 → 10–12 % | **100 → 30 %** | 44 |
| 600, „weniger Bewegung" | nicht gemessen | 8–9 % | 0 |

- Ohne Wolke liegt die Seite bei Faktor 6 bei rund 9 %; das ist der Sockel.
- Vor dem Umbau waren es 600 Bilder in 10 Sekunden, soweit der Rechner
  mitkam.
- **In Bewegung** (Klick auf eine Frage, 600 Punkte, Faktor 6): Der Klick wirkt
  nach 0,16 Sekunden, der Rechner ist in den 10 Sekunden danach zu 58 %
  beschäftigt. Die Wolke zeichnet in dieser Zeit wieder jedes Bild.
- Die erste Fassung des Takts maß nur die Zeichenzeit im Skript und kam bei
  2.000 Punkten auf 58 %. Erst mit der Erkennung verspäteter Bildwechsel hält
  die Grenze.

### Geprüft

- `pnpm build` mit frischem `.next` grün; `pnpm test` allein gelaufen: 991
  Dateien, 7.486 Tests grün; `pnpm lint` ohne Fehler; Typprüfung vollständig
  gegen den Stand davor verglichen, keine neuen Fehler.
- **Startseite mit Fragen:** erscheint, lädt bei deutscher Oberfläche genau ein
  Wörterbuch.
- **Sprachwechsel:** über den Umschalter auf Italienisch (Seite lädt neu) und
  ohne Neuladen auf Französisch; die Texte wechseln, das Wörterbuch wird erst
  dann geholt, kein Fehler im Protokoll.
- **Übersicht der Libraries:** ein gewähltes Symbol erscheint, sonst das
  Buch-Symbol.
- **Markdown mit Code:** Ein Abschnitt mit Code-Block zeigt die Farben
  (Schlüsselwort, Kommentar, Text, Zahl), kein Fehler.
- **Punktwolke:** mit 600 Testpunkten sichtbar, mit und ohne „weniger
  Bewegung".

### Nicht geprüft

- **Maus über einem Punkt** im Browser: Die Probe traf keinen Punkt, weil die
  Leinwand hinter dem Vordergrund liegt. Abgedeckt ist nur die Regel im Test
  (jeder neue Stand wird sofort gezeichnet).
- **Echte Punktwolke:** Die Entwicklungs-Library hat keine; gemessen ist mit
  Testpunkten.
- **Ob das Schweben bei 13 Bildern je Sekunde ruhig aussieht**, ist gerechnet
  (ein Punkt wandert je Bild höchstens rund einen halben Bildpunkt), nicht mit
  dem Auge beurteilt.
- **Embed-Bündel** (`packages/embed`): nicht gebaut und nicht gewogen.
- **Die 30 Sekunden** vom schwachen Rechner bleiben unbelegt (Welle L0);
  wenig Grafikspeicher lässt sich nicht nachstellen.

### Was als Nächstes naheliegt

- **(d) nachziehen**, sobald Welle O3 die Kopfleiste freigibt: 210 KB weniger
  im Grundstock.
- **`highlight.js` verkleinern oder erst bei Code-Blöcken laden.** Es ist mit
  0,8 MB der größte Rest auf jeder Seite, die Markdown zeigt, also auch auf der
  Startseite. Mit dem Standardsatz der gängigen Sprachen statt aller 190 wäre
  es rund ein Drittel so groß **[vermutet]**; seltene Sprachen blieben lesbar,
  aber ohne Farben.
- **Einstellungs-Seiten:** 22 Seiten unter `src/app/settings` sind
  Server-Komponenten und holen `@ks/ui` über den Sammel-Einstieg. Sie laden
  deshalb weiter alle Bedienelemente; derselbe Eingriff wie im Layout behebt es.
- **Die 35 Texte übersetzen, die nur auf Deutsch vorliegen,** und das mit einem
  Test absichern. Dann braucht keine Sprache mehr das deutsche Wörterbuch als
  Rückfall.
- Danach Welle L2 (Bilder) wie in Abschnitt 10.

### Nach L6 (gemessen, 07.12.2026)

Welle L6 „Server-Code aus dem Browser-Bündel" ist gebaut. Gemessen wie oben:
`pnpm build` mit frischem `.next`, einmal auf `master` (Stand nach #592,
L1 (d) schon enthalten) und einmal auf dem Zweig der Welle. „Treiber-Dateien"
sind Browser-Dateien, in denen das Kennzeichen eines Treibers steht (eine
Zeichenkette aus dem Code des Pakets, die auch der verkleinerte Build behält;
Liste in `tests/unit/schale/schale-gewicht.ts`).

**Was gebaut wurde**

- **Speicher-Fabrik geteilt.** `src/lib/storage/storage-factory.ts` lädt keinen
  Treiber mehr, auch nicht per `import()`. Die Treiber (Dateisystem, WebDAV,
  OneDrive-Zugangsdaten aus der Datenbank, Inbox mit Medienablage) stehen in
  `storage-factory-server.ts`; Server-Code holt die Fabrik über
  `getServerStorageFactory()`. Im Browser arbeitet sie wie bisher über die
  HTTP-Stellvertreter.
- **`server-only`** an 181 Dateien: alle Repositories, `src/lib/db` (außer
  `datenort.ts`, das ohne Treiber ist und von der Anmelde-Schicht im Browser
  gebraucht wird, und dem Schema, das `drizzle-kit` außerhalb von Next lädt),
  `src/lib/verbindung`, `src/lib/storage-connections` (außer `errors.ts`),
  `mongodb-service`, `LibraryService`, Speicher-Treiber und Medienablagen.
  Ein Probe-Build mit `server-only` an einem Treiber, den Browser-Code
  erreicht, brach ab; die Sperre wirkt also.
- **Skripte:** `tsconfig.json` lässt `server-only` auf die leere Fassung zeigen.
  So laufen `pnpm tsx scripts/…` weiter; Next prüft den Import beim Bauen
  trotzdem (im Probe-Build belegt).
- **`next.config.js`:** Die Ausnahmen für `mongodb`,
  `mongodb-client-encryption`, `postgres`, PGlite, die Drizzle-Treiber und
  `node:`-Module sind gestrichen. Der Build ist ohne sie grün. Die leeren
  Node-Bordmittel (`fs`, `net`, `crypto` …) bleiben; sie halten
  Ersatz-Pakete aus dem Browser fern und hängen nicht an den Treibern.
- **Gewichts-Test (R4):** `tests/unit/schale/schale-gewicht.test.ts` liest nach
  dem Build den Grundstock aus `.next/app-build-manifest.json` (Eintrag
  `/layout`) und schlägt über **1.060 KB** an: gemessen 1.006 bis 1.010 KB, dazu
  5 % Luft. Das fängt eine neue Abhängigkeit mittlerer Größe oder einen
  Sammel-Einstieg im Layout, nicht aber kleine Änderungen. Derselbe Test prüft
  R1: keine Browser-Datei mit Treiber-Kennzeichen. Ohne Build überspringt er
  laut (Grund im Namen des Tests, Warnung im Protokoll).

**Größen** **[gemessen]**, roh / komprimiert in KB

| | `master` | nach L6 |
|---|---|---|
| Grundstock (jede Seite, 25 Dateien) | 1.010 / 305 | **1.006 / 304** |
| Startseite `/` | 2.325 / 725 | 2.321 / 723 |
| Galerie und Erkunden `/explore/<slug>` | 1.040 / 316 | 1.035 / 315 |
| Archiv `/library` | 1.347 / 403 | 1.342 / 401 |
| Galerie in der App `/library/gallery` | 2.999 / 917 | 2.994 / 915 |
| alle Browser-Dateien | 483 Dateien, 9.670 | 466 Dateien, 8.527 |
| davon mit Treiber-Code | **4 Dateien, 500** | **keine** |

Die vier Treiber-Dateien auf `master`: Azure-Speicher (119 und 237 KB),
WebDAV (101 KB), Drizzle (43 KB). Dazu kamen Datenbank-Dienste und
Repositories des eigenen Codes; zusammen ist das Browser-Bündel um 1,1 MB
leichter. MongoDB, postgres.js und PGlite lagen dank der Ausnahmen in
`next.config.js` nie im Bündel.

Wie Abschnitt 10 erwartet: **kein Laufzeitgewinn.** Der Grundstock bleibt
gleich (4 KB weniger, das ist die Fabrik ohne ihre Nachlade-Stellen). Der
Gewinn ist, dass H2 eine dritte Umsetzung „über die Web-Instanz" hinzufügen
kann, ohne dass Datenbank-Code im Browser landet: Der Build bricht dann ab.

**Geprüft:** `pnpm build` grün; `pnpm lint` ohne Fehler; Typprüfung gegen
`master` verglichen, keine neuen Fehler; `pnpm test` allein gelaufen (Zahl im
Hand-off der Welle). Gegen den Build von `master` schlägt der Treiber-Teil des
Gewichts-Tests an, gegen den Build der Welle nicht.

**Nicht geprüft:** Die Seiten im Browser (nur Build und Tests; das Verhalten
der Fabrik halten die Tests der Provider-Auswahl fest), die Desktop-App und
das Embed-Bündel. Die Sonderregel für Node-Bordmittel bleibt ungemessen.
