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
> **Nachtrag 07.12.2026:** Welle L1 ist gebaut. Der Grundstock ist von 3,1 auf
> 1,3 MB gefallen; Ergebnis und neue Messwerte stehen in Abschnitt 13. Die
> Abschnitte 1 bis 12 beschreiben den Stand **vor** Welle L1.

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
| **R1. Treiber-Code erreicht nie den Browser.** Datenbank-, Speicher- und Medien-Treiber liegen nur auf dem Server. | **Verletzt** **[gemessen]**. Die Speicher-Fabrik (`src/lib/storage/storage-factory.ts:802-870`) lädt Treiber per `import()` und liegt selbst im Browser-Code (`src/contexts/storage-context.tsx:35`). Der Build erzeugt deshalb Browser-Dateien mit Azure-Speicher (356 KB), WebDAV (101 KB), Drizzle und den Datenbank-Diensten; `next.config.js` muss `mongodb`, `postgres` und `pglite` eigens ausklammern. Im normalen Betrieb holt der Browser sie nicht, aber nur eine Zeile trennt ihn davon. Das Paket `server-only`, das so etwas beim Build abfängt, wird nirgends benutzt. |
| **R2. Was nur eine Betriebsart braucht, lädt nur sie.** | **Verletzt** **[Code]**. Clerk ist auch ohne Anmeldung im Bündel; der OneDrive-Anbieter (2.272 Zeilen) ist fest im Speicher-Kontext jeder Seite; das Auftrags-Panel läuft überall. |
| **R3. Die Betriebsart entscheidet der Server, nicht der Browser nach dem Laden.** | Teilweise. `KS_DB_MODE` wird nur in `src/lib/db/` ausgewertet (Leitplanke des Zielbilds, eingehalten). Im Browser hängen aber Sprache, Anmeldung und Library-Auswahl an Abrufen nach dem Laden. |
| **R4. Die Schale hat ein Gewicht, das geprüft wird.** Ein Test liest nach dem Build die Größe des Grundstocks und schlägt bei Überschreitung an, so wie `paket-schnitt.test.ts` die Paketgrenze prüft. | Fehlt. |
| **R5. Die Schale holt nichts über Sammel-Einstiege.** | Verletzt (Abschnitt 7). |
| **R6. Der Start der Datenbank liegt nie vor dem ersten Bild.** Fenster zuerst, Datenbank danach, Datenbank auf dem Gerät im eigenen Thread. | Verletzt in der Desktop-App (Abschnitt 8). |

## 10. Vorschlag in Wellen

Kleinste wirksame Schritte zuerst. Gewinn-Zahlen sind aus der Karte
abgeleitet, nicht nachgemessen.

