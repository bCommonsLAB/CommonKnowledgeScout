---
name: unser-wissen
overview: "Eine Übersicht über das gemeinsame Wissen ersetzt das technische Auftrags-Panel. Im Vordergrund steht, wie viel Wissen für alle zugänglich ist (Dokumente und ein grober Textumfang), was es bewirkt und was gerade dazukommt. Was eine Person noch selbst tun muss, steht je Library dabei. Der Rechenaufwand steht im Kleingedruckten. Ein Anzeiger in der Kopfleiste ist auf jeder Seite sichtbar. Sechs Wellen W1–W6, das alte Panel fällt erst am Schluss weg."
vorhaben: []
status: geplant
todos:
  - id: w1-zahlen
    content: "W1 Zahlen je Library: reine Rechnung (Textumfang, Stufen, Zustand, Restzeit), Lese-Abfragen über Repositories, eine Route für die Seite und eine billige für den Anzeiger. Keine Oberfläche."
    status: pending
  - id: w2-wachstum
    content: "W2 Wachstum festhalten: der monatliche Schnappschuss merkt je Library die Zahl der veröffentlichten Dokumente und der Textbausteine. Früh bauen, weil jeder Monat ohne Schnappschuss in der Linie fehlt."
    status: pending
  - id: w3-seite
    content: "W3 Seite „Unser Wissen“: Kopf mit Dokumenten und Textumfang, „Was das Wissen bewirkt“, eine Karte je Library mit Stufen, Kleingedrucktes mit Rechenaufwand."
    status: pending
  - id: w4-anzeiger
    content: "W4 Anzeiger in der Kopfleiste mit Schnellansicht, auf jeder Seite, auch in der Galerie."
    status: pending
  - id: w5-handeln
    content: "W5 „Wartet auf dich“ und „Braucht deine Hilfe“: Freigeben, erneut versuchen, technische Details hinter einem Verweis."
    status: pending
  - id: w6-panel-ausbauen
    content: "W6 Altes Auftrags-Panel ausbauen; vorher das Auffrischen der Dateiliste in einen eigenen Baustein verlegen."
    status: pending
---

# „Unser Wissen“: Übersicht über das gemeinsame Wissen statt Auftrags-Panel