| Welle | Inhalt | erwarteter Gewinn | Risiko |
|---|---|---|---|
| **L0 Messen am echten Gerät** | Auf einem der schwachen Rechner die Startseite einmal mit der Aufzeichnung des Browsers laden; für die Desktop-App `main.log` einsammeln. | Belegt die 30 Sekunden oder schließt sie aus. | keines |
| **L1 Grundstock entrümpeln** (gebaut, Abschnitt 13) | (a) Brücke holt ihre Funktion nicht mehr über den Sammel-Einstieg; Markdown-Umwandlung und `highlight.js` laden erst, wenn Markdown gezeigt wird. (b) Symbole einzeln statt als ganzer Satz. (c) Nur die aktive Sprache laden. (d) Assistent „Neue Library" erst beim Öffnen laden. (e) `sideEffects: false` in den übrigen Paketen. | Grundstock von 3,1 auf etwa 1,8 MB; Startseite zusätzlich minus 1 MB. Bei Faktor 6 geschätzt 3 bis 5 Sekunden früher. | gering; (c) braucht Sorgfalt beim Sprachwechsel |
| **L2 Bilder passend ausliefern** | Beim Veröffentlichen kleinere Fassungen erzeugen (Kopfbild, Abschnittsbild, Karte); Karten ohne Vorschaubild bekommen eine kleine Fassung statt des Originals; gezeigte Größe an Next melden; Bildpfade in den Speicher beim Veröffentlichen in öffentliche Adressen umsetzen oder laut melden; Bestand einmal nachziehen. | Website-Seite von 11 auf etwa 3 MB; Speicherbedarf der Bilder von 72 auf wenige MB; Kopfbild für alle Besucher sichtbar. | gering bis mittel (Nachziehen im Bestand) |
| **L3 Punktwolke ruht** | Im Ruhezustand nicht neu zeichnen oder nur wenige Male je Sekunde; bei langsamen Bildwechseln auf ein stehendes Bild umschalten; Wunsch „weniger Bewegung" des Betriebssystems achten. | Rechner im Ruhezustand frei statt zu 99 % belegt. | gering; das „Schweben" wird ruhiger, Owner-Entscheid |
| **L4 Seite kommt fertig vom Server** | Sprache schon auf dem Server festlegen (Cookie und Browser-Sprache werden dort bereits gelesen), `LocaleGate` entfällt; Inhalt der Website-Landingpage auf dem Server holen und als fertige Seite schicken; Fragen und beliebte Fragen gleich mitgeben. | Erstes Bild nach dem ersten Abruf: bei Faktor 6 und langsamer Leitung geschätzt 1 bis 2 statt 11 Sekunden. Kette aus Befund 2 entfällt. | mittel; berührt den Vertrag `website-landingpage` und die Paketgrenze von `@ks/module-website` |
| **L5 Schale teilen** | Öffentliche Seiten bekommen eine schlanke Schale ohne Speicher-Kontext, Auftrags-Panel und Navigation der App; Anmelde-Dienst blockiert Besucher nicht mehr; keine Dauerverbindung ohne Anmeldung. | Grundstock öffentlicher Seiten geschätzt unter 1 MB; ein Abruf weniger in der Kette. | mittel |
| **L6 Server-Code aus dem Browser-Bündel** | Speicher-Fabrik in Browser- und Server-Teil trennen, `server-only` an Treibern und Repositories, Sonderregeln in `next.config.js` streichen, Gewichts-Test (R4). | Kein Laufzeitgewinn heute; verhindert, dass die zweite Datenbank im Browser landet. | mittel; gehört in den laufenden Umbau |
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

## 13. Nachtrag: Welle L1 gebaut (07.12.2026)

### Was gebaut wurde

- **Das Layout holt seine Bausteine über Unterpfade statt über
  Sammel-Einstiege** (`@ks/ui/tooltip`, `@ks/ui/toaster`,
  `@ks/module-explorer/viewer`). Das war der größte Hebel und ist die genauere
  Fassung von Befund 1: Das Layout ist eine Server-Komponente. Holt eine
  Server-Komponente einen Baustein über einen Sammel-Einstieg, nimmt der Build
  **alle** Browser-Bausteine dahinter in den ersten Code auf, hier alle 43
  Bedienelemente (mit Diagrammen und Formular-Bibliothek) und die ganze Galerie
  samt Markdown-Umwandlung **[gemessen]**.
- **Die Logger-Brücke** holt `@ks/viewers/logger` statt des Sammel-Einstiegs.
- **Symbole nach Namen** laufen über `src/components/shared/icon-by-name.tsx`:
  Die angebotenen Namen sind fest eingebaut, der ganze Satz liegt nur noch in
  einer nachgeladenen Datei.
- **Der Assistent „Neue Library"** wird in Navigation und Library-Umschalter
  erst beim Öffnen geladen (`create-library-wizard-lazy.tsx`).
- **`sideEffects: false`** steht jetzt in allen Paketen.
- **Wächter-Test** (`tests/unit/components/shared/icon-by-name.test.tsx`): Das
  Layout holt keine Sammel-Einstiege, der ganze Symbolsatz liegt nur in der
  nachgeladenen Datei.

Nebenbei behoben: Ein in den Einstellungen gewähltes Library-Symbol wurde auf
der Übersicht **nie** gezeigt. Die alte Prüfung erwartete eine Funktion, die
Symbolbibliothek liefert aber Objekte; der ganze Symbolsatz wurde also geladen
und nie benutzt. Jetzt erscheint das gewählte Symbol.

### Zurückgestellt: nur die aktive Sprache laden

Punkt (c) der Welle ist **nicht** gebaut. Die Wörterbücher werden auf dem
Server und im Browser über dieselbe Funktion gelesen, und zwar ohne Wartezeit.
Lädt der Browser nur eine Sprache nach, braucht er vor dem ersten Bild einen
Warteschritt, und genau dieser Schritt wird in Welle L4 neu gebaut (die Sprache
steht dann schon auf dem Server fest). Beides in einem Zug zu bauen vermeidet
doppelte Arbeit. Es geht um rund 230 KB.

### Größen nach dem Build **[gemessen]**

| Einstieg | vorher (roh / komprimiert) | nachher | Unterschied roh |
|---|---|---|---|
| Grundstock (jede Seite) | 3.130 / 960 KB | **1.293 / 398 KB** | −59 % |
| Anmeldeseite | 3.134 / 961 KB | 1.296 / 400 KB | −59 % |
| Galerie und Erkunden `/explore/<slug>` | 3.155 / 970 KB | 1.315 / 407 KB | −58 % |
| Archiv `/library` | 3.358 / 1.027 KB | 1.616 / 490 KB | −52 % |
| Einstellungen `/settings` | 3.152 / 968 KB | 1.711 / 522 KB | −46 % |
| Neue Library `/library/create` | 4.154 / 1.218 KB | 1.417 / 432 KB | −66 % |
| Startseite `/` | 4.252 / 1.249 KB | 2.602 / 816 KB | −39 % |
| Galerie in der App `/library/gallery` | 3.494 / 1.069 KB | 3.275 / 1.008 KB | −6 % |

Der Code ist nicht verschwunden, er wird nur dort geladen, wo eine Seite ihn
braucht. Deshalb gewinnen Seiten wenig, die fast alles brauchen (Galerie in der
App), und die Startseite gewinnt weniger als der Grundstock: Sie zeigt
Markdown und lädt dafür weiter die Umwandlung samt `highlight.js` (0,8 MB).

### Laufzeit nach dem Build **[gemessen]**

Faktor 6 und langsame Leitung, gleiche Messung wie in Abschnitt 4:

| Seite | erstes Bild vorher → nachher | Rechner blockiert vorher → nachher | letzter Abruf fertig vorher → nachher |
|---|---|---|---|
| Startseite Website (SFSCON) | 11,0 → **7,2 s** | 3,7 → 1,7 s | 15,2 → 10,4 s |
| Übersicht `/` | 11,5 → 7,8 s | 3,9 → 2,0 s | 16,9 → 12,1 s |
| Galerie (SFSCON) | 8,6 → 4,8 s | 7,0 → 4,9 s | 17,8 → 12,9 s |
| Story-Modus (SFSCON) | 8,6 → 4,9 s | 4,6 → 3,5 s | 14,1 → 13,7 s |

Auf der Startseite sind die Fragen jetzt nach **10,2 statt 14,9 Sekunden**
anklickbar (bei schneller Leitung nach 4,3 statt 6,1 Sekunden). Der längste
einzelne Rechenblock ist von 2,1 auf 0,5 Sekunden gefallen.

### Geprüft

`pnpm build` grün, `pnpm test` grün (7.464 Tests), `pnpm lint` ohne Fehler,
Typprüfung ohne neue Fehler. Im Browser: Übersicht lädt ohne Fehler, ein
gewähltes Symbol erscheint, der Dialog „Neue Bibliothek erstellen" öffnet sich
und lädt seinen Code erst dann.

### Was als Nächstes naheliegt

- **`highlight.js` verkleinern oder erst bei Code-Blöcken laden.** Es ist mit
  0,8 MB der größte Rest auf jeder Seite, die Markdown zeigt, also auch auf der
  Startseite. Mit dem Standardsatz der gängigen Sprachen statt aller 190 wäre
  es rund ein Drittel so groß **[vermutet]**; seltene Sprachen blieben lesbar,
  aber ohne Farben.
- **Einstellungs-Seiten:** 22 Seiten unter `src/app/settings` sind
  Server-Komponenten und holen `@ks/ui` über den Sammel-Einstieg. Sie laden
  deshalb weiter alle Bedienelemente; derselbe Eingriff wie im Layout behebt es.
- Danach die Wellen L2 (Bilder) und L3 (Punktwolke) wie in Abschnitt 10.