> Anlass (Owner, 20.11.2026): Das Auftrags-Panel ist nur im Archiv sichtbar
> und spricht die Sprache der Technik. Gewünscht ist eine Übersicht über alle
> Libraries, in denen eine Person mitwirkt. Drei Entwürfe sind in Figma
> entstanden; der Owner hat den dritten gewählt: Die **Größe des Wissens**
> steht vorn, nicht der Preis.
>
> Entwurf: Figma-Datei „Klimamaßnahmen – Bürgeransicht (Fokus)“ (Team
> bCommonsLab), Seite „Nutzung (Entwurf)“, Variante C „Gemeinsames Wissen“.
> Der Entwurf zeigt im Kopf noch Wörter und Aufnahmestunden. **Maßgeblich ist
> dieser Plan** (Owner 20.11.2026): Zahl der Dokumente und ein grober
> Textumfang, sonst nichts. Die Schnellansicht zu Variante C ist noch nicht
> gezeichnet.
>
> Stand 06.12.2026: nichts gebaut. Vorarbeit, die schon liegt: gerechte
> Platzvergabe je Library (#466) und der Verbrauch der Erschließung
> ([`verbrauch-der-erschliessung`](verbrauch-der-erschliessung.plan.md), K0–K7).

## 1. Ausgangslage

### 1.1 Was heute da ist

| Was | Wo | Befund |
|---|---|---|
| Auftrags-Panel | `src/components/shared/job-monitor-panel.tsx` (1.196 Zeilen), eingehängt in `src/components/layouts/app-layout.tsx` | Zeigt nur die **eigenen** Aufträge (alle Abfragen laufen über `userEmail`), in Wörtern wie Batch, Worker, Status. In der Galerie und unter `/explore/` fehlt der Griff zum Öffnen. |
| Nebenaufgabe des Panels | dieselbe Datei, Zeilen um 271, 310, 614 | Das Panel hört auf den Ereignisstrom `/api/external/jobs/stream` und löst `library_refresh` aus. Daran hängt, dass sich Dateiliste und Vorschau nach einem fertigen Lauf selbst auffrischen. **Wer das Panel ausbaut, muss diese Aufgabe erhalten** (W6). |
| Gerechte Platzvergabe | `src/lib/external-jobs/fair-share.ts`, `src/lib/repositories/external-jobs-fair-share-queries.ts` | Ein freier Platz geht an die Library mit den wenigsten laufenden Aufträgen. Die Plätze gelten für den ganzen Worker-Pool (`JOBS_WORKER_CONCURRENCY`, ohne Angabe 3). |
| Verbrauch | Seite `src/app/library/verbrauch/page.tsx` und `/explore/<slug>/verbrauch`, Bausteine `src/components/library/verbrauch/*`, Rechnung `src/lib/verbrauch/*` | Kosten je Auftrag und Schritt stehen in `erschliessung_verbrauch__<libraryId>`, mit beiden Datenbank-Umsetzungen. Die frühere Lücke „Aufträge speichern keine Kosten“ ist geschlossen. |
| Bestand zählen | `src/lib/repositories/bestand-zaehlen.ts` | `zaehleTwinBestand(libraryId)` liefert je Quelle, ob ein Transkript und wie viele Transformationen da sind; `leseIngestierteFileIds` die Quellen im Index. |
| Textbausteine zählen | `src/lib/repositories/doc-meta-repo.ts` | `sumChunkCounts(libraryKey, filter)` liefert in einer Abfrage die Zahl der Dokumente und die Summe ihrer Textbausteine. |
| Veröffentlicht oder Entwurf | `src/lib/repositories/chunk-publication-status.ts` | `publicationStatusAus`: nur `docMetaJson.publication.status === 'draft'` ist ein Entwurf, alles andere ist sichtbar. |
| Monatlicher Schnappschuss | `src/lib/repositories/speicher-schnappschuss-repo.ts` (Welle K6) | Misst je Library und Monat den belegten Platz. Die Zahl der veröffentlichten Dokumente steht dort nicht. |

### 1.2 Was fehlt

- Aufträge einer Library **über alle Mitwirkenden**, nicht nur die eigenen.
  Der Sammlung `external_jobs` fehlt dafür ein Index auf `libraryId` und
  `status`; alle heutigen Indizes beginnen mit `userEmail` oder `status`.
- Eine Schätzung, wie lange es noch dauert.
- Die Stufen eines Dokuments aus einem Guss gezählt.
- Ein Verlauf über die Monate: Der Index kennt nur `upsertedAt`, und das
  springt bei jedem erneuten Einlesen auf heute. Einen Verlauf gibt es erst,
  wenn er festgehalten wird (W2).
- Die Seite und der Anzeiger selbst.

## 2. Zielbild

### 2.1 Was die Person sieht

**Seite „Unser Wissen“**, von oben nach unten:

1. **Kopf.** Eine große Zahl: so viele Dokumente sind für alle zugänglich.
   Darunter der Textumfang in einem Satz („rund 12.000 Seiten Text, so viel
   wie etwa 40 dicke Bücher“), eine Linie über das Wachstum der letzten
   Monate und der Satz „N weitere sind auf dem Weg“.
2. **Was das Wissen bewirkt.** Drei Kacheln: Fragen beantwortet, so oft
   wurden Dokumente zitiert, so viele Menschen haben beigetragen.
3. **Eine Karte je Library.** Oben der Zustand in einem Wort mit Zeichen,
   darunter ein Balken mit den vier Stufen, darunter höchstens drei Zeilen zu
   dem, was gerade läuft oder auf die Person wartet.
4. **Kleingedrucktes** je Karte, zugeklappt: Rechenaufwand dieses Monats mit
   Verweis auf die Verbrauchsseite, und „Technische Details“.

**Anzeiger in der Kopfleiste**, auf jeder Seite: ruhig, wenn nichts läuft;
eine Zahl, wenn etwas in Arbeit ist; ein Punkt, wenn etwas auf die Person
wartet. Ein Klick öffnet die Schnellansicht mit einer Zeile je Library und
dem Weg zur Seite.

### 2.2 Zustand einer Library

Genau einer, in dieser Rangfolge (der erste zutreffende gilt):

| Zustand | Wann | Zeichen |
|---|---|---|
| braucht deine Hilfe | mindestens ein Dokument ist gescheitert oder hängt | Warnzeichen |
| wartet auf dich | nichts gescheitert, aber Entwürfe warten auf Freigabe | Hand |
| in Arbeit | Dokumente werden bearbeitet oder warten auf einen freien Platz | laufendes Zeichen |
| alles erledigt | nichts davon | grüner Haken |
| nicht lesbar | die Zahlen dieser Library ließen sich nicht lesen | graues Zeichen, mit Grund |

Der Zustand wird nie nur über die Farbe gezeigt, immer mit Zeichen und Wort.

### 2.3 Die vier Stufen

| Stufe | Bedeutung | Woran die Datenbank sie erkennt |
|---|---|---|
| Original | die Quelle ist bekannt | es gibt einen Twin zur Quelle |
| Abgeschrieben | der Inhalt liegt als Text vor | Twin mit `artifacts.transcript` |
| Aufbereitet | der Text ist in die Form der Library gebracht | Twin mit mindestens einer `artifacts.transformation` |
| Veröffentlicht | für alle zugänglich | Dokument im Index, Status nicht `draft` |

Ein Dokument im Index mit Status `draft` ist aufbereitet und wartet auf die
Freigabe. Der Schlüssel im Index (`fileId`) ist die Kennung der Quelle am
Twin (`sourceId`).

Dateien, die noch nie angefasst wurden, kennt die Datenbank nicht. Die Seite
fragt den Speicher nicht ab (Regel 7); die Stufe „Original“ zählt deshalb,
was erschlossen oder in Arbeit ist. Das steht so auf der Seite.

### 2.4 Wörter

| In der Technik | Auf der Seite |
|---|---|
| Job, Auftrag, Batch | kommt nicht vor; gezählt werden Dokumente |
| `queued` | wartet auf einen freien Platz |
| `running` | wird gerade bearbeitet |
| `failed`, hängt | braucht deine Hilfe |
| `draft` | wartet auf deine Freigabe |
| Chunks | Textbausteine (nur im Kleingedruckten) |
| Kosten | Rechenaufwand |
| Worker, Pool, Slot | nur unter „Technische Details“ |

## 3. Regeln

1. **Wissen vorn, Aufwand im Kleingedruckten.** Kein Geldbetrag im Kopf, in
   den Kacheln oder im Anzeiger.
2. **Keine Technik-Wörter** im sichtbaren Text (Tabelle 2.4). Ausnahme ist
   der Bereich „Technische Details“.
3. **Menschen als Zahl.** Die Seite nennt keine Namen und keine Adressen von
   Mitwirkenden, bis der Owner O1 entscheidet. Adressen verlassen den Server
   nicht.
4. **Eine fehlende Zahl ist keine Null.** Lässt sich eine Zahl nicht lesen
   oder nicht rechnen, steht der Grund da („nicht bekannt“, „noch nicht
   abschätzbar“, „seit März gemessen“). Eine Library, deren Zahlen nicht
   lesbar sind, bleibt als Karte mit dem Grund stehen; sie fällt nicht aus
   der Liste und reißt die Seite nicht mit. In der Summe des Kopfes steht
   dann „ohne N Libraries, die gerade nicht lesbar sind“.
5. **Der Textumfang ist „rund“.** Rechnung in 4.2, Rundung fest, nie eine
   genaue Zahl vortäuschen.
6. **Lesen nur über Repositories.** Kein direkter Datenbank-Zugriff in
   Routen oder Bausteinen (`tests/unit/repositories/mongo-naht.test.ts`).
   Hat eine Domäne beide Umsetzungen, bekommt eine neue Abfrage beide und
   einen Vertragstest. Liegt die Domäne noch allein in MongoDB, wird die
   Abfrage in der Liste der Welle eingetragen, die die Domäne umzieht
   (Abschnitt 4.5).
7. **Die Seite kennt den Speicher nicht.** Alle Zahlen kommen aus der
   Datenbank; kein Zugriff auf Dateien, keine Frage nach dem Speichertyp.
8. **Wer was sieht.** Eine Person sieht nur Libraries, die ihr gehören oder
   in denen sie Mitglied ist. Geprüft wird auf dem Server, je Library.
   Vorschlag bis zum Entscheid O4: Wer nur liest, sieht die Wissens-Zahlen
   und die Stufen, aber weder „wartet auf dich“ noch das Kleingedruckte.
9. **Der Anzeiger ist billig.** Er liest nur die Aufträge, nie den Bestand,
   und fragt selten nach, wenn nichts läuft.
10. **Handwerk.** Dateien höchstens 200 Zeilen; Knöpfe brechen nicht um
    (bei Platzmangel nur das Zeichen, der Text im Tooltip); Texte über
    `@ks/i18n` in einer eigenen Schlüsselgruppe; keine Namen von Libraries
    oder Personen in Code, Tests und Doku.

## 4. Woher jede Zahl kommt

### 4.1 Übersicht

| Zahl | Quelle | Baustein | Domäne |
|---|---|---|---|
| Dokumente für alle | Index, Status nicht `draft` | `sumChunkCounts` mit Filter (liefert Dokumente und Textbausteine zugleich) | Index |
| Textumfang | Summe der Textbausteine | Rechnung 4.2 | rein |
| wartet auf deine Freigabe | Index, Status `draft` | `sumChunkCounts` mit Filter | Index |
| Original, Abgeschrieben, Aufbereitet | Twins | `zaehleTwinBestand` | Twins |
| in Arbeit, wartet auf Platz, braucht Hilfe | `external_jobs` je Library über alle Mitwirkenden, im eigenen Worker-Pool | **neu** | Aufträge |
| auf dem Weg | verschiedene Quellen (`correlation.source.itemId`) unter den wartenden und laufenden Aufträgen | **neu** | Aufträge |
| Restzeit | Dauer abgeschlossener Aufträge je Art | **neu**, Rechnung 4.3 | Aufträge |
| Menschen, die beigetragen haben | verschiedene `userEmail` an den Aufträgen einer Library; nur die Zahl verlässt den Server | **neu** | Aufträge |
| Fragen beantwortet | Fragen-Log, gleiche Auswahl wie die Verbrauchsseite (`status: 'ok'`, ohne Themenübersicht) | **neu**, neben `src/lib/db/queries-verbrauch.ts` | Fragen |
| so oft zitiert | `references` an den Antworten | **neu**; Zählweise ist O3 | Fragen |
| Wachstum je Monat | monatlicher Schnappschuss | W2 | Schnappschuss |
| Rechenaufwand | `erschliessung_verbrauch__<libraryId>` und Fragen-Log | vorhanden: `verbrauchAuswerten`, `monatsGrenzen` | Verbrauch |

### 4.2 Textumfang (Owner 20.11.2026)

```
Zeichen  = Textbausteine × (chunkSize − chunkOverlap)
Seiten   = Zeichen ÷ 1.800
Bücher   = Seiten ÷ 300
```

`chunkSize` und `chunkOverlap` kommen aus der Einstellung der Library; ohne
eigene Einstellung gelten die Vorgaben aus `src/lib/chat/config.ts` (1.000
und 200, also 800 Zeichen je Baustein). Beispiel: 27.600 Bausteine ergeben
rund 12.000 Seiten, so viel wie etwa 40 dicke Bücher.

Warum nur „rund“: Ein Baustein trägt vorn Angaben zum Dokument, und an
manchen hängt das Transkript der Quelle. Die genaue Zählung
(`src/lib/repositories/textumfang-zaehlen.ts`) liest jeden Baustein und
braucht bis zu einer Minute je Library; für eine Seite ist das zu teuer.

Rundung: Seiten auf zwei geltende Stellen (12.267 → „rund 12.000“). Die
Bücher werden aus den **gerundeten** Seiten gerechnet und ebenso gerundet
(12.000 ÷ 300 = 40), damit beide Zahlen zueinander passen. Unter zwei
Büchern steht „etwa ein dickes Buch“, unter 150 Seiten entfällt der
Vergleich.

### 4.3 Restzeit

```
Dauer je Art   = mittlerer Wert (Median) der letzten abgeschlossenen
                 Aufträge dieser Art in dieser Library
Arbeit         = Summe über alle wartenden Aufträge: Dauer ihrer Art
Plätze         = Plätze des Pools ÷ Libraries, die gerade etwas warten haben
Restzeit       = Arbeit ÷ Plätze
```

Die Platzvergabe ist gerecht je Library; darum teilt die Rechnung die Plätze
durch die Zahl der Libraries mit Wartendem. Angezeigt wird grob: „etwa
20 Minuten“, „etwa 3 Stunden“, „bis morgen“. Gibt es von einer Art weniger
als fünf abgeschlossene Aufträge, steht „noch nicht abschätzbar“.

### 4.4 Was der Anzeiger liest

Nur die Zähler der Aufträge über alle Libraries der Person, in einer
Abfrage. Kein Bestand, kein Index, keine Fragen. Abstand der Nachfragen:
kurz, solange etwas läuft; lang, wenn alles ruht. Der Punkt „wartet auf
dich“ im Anzeiger braucht die Zahl der Entwürfe; die kommt aus der Antwort
der Seite, sobald sie einmal geladen wurde, und wird nicht für den Anzeiger
allein gezählt. Ob das genügt, zeigt W4; sonst bekommt der Anzeiger eine
eigene, seltene Abfrage.

### 4.5 Datenbank-Umsetzungen (ADR 0013, ADR 0015)

| Domäne | Stand | Folge für diesen Plan |
|---|---|---|
| Verbrauch der Erschließung, Libraries | beide Umsetzungen | nur lesen, nichts Neues |
| Fragen-Log | MongoDB, Umzug mit Welle P3 | neue Zähl-Abfragen in die Liste von P3 |
| Aufträge | MongoDB, Umzug mit Welle P4 | neue Abfragen und der neue Index in die Liste von P4 |
| Twins | MongoDB, Umzug mit Welle P5 | nur vorhandene Bausteine |
| Index | MongoDB, Umzug mit Welle P6 | nur vorhandene Bausteine |
| Mitglieder und Zugänge | nur MongoDB (`verlangeMongoDb`) | Libraries einer Person über `LibraryService`; die Desktop-App ohne geteilten Zugang zeigt nur eigene Libraries |

Die Wellen P3–P6 stehen im Plan
[`library-lebenszyklus`](library-lebenszyklus.plan.md), Abschnitt 11. Wird
dieser Plan nach einer dieser Wellen gebaut, bekommt die betroffene Abfrage
gleich beide Umsetzungen und einen Vertragstest.

## 5. Wellen

Jede Welle ist eine PR. Vor dem Merge: ganze Testsuite, Lint, Typprüfung
gegen den Stand davor, `pnpm build` lokal, `bash scripts/welle-pre-merge-check.sh`.

### W1 · Zahlen je Library (keine Oberfläche)

- Reine Rechnung unter `src/lib/wissen/`: Textumfang, Stufen aus den
  Bestandszeilen, Zustand nach 2.2, Restzeit nach 4.3. Mit Unit-Tests,
  darunter die Grenzfälle der Rundung und „zu wenig Daten“.
- Lese-Abfragen in `src/lib/repositories/`: Aufträge je Library über alle
  Mitwirkenden (Zähler, Quellen auf dem Weg, Zahl der Beitragenden, Dauer
  je Art) und die Zähler aus dem Fragen-Log neben
  `src/lib/db/queries-verbrauch.ts`. Neuer Index `libraryId` + `status` auf
  `external_jobs`.
- Ein Dienst, der für eine Person die Libraries holt
  (`getUserLibraries`, `getSharedLibrariesForUser`) und je Library die Zahlen
  sammelt. Jede Library für sich: Ein Fehler wird zum Zustand „nicht lesbar“
  mit Grund und ins Log geschrieben, die anderen Libraries bleiben.
- Zwei Routen nach
  [`api-route-conventions`](../../architecture/api-route-conventions.md):
  eine für die Seite (alle Zahlen), eine für den Anzeiger (nur Aufträge).
- **Abnahme:** Unit-Tests grün; ein lesender Lauf gegen die
  Entwicklungs-Datenbank, dessen Zahlen für zwei Libraries von Hand
  nachgezählt sind.

### W2 · Wachstum festhalten

- Der monatliche Schnappschuss (K6) merkt je Library zusätzlich die Zahl der
  veröffentlichten Dokumente und der Textbausteine.
- Die Linie im Kopf zeigt nur Monate, für die ein Schnappschuss da ist, und
  sagt, seit wann gemessen wird. Keine nachträglich erfundene Geschichte aus
  `upsertedAt`.
- Diese Welle ist klein und hängt an nichts. Sie steht früh, weil jeder
  Monat ohne sie in der Linie fehlt.
- **Abnahme:** ein Schnappschuss-Lauf in der Entwicklung trägt die beiden
  Zahlen; ein alter Schnappschuss ohne sie wird als „nicht gemessen“ gelesen,
  nicht als 0.

### W3 · Seite „Unser Wissen“

- Seite nach 2.1; wo sie liegt und wie sie im Menü heißt, ist O2.
- Bausteine unter `src/components/wissen/`; die Seite lädt auf dem Server,
  nur das Nachladen der laufenden Zahlen ist ein kleiner Client-Baustein.
- Die Wachstums-Linie: eine Reihe, eine Farbe, mit Wert beim Überfahren und
  einer Tabellen-Ansicht; die Stufen als ein Balken mit vier Abschnitten,
  Zahl und Wort an jedem Abschnitt.
- Leere Zustände: noch keine Library, Library ohne Dokumente, Linie mit nur
  einem Monat.
- **Abnahme:** gegen den Entwurf in Figma geprüft; schmale Breite geprüft;
  eine Library künstlich unlesbar gemacht, die Seite steht trotzdem.

### W4 · Anzeiger in der Kopfleiste

- Eigener Baustein in eigener Datei; `src/components/top-nav.tsx` (459
  Zeilen) hängt ihn nur ein.
- Sichtbar auf jeder Seite, auch in der Galerie und unter `/explore/`, für
  angemeldete Personen mit mindestens einer Library.
- Schnellansicht: je Library eine Zeile mit Zustand und einer Zahl, unten
  der Weg zur Seite. Vorher in Figma zeichnen (fehlt für Variante C).
- **Abnahme:** in Archiv, Galerie und Erkunden sichtbar; ohne laufende
  Arbeit entsteht keine Last, die im Netzwerk-Protokoll auffällt.

### W5 · „Wartet auf dich“ und „Braucht deine Hilfe“

- Entwürfe: Zeile mit dem Weg dorthin, wo freigegeben wird.
- Gescheitertes: Grund in einem verständlichen Satz, Knopf „Nochmal
  versuchen“ (über die vorhandenen Routen unter `/api/external/jobs/`).
- „Technische Details“ hinter einem Verweis: Kennung, Schritt, Fehlertext,
  Zustand des Pools.
- Was das alte Panel sonst noch kann (einzelnen Auftrag löschen, Stapel neu
  starten, Zwischenergebnis ansehen), wird hier einzeln entschieden:
  übernehmen, an einen anderen Ort legen oder bewusst weglassen. Die Liste
  kommt in den PR-Text.
- **Abnahme:** ein gescheiterter Lauf lässt sich von der Seite aus
  wiederholen; ein Entwurf lässt sich in zwei Klicks freigeben.

### W6 · Altes Panel ausbauen

- Zuerst das Auffrischen verlegen: Das Hören auf den Ereignisstrom und das
  Auslösen von `library_refresh` (Abschnitt 1.1) kommt in einen kleinen,
  unsichtbaren Baustein, der im Archiv eingehängt bleibt.
- Dann `job-monitor-panel.tsx`, `jobMonitorPanelOpenAtom` und ihre Nutzer in
  `app-layout.tsx`, `top-nav.tsx` und `app-gallery-host.tsx` entfernen.
- Routen unter `/api/external/jobs/` bleiben; die Brücke und W5 nutzen sie.
- **Abnahme:** Eine Transformation im Archiv starten, die Vorschau frischt
  sich ohne Panel von selbst auf; keine Stelle im Code verweist mehr auf das
  Panel.

## 6. Owner-Entscheide

| Nr. | Frage | Vorschlag | Hält auf |
|---|---|---|---|
| O1 | Mitwirkende als Zahl oder mit Namen? | Zahl. Namen erst, wenn die Urheberschaft am Dokument steht (ADR 0011). | nichts |
| O2 | Wo liegt die Seite, wie heißt der Menüpunkt? | Eigene Seite „Unser Wissen“, erreichbar über den Anzeiger; die Verbrauchsseite bleibt und wird aus dem Kleingedruckten verlinkt. | W3 |
| O3 | „Zitiert“: jede Nennung in einer Antwort, oder verschiedene Dokumente, die je zitiert wurden? | Beides rechnen, groß zeigen „so oft zitiert“, klein „aus N verschiedenen Dokumenten“. | W3 (Kachel) |
| O4 | Was sehen Menschen, die nur lesen? | Wissens-Zahlen und Stufen, kein „wartet auf dich“, kein Kleingedrucktes. | W3 |
| O5 | Rechenaufwand in Euro oder nur als Verweis auf die Verbrauchsseite? | Ein Betrag für den laufenden Monat im Kleingedruckten, mit Verweis. | W3 (Kleingedrucktes) |
| O6 | Soll sich ein laufender Stapel von der Seite aus anhalten lassen? | Nein in diesem Plan; erst, wenn jemand es braucht. | nichts |

W1, W2 und W6 brauchen keinen dieser Entscheide.

## 7. Was nicht dazugehört

- Kein Zählen der Dateien im Speicher. Ein gespeicherter Abdeckungs-Scan
  könnte die Stufe „Original“ später ergänzen; das ist eine eigene Welle.
- Keine genaue Zeichenzahl und keine Wörter oder Aufnahmestunden.
- Keine öffentliche Fassung der Seite. Was Besucher über eine Library
  erfahren, zeigt weiter die Verbrauchsseite.
- Keine Änderung an der Platzvergabe.

## 8. Fertig ist der Plan, wenn

- eine Person auf einer Seite sieht, wie groß das gemeinsame Wissen ist, was
  gerade dazukommt und was auf sie wartet, über alle ihre Libraries;
- der Anzeiger auf jeder Seite da ist;
- das alte Panel entfernt ist und die Dateiliste sich weiter selbst
  auffrischt;
- auf der Seite kein Wort aus der linken Spalte der Tabelle 2.4 steht,
  außer unter „Technische Details“.
