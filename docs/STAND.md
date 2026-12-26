# Stand des Repos

> Eine Quelle für die Frage „was ist gemacht, und was ist geplant?".
> Gepflegt von Hand bei jedem neuen Punkt.
> Stand: 2026-12-06 (Arbeit vom 29.11. bis 02.12. nachgetragen, Stand 03.–06.12.
> in den Abschnitten von master; halb fertige
> Punkte am 29.11. gegen den Code und die Rückmeldung des Owners geprüft;
> volle Durchsicht mit Branches zuletzt 13.10.).
> Die ausführliche Landkarte mit Legende und Motiven aller Wellen liegt in
> Peters Archiv (`24.09 KnowledgeScout/THEMEN.md`), der Verlauf je Vorhaben
> mit allen „Neu dazugekommen"-Einträgen in
> `24.09 KnowledgeScout/STAND-Vorhaben.md` (seit 15.09., Regel „Oeffentliches
> Repo" in `AGENTS.md`); diese Datei ist der Repo-Auszug: je Vorhaben
> Gemacht und Geplant, Vorrat, Erledigt, ADRs.
>
> **Termine und Reihenfolge stehen nicht hier.** Welches Vorhaben gerade
> trägt und in welcher Reihenfolge gebaut wird, entscheidet der Owner
> außerhalb des Repos (Archiv) und nennt es im Auftrag. Diese Datei sagt
> nur, was im Code ist und was gewollt, aber nicht gebaut ist.

## Drei Zustände, kein „offen"

| Zustand | Bedeutung |
|---|---|
| **erledigt** | im Code und durch Nutzung abgenommen; Restpunkte stehen als Notiz dabei |
| **geplant** | gewollt, aber nicht gebaut; niemand arbeitet daran, bis der Owner es aufruft |
| **verworfen** | bewusst nicht weiterverfolgt, mit Grund |

Code, der seit Monaten in Produktion läuft, gilt als abgenommen, auch ohne
Abnahmedokument. Die `status:`-Marker in Plan-Dateien sind unzuverlässig;
maßgeblich ist diese Datei und der Code.

Die Wörter beschreiben **Arbeitspakete im Repo** (Pläne, Wellen, ADRs). Sie
sind Prosa in dieser Datei. Peters Archiv kennt am Vorhaben `status: aktiv |
ruhend | abgeschlossen` und an der Erschließung `bearbeitungsstand:`; sollten
die Wörter je ins Frontmatter, heißt das Feld nicht `status`, sondern
`arbeitsstand`, damit nichts kollidiert.

## Wie gearbeitet wird

Die Einheit der Arbeit ist das **Vorhaben**, ein Anwendungsprojekt, nicht das
Thema und nicht der Plan. Jedes Vorhaben hat drei Sorten Arbeit:

1. **Bekannte Punkte**: was heute schon als nötig erkannt ist.
2. **Mitgenommene alte Themen**: Punkte aus dem Vorrat „geplant", die
   denselben Code berühren. Regel: mitnehmen, was auf dem Weg liegt, nicht,
   was in der Nähe liegt.
3. **Neu dazugekommen**: was erst beim Bauen sichtbar wird. Agenten tragen
   solche Punkte ein, mit Datum, statt sie in Hand-offs zu verstreuen.

Agenten arbeiten am Vorhaben, das der Owner im Auftrag nennt. Was von den
mitgenommenen Themen übrig bleibt, geht mit Notiz zurück in den Vorrat.

Vorhaben 1 AECED (Galerie als einbettbare Komponente) ist erledigt und steht
unten unter „Erledigt", seine Reste im Vorrat. Daneben ist seit 15.09. viel
Arbeit ohne eigenes Vorhaben entstanden (Story-Dreiteilung,
Status-Modalität, Veranstaltung über die Brücke, Wunschliste 8); sie steht im
Vorrat mit ihrem offenen Rest.

## Vorhaben 2 · Klimamaßnahmen Südtirol

- **Was es ist**: ein Auftritt mit der Library „Klimamaßnahmen"; Konzept und
  Anforderungen im Vorhabensordner des Archivs, hier nur die Arbeitsliste.
- **Ziel**: eine Vorführung, die nicht hängen bleibt, und eine Library, die
  zeigt, was der Vortrag verspricht.

**Gemacht:**

1. OneDrive-Anmeldung: durch Teil A des Zwischenschnitts
   „Speicher-Verbindungen und Library-Anlage" erledigt: ein Login je
   Speicher-Verbindung am Konto statt je Library, Tokens verschlüsselt an der
   Verbindung, Migration in Dev und Prod gelaufen. Vorher fiel die Anmeldung
   nach ein bis zwei Wochen aus; Teilfortschritt 27.08. (Netzwerkfehler
   löschen die Anmeldung nicht mehr).
2. Status-Modalität: Code gebaut (#355) nach
   [`plans/story-status-modalitaet.plan.md`](plans/story-status-modalitaet.plan.md)
   — der Story-Modus ignorierte den Status der Maßnahme (`lv_bewertung`) und
   formulierte Abgelehntes wie Beschlossenes; Status wird zur Modalität der
   Antwort — Bedeutungs-Wörterbuch je Facettenwert und Antwortregeln-Text in
   der Library-Konfiguration, kein Code pro Typ (Owner 06.10.); geprüft über
   ein Golden-Set je Library (m0 messen, dann Regeln + Nachprüfung, dann
   Ingest-Kontext).
3. Website-Sektionen S1 bis S3 nach
   [`plans/website-startseite-sektionen.plan.md`](plans/website-startseite-sektionen.plan.md)
   (Owner 27.09.: das bestehende Banner um Fokus-Filter, Titel und Position
   erweitern statt ein neues Raster bauen; Ampel-Skala und dynamische
   Kennzahlen im Vorrat). Der Site-Modus mit Domain-Kopplung existiert seit
   Juli. Abstimmung mit dem Partner und Texte liegen im Vorhabensordner des
   Archivs.
4. Brücke, damit eine Website aus Cowork heraus publiziert werden kann
   (Owner 27.09.):
   [`plans/mcp-bruecke-website-publizieren.plan.md`](plans/mcp-bruecke-website-publizieren.plan.md)
   (B1 publizieren, B2 Felder setzen, B3 Bilder in den Blob, B4
   Veröffentlichung lesen/setzen, B5 Seite prüfen, B6 Skill). Dazu aus
   [`plans/geplant/bruecke-library-betrieb.plan.md`](plans/geplant/bruecke-library-betrieb.plan.md):
   **Welle I Verlässlichkeit** (§3a; Ingest als bewusster Schritt nach der
   Prüfung durch den Menschen, Text-Feed ehrlich, Fehlertexte vollständig,
   Zaun-Abgleich; Werkzeugsatz 2.46.0/2.46.1, #368, #370, live geprüft),
   **Welle J Lesersicht** (§3b; Slides als Liste, Folienbilder über die
   Quellen-Twins, Cover aus der zweiten Folienseite, PDF-Anhänge aus den
   Quellen, Vorlagen ohne Dateinamen; 2.47.0, #372, Nachzüge #374 bis #376:
   Seitenbilder im Filesystem-Modus als Fragmente, Sync-Engine plant sie auch
   neben OCR-Fragmenten, Seitennummer beim Fragment-Upload), **Welle K
   Prüfbarkeit** PR 1 (§3c; K1–K3: `dokument_lesen` zeigt die Lesersicht,
   Ereignisse und Befunde in `job_status`, App-Version in `bruecke_info`;
   2.48.0).
5. Unverändert publizieren: nur der Plan
   [`plans/website-unveraendert-publizieren.plan.md`](plans/website-unveraendert-publizieren.plan.md)
   (Anlass, Owner 06.10.: zwei Seiten bekamen beim Neuschreiben neue
   Kennungen, der Story-Tab kennt nur den Weg über Vorlage und Sprachmodell).
6. Website-Sektion S0 Inhalt: die Website ist live (Owner über die Brücke,
   Stand 18.10.).
7. Fokus aus Sternen nach
   [`plans/galerie-fokus-aus-sternen.plan.md`](plans/galerie-fokus-aus-sternen.plan.md)
   (Owner 16.10.: ein Kriterium, die Sterne; die Fokus-Auswahl ist die Spitze
   der Sterne-Rangliste der Mitglieder, kein Tag mehr): F0 Daten (16.10., die
   36 Fokus-Maßnahmen als Sterne eines Mitglieds-Kontos) und F1 Server
   (18.10., ADR 0012: Schalter `starCountsPublic`, Sterne-Zahl anonym ohne
   Namen, `starred=<k>` und `sort=stars` serverseitig, Brücke 2.57.0) und
   F2 Galerie (19.10.: Knopf „Im Fokus", Sterne-Zahl für Besucher lesend,
   `starred` an den Server statt Filter im Browser; PR #402), F3 Banner
   (19.10.: `banner_sort: stars` am Startseiten-Doc, Link nimmt die
   Rangliste mit, `seite_pruefen` meldet fehlenden Schalter; PR #403, Brücke
   2.58.0) und F4 Inhalt (19.10., über die Brücke: Schalter an, Startseite
   auf der Rangliste, Tag `fokus` an den Quellen entfernt; anonym belegt).
   Offen bleibt nur noch Inhaltsarbeit: Mitglieder einladen, damit aus den
   Sternen eine Rangliste wird.

8. Galerie-Profil „geführt" für Bürger nach
   [`plans/galerie-buergeransicht.plan.md`](plans/galerie-buergeransicht.plan.md)
   (Owner 19.10., Figma-Entwurf; ein Profil-Schalter in `GalleryRoot`):
   G1–G6 gebaut (19./20.10., PR #406–#409, Brücke 2.59.0 und 2.60.0),
   Band-Texte der Library über die Brücke gesetzt.

**Geplant** (am Code geprüft 29.11.; der Owner will das Vorhaben noch einmal
im Ganzen durchsehen):

1. Status-Modalität: Golden-Set, Baseline und, nur bei Bedarf, der
   Kontrolldurchlauf (m6); Golden-Set und Baseline sind Arbeit des Owners an
   der Library.
2. Website-Sektionen S4 Fußzeile (`footer_columns` kommt im Code nicht vor)
   und S5 Sprachumschalter im Site-Kontext.
3. Index-Bereinigung der Library (Doppelgänger, Freitext-`lv_bewertung`),
   Doppelgänger zusammenlegen (Sterne wandern mit).
4. Bürgeransicht, nur Inhalt: Mitreden-Texte der Library über die Brücke.
5. Brücke: Live-Prüffall von Welle J (Index der fünf Seiten nachziehen,
   Cover ansehen); Welle K PR 2 (K4–K6: Stempel am Meta-Dokument, drei
   Zahlen in `twins_pruefen`) — nicht gebaut, `appVersion`, `ingestedWith`
   und `seitenbilderAmTwin` fehlen im Code.
6. Unverändert publizieren P1 bis P4 (P1 Route auf der B1-Funktion, P2 Knopf
   im Story-Tab, P3 `seite_pruefen` meldet verwaiste Einträge, P4 Doku) —
   nicht gebaut.

Mitgenommene alte Themen (Kandidaten): Split des OneDrive-Providers (2.294
Zeilen), nur wenn die Anmeldung dort umgebaut wird; Klimamaßnahmen-Reste aus
dem Vorrat (Mapper-Paritätstest, LLM-bereinigte Summe als dritte Zahl), wenn
die Library ohnehin angefasst wird.

Neu dazugekommen: siehe Archiv `STAND-Vorhaben.md` (noch nichts).

## Vorhaben 3 · SHF: Konsensieren-Modul und Begleitfunktionen

- **Was es ist**: digitale Begleitung eines Beratungsgremiums mit
  Arbeitstischen (Steckbrief SHF). Anforderungen und Verfahrensdetails im
  Vorhabensordner des Archivs; im Repo liegen die abgenommenen Konzepte.
- **Bekannte Punkte**: Modul Systemisches Konsensieren (Widerstandswerte,
  Timer, iterative Runden, Auswertung) · geschützter Arbeitsbereich mit
  Rollen · digitaler Check-out der Arbeitsgruppen · Gruppenbeiträge und
  Kommentierung · anonymisierte öffentliche Sicht mit Rate-Limiting.

**Gemacht (Konzepte und Pläne, kein Code für das Modul):**

- Konzepte (12.09., Owner-Entscheidungen 1–8 darin):
  [`plans/erfassungs-architektur-stationen-datenhaltung.plan.md`](plans/erfassungs-architektur-stationen-datenhaltung.plan.md)
  (Regelsatz `capture.*`, Datenhaltung je Station, Verzeichnisstruktur,
  Wellen D0 und E0–E7, Abschnitt 6 Entscheidungen, Abschnitt 7 offen),
  [`plans/erfassungs-composer-s4-s5.plan.md`](plans/erfassungs-composer-s4-s5.plan.md)
  (Composer S4/S5, Scheiben C0–C10, Abnahme an den Figma-Screens),
  [`analysis/erfassungs-flow-wiederverwendung.md`](analysis/erfassungs-flow-wiederverwendung.md),
  [`analysis/erfassungs-flow-bauweisen-vergleich.md`](analysis/erfassungs-flow-bauweisen-vergleich.md),
  [`analysis/dialog-flow-bestand.md`](analysis/dialog-flow-bestand.md) mit
  [`Nachtrag`](analysis/dialog-flow-bestand-nachtrag.md). Auf `master` seit
  #279; der Gast-Zugang zum Testimonial-Recorder (Route + QR-Weiche) ist
  gebaut.
- **Umsetzungsplan in drei Wellen** (23.09.):
  [`plans/shf-umsetzung-wellen.plan.md`](plans/shf-umsetzung-wellen.plan.md)
  (Designstudie, vier Rollen, Zuordnung zur Laufzeit; am Code geprüft gegen
  v1.2.262). Welle 1 Weg der Teilnehmenden und Moderation, Welle 2
  Einwandverfahren A mit Messung als Objekt, Synthese, Tisch-Abschluss,
  Vertretung, Welle 3 Redaktion, Vision, Folgegruppen, Nachschlagen. Löst die
  Reihenfolge E0–E7 und C0–C10 der beiden Konzepte für das SHF ab.
- **Owner 23.09.: erst Grundlagen, dann Oberflächen** —
  [`plans/shf-grundlagen-datenhaltung-kernflows.plan.md`](plans/shf-grundlagen-datenhaltung-kernflows.plan.md):
  Wizard-Stand und -Editor (nur die Flow-Naht), Datenmodell der
  Beteiligungs-Domäne (`meetings`, `meeting_tables`, `table_participations`,
  `measurements`, `assessments`, `syntheses`; Submission mit Anlagen und
  Kontext), Kernflüsse K1–K4 (Erfassen, Verdichten mit Belegspur über den
  Secretary, Messen, Veröffentlichen), Modul `@ks/module-deliberation`,
  Bau-Reihenfolge G0–G9 plus Nebenstrang W „Wizard fertigstellen“.
  **Speicherweg B** (Owner 23.09.): Beiträge liegen während des
  Ernte-Fensters in der Inbox und werden beim Schließen Dateien im Storage;
  die Synthese läuft über das bestehende Sammeltranskript. Landkarte in
  Figma (intern): „KnowledgeScout — Modul-Landkarte“.
- **Owner 23.09.: erst Detailkonzepte, dann Code.** Grundlage:
  [`plans/beteiligung-objektmodell-original-und-kopie.plan.md`](plans/beteiligung-objektmodell-original-und-kopie.plan.md)
  (D0: fünf Klassen Planung · Verfahren · Beitrag · Ergebnis · abgeleitet,
  wo das Original liegt, stabile Kennungen, Verzeichnisstruktur mit
  Organisationsordnern, Liste D1–D11). E1–E6 entschieden (Planung „Datei
  zuerst“). **Detailkonzepte D1–D11** (23.09.):
  [`plans/beteiligung/README.md`](plans/beteiligung/README.md) mit
  Eingriffen in den Bestand, offenen Entscheidungen O1–O9 und
  Bau-Reihenfolge (35–43,5 PT Fundament, Oberflächen zusätzlich).
- **Prüfung 24.09.** ([`plans/beteiligung/pruefbericht-2026-09-24.md`](plans/beteiligung/pruefbericht-2026-09-24.md)):
  Code-Belege, Nahtstellen und Anforderungen unabhängig geprüft. Befund am
  Bestand: `getLibrary` lässt jedes aktive Mitglied durch, sechs Helfer
  nutzen es als Owner-Prüfung (O10, sicherheitsrelevant). Neun
  Anforderungen aus den Primärquellen fehlen (u. a. Vorschlag wird
  eingesprochen, 13 Konfigurationsschalter, Verwaltungsbegleitung, Dissens
  als Ergebnis), dreizehn Widersprüche an den Nähten (u. a.
  Promotion-Zeitpunkt, Identitätsmodell, Feldkatalog). Sachliche
  Korrekturen sind eingearbeitet; die Aufwandszahlen gelten bis zur
  Überarbeitung nicht. Lesefassung für den Owner: Word/PDF „Konzepte in
  einfachen Worten“ (Archiv). Owner-Einwände aus dem Lesedurchgang 24.09.
  eingearbeitet (D1: Prüfen entfällt; O17–O20 offen).
- **Bauweise (Owner 24.09.): parallel nach
  [`plans/beteiligung/parallelisierung.plan.md`](plans/beteiligung/parallelisierung.plan.md)**:
  Welle 0 Verträge (Feldkatalog, Paket `deliberation-contracts`, Fixtures,
  Spikes, Überarbeitung), dann Welle 1 mit sechs und Welle 2 mit vier
  Sessions gleichzeitig, zuletzt Verdrahtung; Start-Prompt je Session im
  Plan. Cloud-Sessions können seit dem SessionStart-Hook Tests, Lint und tsc
  selbst laufen lassen.

**Geplant:**

- Vor dem Code: die Owner-Entscheide O1, O2 und O10–O20 aus
  [`plans/beteiligung/README.md`](plans/beteiligung/README.md).
- Welle 0 nach dem Parallelisierungsplan, dann Wellen 1–3.
- Kostenprüfung der Haltungsänderung am Code (Architektur-Konzept, Abschnitt
  7, Punkt 1; Pflicht vor E0).
- **Die Erfassung wird hier in einem Zug bereinigt** (Owner 09.09.), nicht
  vorab: die beiden Alt-Endpunkte `events/finalize` und `events/publish-final`
  (Phase 6 von generic-finalize-wizard; Befund 11.09.: nur `publish-final`
  wird in `creation-wizard.tsx` noch gerufen, `events/finalize` hat in
  `src/**` keinen Aufrufer mehr), ADR 0003 Wizard/Schema, und die Reste aus
  Welle 3-VI.
- Mehrsprachigkeit DE/IT: Entscheid des Partners steht aus.

Verlauf und „Neu dazugekommen" (Analyse-Befunde, Klickmodell,
Owner-Entscheidungen im Wortlaut, Dialogfall): Archiv
`24.09 KnowledgeScout/STAND-Vorhaben.md`.

## Vorhaben 4 · Webseiten erschließen

- **Was es ist**: eine ganze Webseite über die Brücke in eine Library
  bringen, ohne dass der Agent Shell oder Netzzugang braucht. Anlass und
  Testmaterial (Website einer Konferenzreihe) im Handover des Archivs
  (`24.09 KnowledgeScout/`, 24.11.2026); Plan
  [`plans/webseiten-erschliessen.plan.md`](plans/webseiten-erschliessen.plan.md).

**Gemacht (Welle 1, 24.11., Werkzeugsatz 2.83.0, #493):**

1. Schutz gegen interne Adressen für jeden Abruf im Auftrag von außen
   (`sichererAbruf`), auch für die bestehenden Abrufe von
   `webseite_erschliessen`.
2. `seite_lesen`: Seite wörtlich als Markdown mit Linkliste, liest nur.
3. `webseite_erschliessen`: `seitenModus: "struktur"` für Seiten ohne
   Fließtext, `elternAnlegen`.
4. `datei_von_adresse_holen`: der Server lädt bis zu 30 Dateien in einen
   Ordner, geprüft nach Typ, Endung und Signatur.

**Gemacht (Welle 2, 24.11., Werkzeugsatz 2.84.0):**

1. Facetten-Wörterbuch in Vorlagen: Platzhalter `<<werte:…>>` und
   `<<legende:…>>`; gebundene Felder werden nach der Transformation geprüft,
   Werte außerhalb verworfen und als Befund gemeldet.
2. `vorlage_lesen` und `vorlage_schreiben`.
3. `bibliothek_anlegen` legt das Verzeichnis auf der Speicher-Verbindung an
   und kopiert Vorlagen nach Auswahl; `speicher_pruefen` unterscheidet
   fehlendes Verzeichnis von einer Verbindung, die nicht antwortet.

**Gemacht (Welle 2b, 24.11., Werkzeugsatz 2.85.0), nach dem Piloten:**

1. Leere Antwort eingeordnet (leer, Schutzseite, JavaScript, unbekannt) statt
   pauschal „JavaScript"; die Zielseite des Piloten gab dem Server eine
   Antwort ohne Text.
2. `seite_lesen` und `webseite_erschliessen` nehmen fertiges HTML aus dem
   Browser entgegen (`html`).

**Gemacht (Welle 2c, 24.11., Werkzeugsatz 2.86.0), nach dem Piloten:**

1. Feld-Bindungen in Vorlagen: Obergrenzen (`<<max:N>>`, `<<maxWoerter:N>>`)
   und berechnete Felder (`=quellen`, `=zeilen`, `=quellenarten`), mit Befund.
2. Quellblöcke im Material nennen ihre Art (PDF-Text, Audio-Transkript …).
3. Ingest-Schalter `cover_from_sources` und `attachments_order`.

**Gemacht (Welle 2d, 24.11., Werkzeugsatz 2.87.0), nach der Abnahme von 2c:**

1. Fehler behoben: berechnete Felder blieben an jeder Sammeldatei leer.
2. Fehler behoben: `cover_from_sources: false` ließ ein altes Cover stehen.
3. `htmlDatei` an `seite_lesen` und `webseite_erschliessen`; Feld-Paare einer
   Seite in einer Zeile; keine Seitenadresse mehr als Bild.

**Gemacht (26.11., Werkzeugsatz 2.89.0), Untertitel statt Tonspur:**

1. `webseite_erschliessen` und `playlist_erschliessen` mit
   `transkript: "untertitel"`: fertige Untertitel der Videoseite als Quelle
   mit Transkript am Twin, ohne Medium und ohne Transkriptions-Job; kein
   stiller Rückfall auf die Tonspur (`rueckfall`).
2. Secretary: Route `media/subtitles` (eigenes Repo).
3. Nach dem ersten Lauf (2.90.0): Story-Modus schneidet Textstellen nicht mehr
   nach 800 Zeichen ab; Schalter `attachments_subtitles` legt Untertitel als
   einsehbares Textdokument an den Eintrag; Secretary zerlegt lange Absätze
   nicht mehr in Ein-Wort-Absätze.
4. `quelle_erschliessen` mit `seitenbilder` (2.91.0): Text-PDFs lassen sich
   ohne Seitenbilder erschließen.
5. Adressen bleiben (2.92.0, Owner-Entscheid 26.11.): Template-Phase und
   Ingest behalten die Adresse, die ein Dokument im Index schon trägt.

**Abnahme durch Nutzung (Owner 29.11.):** eine ganze Website ist am
Testmaterial des Vorhabens in eine Library geholt worden, ebenso
Video-Playlists. Welche der Abnahme-Punkte unten dabei im Einzelnen belegt
wurden, ist nicht festgehalten; sie bleiben bis zur Durchsicht stehen.

**Geplant** (Wellen 3–6 am Code geprüft 29.11.: nichts davon gebaut):

- Abnahme des Untertitel-Wegs an echten Videos, sobald der Secretary mit
  `media/subtitles` ausgerollt ist: Abruf gegen die Plattform (bisher nur
  gegen nachgebaute Antworten getestet), Vergleich Untertitel gegen
  Transkription der Tonspur, dann die Vorgabe des Schalters entscheiden.
- Bestand neu ingestieren, sobald der Secretary mit dem Chunk-Fix ausgerollt
  ist: Transkripte mit langen Absätzen liegen sonst weiter mit einem Wort je
  Absatz im Index.

- Wiederholung der Abnahme der berechneten Felder und des Covers nach 2d.
- Schwankung zwischen Läufen: Temperatur der laufenden Secretary-Instanz
  prüfen.
- Abnahme-Reste: Struktur-Modus, Ablehnung interner Adressen über die Brücke
  (Sicherheitstest), Wert außerhalb des Wörterbuchs, Library mit neuem
  Verzeichnis.
- Ungeklärt: parallele Brücken-Aufrufe ohne Ergebnis (Brücke oder Client).
- Platzhalter-Prüfung auch im Vorlagen-Formular und in `vorlage_uebernehmen`.
- Welle 3: Rechte-Status am Dokument (Volltext oder nur Zusammenfassung),
  erst ADR.
- Welle 4 (mit Secretary): gerenderte Seiten, `medienAdresse`, Transkript an
  Rednerliste binden; dort auch der Adress-Schutz für yt-dlp.
- Welle 5: `webseite_kartieren` mit robots.txt und Drosselung, Herkunft am
  Twin, Stapel für `webseite_erschliessen`.
- Welle 6: Zuordnungsregeln, Belegpflicht für Facettenwerte, Teil-Dokumente,
  mehrsprachige Quellen; braucht vorher ein Konzept im Archiv.

**Originale über die Adresse (Welle Q1, Konzept „Originale verarbeiten,
ablegen und zeigen" v6 im Archiv, 20.12.2026) — gebaut, Abnahme offen (PR #634):**

- Entschieden (Konzept v6 §15): eine Datei je Dokument, Feld `original_url`
  mit genau einer Adresse; Liste, mehrere Adressen, altes `original_urls`
  sind Befunde. Kein neuer Artefakt-Schlüssel: das Transkript liegt mit dem
  bestehenden Schlüssel `(Quelle, transcript)` am Twin der Markdown-Datei.
- Gebaut (20.12.): `volltext_erschliessen` (`mitgestalten`): je Datei
  `fulltext_status: requested`, Job lädt das Original nur in den
  Arbeitsspeicher (`sichererAbruf`, Drossel je Host, Wiederholung) und
  schickt es an Mistral OCR; danach `done` oder `failed` mit
  `fulltext_error` im Frontmatter der Datei selbst (zeilengenau, der Rest
  bleibt Byte für Byte). `transkript_umhaengen` überträgt vorhandene
  PDF-Transkripte an die Dokument-Datei, ohne neuen OCR-Lauf. Transformation
  und Such-Anhang lesen den Volltext mit (`src/lib/volltext/`).
- Befund: `POST /api/pdf/process-url` des Secretary kennt kein Mistral OCR;
  KnowledgeScout holt das Original selbst (Trace `original_ueber_adresse`).
- Abnahme (20.12.) an der Library CPR: Volltext, falsche Adresse,
  Umhängen samt Wiederholung und Gegenprobe, Frage aus dem Volltext grün.
- Gebaut (20.12., Welle Q1-Sichtbarkeit, Befunde der Abnahme, 2.133.0):
  `job_status` zeigt Abruf des Originals, Fehlercode und den Such-Anhang
  (`ingest_anhang_chunks`); bestellte Skips sind kein Befund mehr. Der
  Server vergleicht die Dimension des Suchindex mit der Library und
  scheitert laut statt erst bei der Frage.
- Abnahme Q1-Sichtbarkeit (20.12., an CPR) grün: Fehlschlag mit Ereignis und
  `fehlerDetails`, Ingest im Volltext-Lauf „abgeschaltet", Such-Anhang
  sichtbar (215 von 219 Chunks), Frage ohne Dimensionsfehler. Zwei Befunde
  in 2.134.1 behoben: Das Ereignis eines gelungenen Abrufs löschte der
  Trace-Start wieder, und `fehlerCode` lautete `start_route_422` statt des
  Abruf-Codes.
- Geplant: Katalogseite nach Volltext nicht mehr „catalogue-only" (die
  Antwort sagt sonst, das Original sei nicht gelesen); Prüfung von 2.134.1
  am nächsten Volltext-Lauf.

**Originale ablegen und zeigen (Welle Q2, Konzept v6) — gebaut 20.12.2026,
Abnahme offen:**

- Nachtrag Q1: B1 (1:1-Kopie wird erneuert, wenn sich die Datei geändert hat;
  Abgleich am Gate des Loaders) und B2 (`dokument_publizieren` baut den
  Such-Anhang wie der Ingest, `ingest-anhang.ts`).
- Zwei Einstellungen `original_storage` (keep | process_only) und
  `original_display` (link | copy | none): Vorgabe der Library
  (Einstellungen „Erweitert", `konfiguration_setzen` Bereich `originale`,
  Library-Datei), Abweichung im Frontmatter der Datei. Ohne Wert wie bisher.
- Eine Entscheidung für den Web-Speicher, alle Upload-Stellen gebunden
  (Riegel-Test). N7 geschlossen mit Bestandsschutz (`url` gesetzt, nichts
  eingestellt → kein Upload, Hinweis im Job-Log). Nicht über die Brücke
  gemessen, wie viele Dokumente das betrifft.
- Anzeige: Link zum Original bei `link`, Fundstelle immer (N5), auch im Kopf
  des Galerie-Overlays. Freigabe `intern` entfernt `original_url` und
  `source_url` (O-Q6). Befunde im Ingest-Ergebnis und in `seite_pruefen`;
  Hinweise in `volltext_erschliessen` (O-Q11) und `webseite_erschliessen`
  (O-Q12). Brücke 2.134.0.
- Gebaut (20.12., Welle Q2-Sichtbarkeit, vor der Abnahme, 2.135.0):
  `dokument_lesen` zeigt unter `original` Anzeige, „Original öffnen“, den
  Knopf zu `url` und die Fundstelle nach derselben Regel wie die Ansicht;
  `dokumente_auflisten` mit `lesersicht` je Zeile ja/nein. `job_status` hat
  das Feld `originale` (Einstellungen mit Herkunft, PDF hochgeladen ja/nein
  mit Grund, zurückgehaltene Anhänge) aus drei neuen Ingest-Ereignissen.
  Offen zur Abnahme: Bei Freigabe `intern` bleibt der Name der Fundstelle
  (`source`) stehen, nur die Adressen fallen weg (O-Q6 nennt `source_url`).
- Geplant: Abnahme laut Handover; Welle Q3 (ordnerweise veröffentlichen,
  Erschließungsstand, Aktion „Volltext erschließen" im Frontend); eigene Welle
  für die Tonspur über die Adresse; Bestand der Kopien aufräumen nur mit
  Owner-Freigabe.

## Vorhaben 5 · Brücke für Anwender (Rechte und Aufgabenbereiche)

- **Was es ist**: Die Brücke prüft dieselben Rechte wie die App. Am Schlüssel
  wählt die Anwenderin Aufgabenbereiche statt einzelner Werkzeuge. Grundsatz:
  Ein Schlüssel darf nie mehr als die Person im Browser; er darf weniger,
  wenn sie es so einstellt. Erster Anwendungsfall ist eine Schulung (Tag 1
  Wir- und Ich-Raum, Tag 2 Landkarte). Rollenbild:
  [`concepts/rollen-im-dialog.md`](concepts/rollen-im-dialog.md).
  Analyse, Konzept und Wellenplan BR1–BR5 liegen im Archiv.
- **Gemacht**: BR1 (20.12., #633, Brücke 2.131.0): Recht je Werkzeug in
  `WERKZEUG_RECHTE` (`src/lib/mcp/werkzeug-rechte.ts`), Prüfung in der Weiche
  für jede Library, Annotationen zentral, `bibliotheken_auflisten` mit
  geteilten Libraries, Rolle und Stufen. Sicherheitswelle in der App
  (20.12.): `isModeratorOrOwner` prüft Besitz, Mitreden nur Owner und
  Co-Creator, Moderation betreut Zugang und Veranstaltungen.
- **Entschieden** (Owner 19./20.12.): Co-Creators publizieren und entfernen
  wie in der App (E2, E3); Schlüssel für Leserinnen nur lesend (E6); die
  Prüfung gilt für bestehende Schlüssel (E7); **sieben** Bereiche, „Messen“
  geht in „Library einrichten“ auf (E1); Vorgabe für neue Schlüssel ist der
  Zuschnitt „Redaktion“, bestehende behalten „Alles“ (E4); Vorlagen schreiben
  ist Begleiten (`einrichten`), nicht Mitreden; „Frage stellen“ gehört zum
  Bereich „Nachschlagen“, der Zuschnitt „Archivarbeit“ enthält „Entfernen“
  nicht; Moderation heißt „Tür und Ablauf eines Treffens“, ein Dienst am
  Gastgeben; die Prozessbegleitung kommt als Zusatz an der Mitgliedschaft
  eines Co-Creators.
- **Geplant**: Rollen-Rest vor der Schulung (Migration nur im Owner-Konto,
  `darfKorrigieren` in `uebersetzungen_lesen`, Galerie-Knöpfe für
  Leserinnen, Vorlagen auch in der App nur Begleiten); BR2 Bereiche am
  Schlüssel; BR3 Zuschnitte in „Mein Zugang“; BR4 Schlüssel je Library (E5
  offen) und Knopf „Seite veröffentlichen“ in der App; BR5 Beschreibungen
  kürzen, Doppelungen zusammenlegen. Zusatz „Prozessbegleitung“ an der
  Co-Creator-Mitgliedschaft (Stufe `einrichten`). Abnahme: Generalprobe von Tag 1 und Tag 2
  über die Brücke mit drei Konten (Owner, Co-Creator, Leserin).

## Zwischenschnitt · Speicher-Verbindungen und Library-Anlage — erledigt, A4 in „Zusammenarbeit in Stufen"

- **Was**: Speicher-Zugänge (Nextcloud, OneDrive) gehören der Person und
  werden einmal am Konto gepflegt, verschlüsselt; die Library zeigt nur noch
  auf Verbindung plus Verzeichnis (Teil A). „Erweitert" ist ein aufklappbarer
  Menüpunkt mit sieben Unterseiten (Teil B). Eine neue Library wird
  vollständig angelegt: Entscheidungskatalog, App-Wizard, Rückfragen von
  `bibliothek_anlegen` (Teil C).
- **Plan**: [`plans/speicher-verbindungen-und-library-anlage.plan.md`](plans/speicher-verbindungen-und-library-anlage.plan.md);
  Owner-Entscheide E1–E8 am 13.10. bestätigt.
- **Gebaut und gemergt**:
  - B1 Seitenmenü „Erweitert", Teil-Formulare je Seite (#390)
  - A1 Speicher-Verbindungen als Entität, AES-256-GCM mit
    `CREDENTIALS_ENCRYPTION_KEY`, Konto-Seite (#391)
  - A2 Library auf Verbindung, Migrationsskript
    `scripts/migrate-storage-connections.ts`, Token- und Refresh-Route ohne
    `X-Internal-Request`-Umgehung und nur für den Owner (#392, Build-Fix
    #393)
  - A3 Brücke listet, testet und weist Verbindungen zu (2.54.0), C1
    Entscheidungskatalog mit Standard-Facetten je Inhaltstyp, C2 Anlege-Wizard
    in der App mit „Einrichtung: n von m", C3 `bibliothek_anlegen` fragt mit
    `offeneEntscheidungen` zurück, neues `bibliothek_pruefen` (2.55.0) (#394)
- **Betrieb (Owner 18.10.)**: Migrationsskript in Dev und Prod gelaufen,
  `CREDENTIALS_ENCRYPTION_KEY` in beiden Umgebungen gesetzt,
  `bibliothek_anlegen` mit Rückfragen über die Brücke live getestet.
- **A4 Mitglieder mit eigener Verbindung**: angehalten. Co-Creators
  arbeiten bewusst und sichtbar mit dem Speicherzugang des Owners; A4 geht in
  [ADR 0011](adr/0011-zusammenarbeit-in-stufen.md) und
  [`plans/geplant/zusammenarbeit-in-stufen.plan.md`](plans/geplant/zusammenarbeit-in-stufen.plan.md)
  auf (Wellen Z1 Urheberschaft, Z2 Voreinstellung und Prüfstelle, Z3
  geliehener Speicherzugang sichtbar, Z4 Commons).
- **Rest im Vorrat**: Umschlüsselungs-Skript für einen Wechsel von
  `CREDENTIALS_ENCRYPTION_KEY` (nicht gebaut; ohne es macht ein neuer
  Schlüssel gespeicherte Geheimnisse unlesbar). Das Klartext-Backup der
  Migration unter `backups/` nach der Prüfung löschen.

## Zwischenschnitt · Twin-Fingerabdruck — erledigt (Stufe 1), Stufe 2 entfällt

**Stand 13.10.**: Messung in Prod am 10.09. (75 Quellen, Teilbaum des
Archivs): zweiter Lauf mit Tor liest null Dateien und braucht 29 s, der
Lauf ohne Tor läuft über das 60-Sekunden-Limit. Die Zusage des Briefs ist
damit belegt. Stufe 2 spart im warmen Fall nichts und im kalten Fall rund
45 % der Lesezeit; für den kalten Fall ist der Job-Modus aus dem Vorrat das
passende Werkzeug. **Stufe 2 wird nicht gebaut.** Die Messung liegt als
nie gemergter Commit auf `origin/claude/twin-fingerabdruck-messung` und ist
hier übernommen; der Branch kann weg.

- **Was**: Der Sync-Engine-Check liest heute bei jedem `abdeckung_scannen` jede
  Markdown-Datei jeder Twin-Familie (~330 ms je Datei, zwei Anfragen). Ein
  Fingerabdruck aus dem Ordner-Listing plus Mongo-`updatedAt` soll das Lesen
  auf geänderte Quellen beschränken; ein zweiter Lauf über ein unverändertes
  Archiv macht null `getBinary`-Aufrufe.
- **Warum**: beschleunigt die tägliche Archivarbeit mit Cowork und
  entschärft das 60-Sekunden-Limit, ohne den Job-Modus vorzuziehen. Kein
  Bezug zu M5, deshalb als Zwischenschnitt neben Vorhaben 1.
- **Brief**: [`docs/refactor/twin-fingerabdruck/AGENT-BRIEF.md`](refactor/twin-fingerabdruck/AGENT-BRIEF.md)
  (Stufe 1 Pflicht, Stufe 2 eigene PR).
- **Stufe 1 gebaut** (2026-09-09): Tor in
  `src/lib/shadow-twin/sync-engine/check-stand.ts`, Ablage im Twin-Dokument als
  `checkStand` (`src/lib/repositories/shadow-twin-check-stand.ts`), Zähler
  `wiederverwendet`/`gelesen` im Report, Schalter `erzwingen` an
  `twins_pruefen` und `abdeckung_scannen`. Sieben Tests mit gezähltem
  `getBinary` in `tests/unit/shadow-twin/check-stand.test.ts`. Stufe 2 (eine
  Anfrage statt zwei im OneDrive-Provider) entfällt nach der Messung vom
  10.09. (siehe oben).
- Neu dazugekommen:
  - **2026-09-09 — `updatedAt` war nicht überall gesetzt.** Der Fingerabdruck
    verlässt sich auf `updatedAt` des Twin-Dokuments; fünf Schreibwege setzten
    es nicht und hätten einen veralteten Plan unsichtbar wiederverwendbar
    gemacht. Nachgezogen in derselben PR: `deleteArtifactsByLanguage` und
    `deleteShadowTwinArtifact` (`shadow-twin-repo.ts`) sowie drei Wege in
    `thumbnail-repair-service.ts` (variant-Patch, sourceHash-Patch und die
    beiden Blöcke, die Artefakt-Markdown patchen).
  - **2026-09-09 — Pfadlänge gehört in die Kennung.** Das Pfad-Budget der
    Namens-Migration (Welle 5c) hängt an der Ordnertiefe, die nur der Scan
    kennt. Sie steht deshalb mit im Fingerabdruck. Folge: ein per-Datei-Check
    aus der Archiv-UI (`sourceIds`-Scope, Tiefe unbekannt) und ein
    Teilbaum-Scan rechnen für dieselbe Quelle verschiedene Stände — beide
    korrekt, aber sie verdrängen einander. Bei Bedarf messen, ob das in der
    Praxis vorkommt.
  - **2026-09-09 — `SYNC_ENGINE_VERSION` will gepflegt werden.** Die Konstante
    steht in `check-stand.ts` (nicht wie im Brief in `run-library-sync.ts` —
    das gäbe einen Import-Zyklus). Wer an `sync-plan/**` oder an dem, was
    `collect-*` einsammelt, etwas ändert, zählt sie hoch; sonst verteilt ein
    Deployment alte Pläne weiter.
  - **2026-09-09 — der `^src/`-Filter in `AGENTS.md` war falsch, `ci-main` 515
    ist daran zerbrochen.** Dort stand, die restlichen `tsc`-Treffer lägen in
    `tests/**` und der Next-Build prüfe sie nicht. Er prüft sie: `tsconfig.json`
    zieht mit `**/*.ts` auch `tests/**` ein. Die zwei neuen Pflichtfelder am
    `LibrarySyncReport` brachen `report-merge.fixtures.ts` — grün bei `pnpm test`,
    `pnpm lint` und `tsc | grep '^src/'`, rot erst im Docker-Build auf `master`.
    Dass ältere `.test.ts`-Fehler den Build passieren lassen, trägt nicht: Next
    meldet den ersten Fehler, den es findet. `AGENTS.md` ist korrigiert und nennt
    jetzt den Vorher/Nachher-Vergleich, der Pflichtfeld-Erweiterungen absichert.
    Zusätzlich ist `CoverageTotals.engineCheck` optional — gespeicherte Reports
    aus Scans vor dem Tor tragen es nicht.

## Vorrat: geplant

Ohne Reihenfolge. Vorhaben bedienen sich hier, wenn ein Punkt auf ihrem Weg liegt.

- **Ladezeiten und Nachladen** (Analyse
  [`ladezeiten-und-nachladen`](analysis/ladezeiten-und-nachladen.md), 07.12.):
  Gebaut L1 (Grundstock jeder Seite 3,1 → 1,2 MB: Markdown und
  Code-Hervorhebung erst bei Bedarf, Symbole einzeln, nur die aktive Sprache,
  Anlage-Assistent nachgeladen) und L3 (Punktwolke ruht, achtet „weniger
  Bewegung"). Geplant: L0 Messung auf einem schwachen Rechner (Owner), L2
  Bilder nie größer ausliefern als gezeigt, L4 Seite kommt fertig vom Server,
  L5 schlanke Schale für öffentliche Seiten. L6 (gebaut 07.12.) und L7
  (gebaut 08.12.) gehören zur Stufe 3
  (Plan [`offline-desktop`](plans/geplant/offline-desktop.plan.md),
  „Leicht bleiben")
- **Reste aus Vorhaben 1 AECED**: Live-Nachweis des
  Story-Modus in App und fremder App (`view="story"`, D6b/D6c); D6d toten
  App-Chat (`ChatPanel` ohne Montagepunkt) entfernen; D0 Abnahme des
  Klickmodells in Figma (Plan
  [`story-dreiteilung-fragenchronik`](plans/story-dreiteilung-fragenchronik.plan.md));
  der Galerie-Loader könnte fehlende PDF-Transkripte selbst anstoßen
  (Job-Kette); Manifest der fremden App zur Laufzeit aus der öffentlichen
  Dokument-API (vom Owner am 17.11. aufgerufen, erster Gang nur Karten und
  Methoden; gebaut: Medienverzeichnis `media_names`/`media_urls` in der
  Lesersicht, damit Bildfelder einer Vorlage eine öffentliche Adresse
  bekommen; geplant: betroffene Dokumente neu indexieren, übrige Inhaltsarten
  in einem zweiten Gang)
- **Common-UX-Bühne hinter der Fragen-Sektion** (Plan
  [`commonux-buehne-fragen-sektion`](plans/commonux-buehne-fragen-sektion.plan.md), 21.11.):
  hinter der Sektion `layout=story` liegt die Bühne aus dem Bündel
  `@commonux/player` (Repo commoning-methods), blass und ohne Schrift, die
  Belege als Kreise hinter ihren Zitatmarken; ein Symbol wechselt in den
  Bühnen-Modus. Die Bühne liegt neben der Sektion, die Sektion meldet Gespräch
  und Lage der Marken über `WebsiteStoryGastgeber`. Gebaut 21.11.: K1 (Bündel
  0.2.0 unter `vendor/`, Abhängigkeit, `COPY vendor` im Dockerfile, Wächter
  `docker-datei-abhaengigkeiten.test.ts`) und P3 (Antwort → Gespräch als
  reine Funktion `gespraechAusStory` in `@ks/module-website`, Typ-Abgleich mit
  dem Player als Test), die Aufführung mit acht Masken und P4 (Lesen über
  der Bühne: die Karte der Sektion ist das Fenster der Ebene, Marken im Ton
  ihres Belegs, Lage der Marken gemessen; vorläufig nur mit `?buehne=an`
  in der Adresse, im Browser an einem Prüfstand angesehen, nicht in der
  laufenden App) K4 (Symbol im Kopf der Karte: Kreise zur Bühne, drei
  Linien zurück zum Text; Zustand in `?buehne=`) und K3 (Schalter je Library
  `publicPublishing.stageEnabled`, voreingestellt aus; Formular „Öffentlich"
  und Brücke 2.78.0). Gemergt bis K4 (#469). Owner 22.11.: Die Bühne wird
  in KnowledgeScout wieder ausgebaut, der Teppich der Dokumente ersetzt sie
  (Welle T0b im Plan `teppich-der-dokumente`); Abnahme entfällt. Der Nachweis
  `/commonux-nachweis` (Entwurf #463, Bündel 0.1.2) ist damit überholt
- **Teppich der Dokumente** (Plan
  [`teppich-der-dokumente`](plans/teppich-der-dokumente.plan.md), 22.11.):
  hinter der Fragen-Sektion liegt jedes Dokument der Library als Punkt an
  seinem festen Platz; beim Fragen schwärmen die Punkte, die zitierten fliegen
  als Belege rechts neben die Antwort. Gemacht: Analyse, Klickmodell
  (`plans/assets/teppich-der-dokumente-prototyp.html`), Plan mit Wellen T0–T4,
  kein Code; Owner-Entscheide E1–E5 am 22.11. (der Teppich ersetzt die
  Common-UX-Bühne, Zeit nach rechts und Ähnliches beieinander, Punktgröße
  nach Umfang, zuerst nur die Fragen-Sektion, auch im Embed); T0b gebaut
  22.11. (Player-Bündel, Bühnen-Ebene der App und Schalter `stageEnabled`
  ausgebaut, Brücke 2.79.0, Skript `scripts/remove-stage-enabled.ts` für
  gespeicherte Schalter); T1 gebaut 22.11. (Auftrag `doc-teppich` mit
  Lage-Regel, Route `GET /api/chat/<id>/teppich`, Brücke 2.80.0
  `teppich_berechnen`); T2 gebaut 22.11. (Canvas hinter der Fragen-Sektion,
  Schalter `publicPublishing.carpetEnabled`, Brücke 2.81.0, Embed-Prop
  `carpet`). Geplant: das Skript aus T0b in Dev und Prod laufen lassen, Teppich
  an einer echten Library berechnen und ansehen, Bilder je Sekunde messen
  (E6); T3 gebaut 22.11. (Schwarm mit Mindestdauer, Belege fliegen neben
  die Karten von `cards=column`, Faden, Sternbild mit Ringen; in Dev angesehen).
  T4 gebaut 22.11. (Suchstufen mit zwei Stufen); seit 28./29.11. Graph- und
  Zeit-Anordnung, Nachbarn und Teppich ziehen nach Änderungen am Index von
  selbst nach. **Owner 29.11.: auf der Startseite abgenommen**; im
  Story-Modus gibt es den Teppich nicht, das bleibt vorerst so. Rest: die
  Messung der Bilder je Sekunde (E6) und der Lauf von
  `scripts/remove-stage-enabled.ts` sind nicht belegt
- **Startseite als einbettbare Komponente** (Plan
  [`startseite-als-embed`](plans/startseite-als-embed.plan.md), 18.11.):
  `KnowledgeScoutSite` in `@ks/embed` zeigt die Website-Startseite mit
  Fragen-Sektion und Galerie-Band; Wege hinaus (Galerie, Story, andere Seiten)
  sind Links der Container-Anwendung (`hrefFor`). Bausteine ziehen dafür in
  ein Paket `@ks/module-website`. Wellen WE0–WE5; Owner-Entscheide A–E am
  18.11. nach Empfehlung. Gebaut (alle 18.11.): WE0 (Explorer startet mit
  Dokument, Liste oder Frage; Übersetzer
  `ksZielAlsParameter`/`ksEinstiegAusParametern`), WE1 (Paket
  `@ks/module-website` mit den Regeln der Startseite), WE2 (Bausteine und
  Navigation `WebsiteNavigation`, App-Hülle `WebsiteLandingLive`), WE3
  (Fragen- und Themen-Sektion im Paket, Gastgeber der App), WE4
  (`KnowledgeScoutSite`, Schriften im Paket, CORS für populäre Fragen).
  Bündel `@ks/embed` 0.2.0 mit der Startseite gebaut und an die Partner-App
  übergeben (21.11.; 0.1.0 enthielt sie nicht).
  Bündel 0.3.0 (21.11.): `documentsViaHrefFor` fragt `hrefFor` für Dokumente
  jeden Typs (nur bei `null` öffnet die eigene Detailansicht), `navigate`
  übernimmt Klicks ohne Link; in der Partner-App im Browser gesehen.
  Geplant: WE5, der Nachweis in der Partner-App (Ort des Menüpunkts „Fragen"
  legt der Owner fest); live noch offen: Antwort mit Belegen in der
  Fragen-Sektion, Vorschau im Archiv
- **Sitzungen: Sichten statt Kopien, Befunde statt Hoffen** (Plan
  [`sitzungen-sichten-und-befunde`](plans/geplant/sitzungen-sichten-und-befunde.plan.md),
  08.11.): Sitzungsbelege (`type: chatverlauf`, Vorlage `chatverlauf-de`)
  bekommen eine erzeugte Chronik `Organisation/SITZUNGEN.md` und einen Block
  „Sitzungen" je BERICHT.md aus den Transformationen in MongoDB (S1), dazu
  fünf Sitzungs-Befunde im Abdeckungsscan (S2) und einen kürzeren Skill (S3).
  **S1 gebaut 08.11.** (Brücke 2.67.0: `sichten_regenerieren` mit `sichten`,
  neu `sitzungen_block_schreiben`; Owner-Entscheide E1–E4 im Archiv-Konzept),
  Live-Abnahme im Archiv offen; S2 und S3 geplant. **Fortsetzung 15.11.:**
  Register aller Sitzungen in MongoDB, Reiter „Sitzungen", `sitzung_abschliessen`
  (Plan [`sitzungen-register`](plans/geplant/sitzungen-register.plan.md),
  Wellen R1–R4). **R1 gebaut 15.11.** (Brücke 2.71.0: `sitzungen_melden`,
  `sitzungen_auflisten`, `sitzung_setzen`, Abgleich in den Sichten-Läufen;
  E1 und E5 nach Vorschlag), gemergt und live abgenommen (#439, Fix #440,
  2.71.1; 241 Zeilen). **R2 gemergt** (#442, Fix #443, 2.72.1; Register
  477 Zeilen). **R3 gebaut 15.11.** (Brücke 2.73.0): Reiter „Sitzungen" nach
  Figma, Routen GET/PATCH, Reiterleiste unabhängig vom Report (W8); Teil B
  der Arbeitsliste trennt Cowork (ohne Export-Vermerk) und Chat (mit) — nach
  dem Merge `sitzungen_importieren` einmal mit `nurVorschau: false` laufen
  lassen. **R4 gebaut 15.11.** (Brücke 2.74.0): `sitzung_abschliessen` —
  Beleg prüfen bzw. anlegen, Register-Zeile (umschlüsseln, melden), Job
  `chatverlauf-de`, Folgeaufrufe für den Skill (E7); große Belege nur per
  Dateiverweis (E8). **R4b gebaut 16.11.** (Brücke 2.75.0):
  `sitzung_eintragen` setzt EINE Sitzung ohne Scan in Block und Chronik
  (ersetzt zwei volle Läufe je 90–100 s im Abschluss), der Teilbaum-Block
  behält Querverweise von außen, `bruecke_info` gekürzt. Offen: Skill auf
  den Kurzweg umstellen (S3: keine Notiz-Kopie, keine Verweiszeile),
  Live-Abnahme. E2–E4, E6, E14 beim Owner. Danach Sitzungen im
  Chatbot befragbar: Wortlaut des Owners und Notiz als zwei Einträge, `authors`
  an Diktaten und eigenen Texten (Plan
  [`sitzungen-befragbar`](plans/geplant/sitzungen-befragbar.plan.md), R5a–R5c;
  R5b ohne Code, jederzeit möglich; Entscheide E9–E13). Am Code geprüft
  29.11.: S2 (Sitzungs-Befunde), S4 (`sitzung_mailen`) und R5a (Wortlaut)
  sind nicht gebaut. Der Owner will den ganzen Weg noch einmal im Betrieb
  prüfen, bevor weitergebaut wird
- **Von Menschen geprüfte Veranstaltung**, Rest (Plan
  [`von-menschen-gepruefte-veranstaltung`](plans/von-menschen-gepruefte-veranstaltung.plan.md);
  die Marker im Plan sind veraltet): P3a, P3b (Reiter „Korrektur") und P6
  (Optionen im Dialog „Aufbereiten & Publizieren", `pipeline-sheet.tsx`)
  sind gebaut; das Korrigieren von Transkripten hat der Owner am 29.11. als
  abgenommen gemeldet. Übrig: P5 Wizard-Schritt `reviewTranscript` (nicht
  gebaut); P4 Vorlage (Plan-Stand lag ungemergt auf
  `claude/p4-vorlage-abnahme`, am 29.11. nicht neu geprüft)
- **Prompt-Inspektion der Transformation** (Plan
  [`prompt-inspektion-transformation`](plans/prompt-inspektion-transformation.plan.md)):
  Prompt-Protokoll je Transformation, Vorschau ohne Modellaufruf,
  Anzeige in der Datei-Vorschau, Brücken-Werkzeug. Nichts gebaut (am Code
  geprüft 29.11.); I1 und I1b liegen im Secretary-Repo. Nicht zu verwechseln
  mit der Prompt-Info an den Antworten der Fragen-Sektion (gebaut 01./02.12.,
  siehe „Erledigt"): Die zeigt den Aufbau einer Chat-Anfrage, nicht den
  Prompt einer Transformation
- **Branches aufgeräumt** (13.10., Owner-Auftrag): 22 Remote-Branches
  gelöscht (überholte und solche, deren Inhalt vollständig in master liegt)
  und 221 lokale (168 in master, die überholten aus der Durchsicht, 47 aus
  der Zeit vor der Bereinigung vom 09.09. ohne Remote, der gemergte Branch
  von #385). Alle sind beim Owner gesichert im ignorierten Ordner
  `backups/` als `branches-geloescht-2026-10-13.bundle` mit Kopfliste; ein
  Branch kommt mit `git fetch <bundle> <ref>:<ref>` zurück. Branches, die in
  einem Worktree ausgecheckt sind, blieben stehen (darunter
  `claude/umzug-1-chat-vokabular`). Remote bleiben vier, zu entscheiden:
  `claude/lucid-planck-b9i6gj` (Grundlage für Teil A des Speicher-Plans,
  bleibt bis A1), `claude/handover-bruecke-library-setup-7fdbb4`
  (App-Passwort direkt nachtragen, fertig, wird von Teil A überholt) und
  die beiden Vorlagen-Branches der Partner-Library vom 14.09. und 18.09.
- **Wunschliste 8 „Dateien über Library-Grenzen nachvollziehen"** (Stand
  13.10.: W8-4 #382, W8-1 #383 und W8-2 #384 gemergt, Werkzeugsatz 2.50.0;
  W8-3 `familie_uebergeben` gemergt (#387, Werkzeugsatz 2.52.0), Live-Prüfung
  mit zwei Libraries steht aus; die Skill-Patches liegen beim Archiv) (Cowork,
  2026-10-13, im Archiv unter `24.09 KnowledgeScout/2026-10-13 Wunschliste 8 -
  …md`; Programmiersicht und PR-Schnitt in
  [`plans/dateien-ueber-library-grenzen.plan.md`](plans/dateien-ueber-library-grenzen.plan.md),
  geprüft gegen den Code am 13.10.). Vier PRs in dieser Reihenfolge: W8-4
  `libraries:` im Bericht + Befund `library_ohne_vorhaben`; W8-1 Quellkennung
  am Twin (`sourceContentHash`, nicht `source_hash`, weil
  `binaryFragments[].sourceHash` schon belegt ist); W8-2 `quelle_suchen` über
  alle eigenen Libraries + `moeglicherweiseIn` an `quelle_verschwunden`; W8-3
  `familie_uebergeben` mit Verweis-Datei, nie löschen, Vektoren nie kopieren.
  **Vor PR 4 acht Owner-Entscheide** (Abschnitt 4 des Plans). Abschnitt 6
  legt die Grundlage für Adressen über Library- und Instanz-Grenzen fest
  (`[[@<slug>/<pfad>]]`, Slug je Library, Verzeichnis mit Heimat lokal/fremd,
  Auflöser mit drei Antworten); gebaut wird davon jetzt nur Slug, Parser und
  Verweis-Erkennung, der Klick und die Föderation sind reserviert (ADR 0009).
  Die Skill-Patches bleiben im Archiv.
- **Wunschliste 6 „Zustand und Verlauf trennen"** (Cowork, 2026-09-18, Owner-Auftrag
  per Handover; Plan: [`plans/zustand-und-verlauf-repo-bericht.plan.md`](plans/zustand-und-verlauf-repo-bericht.plan.md)).
  Code **erledigt** (Werkzeugsatz 2.30.0): Befunde `bericht_zu_lang`,
  `status_zu_lang`, `bericht_ueberholt`, `verlauf_fehlt`,
  `entwicklung_unberichtet`; Schwellen `agentView.berichtMaxBytes`
  (`{anwendung, plattform}`), `statusMaxZeilen`, `ueberholtNachTagen`;
  `berichtBytes` je Vorhaben; `datei_lesen` mit `bereich: gliederung`;
  Größenhinweis der Schreibwerkzeuge bei `BERICHT.md`;
  `bericht_unvollstaendig` folgt den Verweisen (Tiefe 1); `type: notiz |
  verlauf` im Twin-Contract; `repo_stand_commit` (Alt-Name `repo_stand`
  bleibt lesbar). **Offen:** Live-Messung der Scan-Dauer (der Scan liest jetzt
  die vom Bericht verlinkten Markdown-Dateien des Vorhabens mit, höchstens 40
  je Bericht, 4 parallel); Schwellen in den Library-Einstellungen setzen;
  Skill `repo-bericht` und Archiv-Nachzug (Pakete 2 und 3 des Plans)
- **Wunschliste 5 „Wissen und Zustand auseinanderhalten"** (Cowork, 2026-09-09,
  im Archiv unter `24.09 KnowledgeScout/2026-09-09 Wunschliste 5 - …md`; Belege am
  Code geprüft). Fünf Punkte, zwei Schnitte:
  - Schnitt 1 **erledigt** (Owner-Go 09.09., Werkzeugsatz 2.28.0): A1
    `themen_setzen` weist unbekannte Themen ab (`thema_unbekannt`, Vorschläge,
    Schalter `neuesThemaErlauben`); B1 Befund `sicht_veraltet`
    (`sicht-regel.ts`, nur Library-weiter Scan); C1 Befund `repo_veraltet`
    (`repo-frische.ts`, `repo-regel.ts`) mit Frontmatter `repo_stand_am` +
    optional `repo_stand` und Library-Schwelle `agentView.repoMaxRueckstandTage`.
    **Archiv-Nachzug durch Cowork:** die beiden Felder in
    `Organisation/Aufraeumen/Konventionen.md` aufnehmen und in den vier
    Berichten mit `repo:` setzen; Schwelle in den Library-Einstellungen
    eintragen, sonst bleibt `repo_veraltet` stumm. Nicht gebaut: die
    Repo-Spalte in der Aktuell-Sicht der Werkbank (C1-Wunsch, UI)
  - Schnitt 2 **erledigt** (Werkzeugsatz 2.29.0): B3a `themen_setzen` nimmt
    jeden Ordner unterhalb des Vorhabens und legt mit `indexAnlegen: true`
    eine fehlende `_INDEX.md` nach Vorlage an (bewusst OHNE
    `bearbeitungsstand` — der bleibt `stand_setzen`, und ein geratenes
    `ungesichtet` würde das Gap-Budget alle Befunde des Teilbaums
    zusammenfassen lassen); B3b Stapel über `folderIds` (bis 30 Ordner,
    dieselbe Liste, ein gescheiterter Ordner bricht nichts ab,
    `themen-stapel.ts`); B3c Befund `thema_fehlt` (`thema-regel.ts`, Cowork ·
    warning, ab `bearbeitungsstand: erschlossen`, nur unterhalb eines
    Vorhabens, nur bei gepflegtem `agentView.themen`).
    **Archiv-Nachzug durch Cowork:** Themen an den Ereignisordnern der
    aktiven Vorhaben vergeben — sonst bleibt der Befund nur eine Liste
  - Zurückgestellt: B2 Repo-Verweise prüfen — der Dienst hat keinen Zugriff auf
    `~/projects/`; erst mit lokaler Hülle (M7) sinnvoll. C2 ist keine
    Code-Änderung (Feld `arbeitsstand`, Konventionen-Datei im Archiv)
  - Neu dazugekommen 2026-09-09 (bei B3c gemessen): Ein Ereignisordner ohne
    `_INDEX.md` erklärt keinen Stand und bleibt für `thema_fehlt` stumm; ob
    `index_missing` dort greift, hängt an `indexRequiredMaxDepth`. Wenn die
    Themenvergabe flächig laufen soll, die Tiefe je Library prüfen
  - Neu dazugekommen 2026-09-09: Ein Teilbaum-Scan, dessen Wurzel selbst
    unterhalb des Vorhabens liegt, sieht kein Vorhaben und meldet
    `thema_fehlt` nicht (dieselbe Grenze wie `sicht_veraltet`). Der übliche
    Vorhabens-Scan sieht alles; bei Bedarf messen, ob das in der Praxis stört
  - Themendossiers als erzeugte Sicht (Teil D der Wunschliste) setzen B3 voraus
    und sind damit ab jetzt möglich — kommen in eine spätere Liste
  - Vermerk (09.09.): Beide Schnitte sind gebaut; offen bleibt nur der
    Archiv-Nachzug durch Cowork. Der gehört vor Vorhaben 3 SHF, sonst ist der
    Drift bis dahin wieder da
- Galerie-Rolle fuer angemeldete Fremde (Befund M5, 2026-09-10): `useLibraryRole`
  nimmt `accessRole ?? 'owner'`, und `ExplorerRoot` legt die angezeigte
  oeffentliche Library ohne `accessRole` in den Libraries-Atom. Ein angemeldeter
  Fremder sieht auf `/explore/{slug}` deshalb Verwaltungs-Bedienelemente; der
  Server lehnt die Aktionen ab. Fuer das anonyme Embed ohne Wirkung. Beleg:
  `refactor/modularisierung/03-audit-embed-fetches.md`
- Kosten einer Library (28./29.11.2026): Erstellen, Befragen, Datenhaltung.
  Gemacht: Konzept in Figma;
  K0 Aufbewahrung der Secretary-Metriken ein Jahr und K1 „Messbar machen“
  (Kennungen an allen Aufrufen, Lese-Route, Werkzeug
  `verbrauch_messwerte_lesen`) gemergt am 29.11.; K2 abgeschlossen (Preis je Einheit im Plan, Abschnitt 3.4; offen ein Lauf der Bildanalyse), dazu
  Schalter `ohneSpeicher` (2.96.0) und Minutenpreis der Transkription im
  Secretary. Bildanalyse seit Werkzeugsatz 2.97.0 über die Brücke startbar. K3 (Secretary: Block
  `usage` in Antworten und Rückrufen, Kostenstatus „kostenlos“) und K4 (KS speichert den
  Verbrauch je Job und Schritt in `erschliessung_verbrauch__<libraryId>`, Werkzeug
  `erschliessung_verbrauch_lesen`, 2.98.0) gebaut am 29.11., gemergt und am 30.11. in der Test-Library abgenommen
  (acht Läufe, KS und Secretary stimmen überein; offen Bildanalyse, Übersetzung, Cover,
  Offline-Modus und der Preis der Sprechererkennung — der seit 30.11. gegenstandslos ist:
  Route `audio/process-diarized` entfernt, Schalter `sprecherErkennung` aus der Brücke
  genommen, Werkzeugsatz 2.99.0; Sprecher im Reiter „Korrektur"). K7 erster Teil gebaut am 30.11.: Admin-Sicht
  „Kosten“ und die öffentliche Verbrauchsseite mit drei Reitern; Datenhaltung
  fehlt dort noch. K5 gebaut am 30.11. (Werkzeugsatz 2.100.0): Werkzeug
  `verbrauch_nachtragen` trägt die Metriken des Secretary als gemessen nach und
  rechnet den Altbestand aus gemessenen Läufen hoch (`herkunft: hochgerechnet`,
  in beiden Sichten mit „≈“ und gemessenem Anteil); nur Unit-Tests, gegen keine
  echte Datenbank gelaufen, in keiner Library ausgeführt. Nachtrag 30.11.
  (2.102.0): Transformation und Einbettung werden je Zeichen statt je Stück
  geschätzt, die Transformation stempelt `llm_model` und die Hochrechnung
  nimmt den Preis des Modells, wo er steht; Schalter `ohneQuelleAbziehen`
  (Vorgabe aus, Owner-Entscheid offen); die öffentliche Seite nennt die Mengen
  der geschätzten Teile. Nur Unit-Tests. K6 und der Rest von
  K7 gebaut am 30.11.: Kostenbelege (Seite „Belege“, nur Plattform-Admin),
  monatlicher Schnappschuss der Sammlungsgrößen (automatisch im Takt des
  Jobs-Workers, dazu von Hand), Monatskosten nach belegtem Platz verteilt —
  beim Lesen gerechnet, nicht gespeichert —, Gegenprobe für Sprachmodelle,
  „Datenhaltung im Detail“ und öffentlich die Kachel „Aufbewahren“ mit „Ein
  Jahr im Vergleich“; ohne Beleg oder Schnappschuss steht der Zustand da, nie
  0. Der Entwurf der Seite „Speicher“ ist darin aufgegangen. Nur Unit-Tests,
  gegen keine echte Datenbank gelaufen, nicht im Browser angesehen; die
  Rechnung als Datei fehlt. Geplant: Abnahme von K5 und K6 an echten Daten,
  die Annahmen aus K6 vom Owner bestätigen lassen (O7, O9), Rechnung als
  Datei; Plan über KS und Secretary:
  [`verbrauch-der-erschliessung`](plans/geplant/verbrauch-der-erschliessung.plan.md)
- „Unser Wissen“ statt Auftrags-Panel (Owner 20.11.2026, Plan vom 06.12.):
  eine Übersicht über alle Libraries einer Person, die die Größe des Wissens
  zeigt (Dokumente für alle, grober Textumfang aus den Textbausteinen), was
  es bewirkt, was gerade dazukommt und was auf die Person wartet; der
  Rechenaufwand steht im Kleingedruckten, ein Anzeiger in der Kopfleiste ist
  auf jeder Seite da. Gemacht: Entwurf in Figma (Variante C), gerechte
  Platzvergabe je Library (#466), Plan. Kein Code. Geplant: Wellen W1–W6,
  das alte Panel fällt erst mit W6 weg; Entscheide O1–O6 beim Owner, W1 und
  W2 brauchen keinen davon. Plan:
  [`unser-wissen`](plans/geplant/unser-wissen.plan.md)
- Mehrsprachigkeit DE/IT/EN (Naturmuseum): ADR 0010 Retrieval-Profile plus
  der stille Sprach-Rückfall A1 aus `docs/refactor/shadow-twin-deterministic/`
- Erfassung (reserviert für Vorhaben 3): ADR 0003, Welle 3-VI, Alt-Endpunkte, Roadmap Plan 2a
- Tamera: generische PDF-Upload-Strecke abnehmen, ein Tag
- Shadow Twin: deterministic B1 (Bilder-Registrierung), B2 (Provider-Cache-Key,
  Provider wird ~43× pro Verzeichnis gebaut), sync-konsolidierung (ein Schreibpfad statt vier)
- `docs/refactor/cover-image-deterministic-flow/`, 11 Schritte, keiner gebaut
- Klimamaßnahmen: Mapper-Paritätstest (Welle-4-Backlog); LLM-bereinigte Summe
  als dritte Zahl in Fußzeile und Graph-Panel (Stufe 3d des Summen-Plans)
- DIVA-Texturen Stufen 4 bis 7 (Galerie-Verifikation, Korrektur-Lauf, Persistenz, Migration)
- Storage über MCP, Rest aus ST1–ST4: Coverage-Nachführung nach Ordner-Umzug;
  Job-Modus für Scans über dem 60-Sekunden-Limit (Q7) — der Twin-Fingerabdruck (Zwischenschnitt) nimmt den meisten Läufen den Grund; danach neu messen
- Modularisierung: M6 Oldies-SiteConfig, M7 `@ks/module-agent-view`, M8
  Föderation (ADR 0009) + Retrieval-Profile (ADR 0010), `apps/`-Ebene
- **Library-Lebenszyklus, die Datei ist die Wahrheit** (ADR 0015, Owner 05.12.):
  [`plans/geplant/library-lebenszyklus.plan.md`](plans/geplant/library-lebenszyklus.plan.md).
  Gemacht (Stufe 1, erste Welle, 05.12.): Library-Datei
  `.knowledgescout/library.json` mit Contract `library-datei-format`,
  Vorlagen-Datei unter `templates/` maßgeblich, `persistToFilesystem`
  Pflicht, Brücke 2.110 (`verzeichnis_pruefen`, `verzeichnis_schreiben`).
  Gemacht (Stufe 1, zweite Welle, 05.12.): Embedding-Dateien
  `emb-<anbieter>-<modell>.bin` im Twin-Ordner mit Contract
  `embedding-datei-format`, Veröffentlichungsstand im Frontmatter der Twins
  (`indexed`, `publication_status` …), `instanzdaten_exportieren` mit Contract
  `instanzdaten-export-format`, Brücke 2.111.
  Gemacht (Reste aus Stufe 1 und Stufe 2, 05.12.): Ingest und Publizieren
  ziehen Embedding-Datei und Frontmatter selbst nach, Alt-Reste neben der
  Quelle melden und auf Schalter aufräumen, `bibliothek_aus_verzeichnis`
  (Einstellungen, Vorlagen, Twins, Index ohne Sprachmodell) und
  `instanzdaten_importieren`, Brücke 2.112.
  Geplant: Bestandslauf in Dev und Prod (`scripts/verzeichnis-bestand.ts`,
  Owner), Probe „bestehende Library in leerer Instanz aufbauen und
  vergleichen", Souveränitäts-Probe in CI (E21)
  Gemacht (Stufe 3, 06.12.): Domänen der Desktop-Instanz festgelegt und
  Repo-Naht geschlossen (Plan §11, #573); Welle P1: `templates`,
  `llm_models`, `erschliessung_verbrauch` mit zweiter Umsetzung in SQL
  hinter denselben Repos, Wahl über `KS_DB_MODE` (Server `mongodb`);
  Welle P2: `libraries` in SQL (Konto und Library mit Besitzer), geteilter
  Zugang als Fähigkeit (Plan §11.6, #581); Wellen P3–P5 in einem
  Sammel-PR: Sterne, Kommentare, Chats, Fragen-Log, Story-Perspektiven
  und Erfassungs-Assistent (§11.7), Aufträge und Worker-Herzschlag mit
  Holen ohne Doppelvergabe (§11.8), Twin-Index und Transkript-Abschnitte
  (§11.9); Migrationen 0003–0005. Welle P6 (07.12., PR offen): Index je
  Library in SQL (Meta, Abschnitte, Kapitel, Facetten, Galerie mit Sternen
  und Kommentaren, exakte Vektorsuche mit pgvector), Index-Ort statt
  Sammlungsname und Filterbeschreibung statt MongoDB-Filter an der
  Repo-Grenze (§11.10); Migration 0006. Welle O3 (07.12., PR offen):
  Desktop startet lokal ohne Anmeldung, eigene Datenbank im Datenordner,
  Migrationen vor dem ersten Fenster, kein Einrichtungsfenster, erste Library
  mit Speicher `local`, Funktionen mehrerer Nutzer ausgeblendet und gesperrt,
  Pool je Installation, fehlende Secretary-Verbindung meldet der Auftrag
  (Plan `offline-desktop` §6 O3, „Gebaut“). Zielbild Betriebsarten
  freigegeben (Z0, 07.12.), E4 als dritte Form entschieden. Welle O4
  (07.12., gemergt #590): „Mit einer Web-Instanz verbinden“ ohne Neustart —
  Datenort je Library als Gerüst (`src/lib/db/datenort.ts`), Geräte-Schlüssel
  je Gerät (nur Prüfwert auf dem Server, einzeln widerrufbar, getrennt vom
  MCP-Schlüssel), Fern-Route mit Rechteprüfung je Aufruf, Einstellungen →
  Verbindung in der App, Libraries der Web-Instanz als „verbunden“ gelistet;
  Öffnen sagt, dass es mit H2 kommt (= H0+H1 aus
  `analysis/helfer-schnittstelle-pruefung.md`). Welle L6 (07.12., PR
  offen): Server-Code aus dem Browser-Bündel — Speicher-Fabrik in Browser-
  und Server-Teil, `server-only` an Treibern, Repositories, Datenbank und
  Verbindung, Treiber-Ausnahmen in `next.config.js` gestrichen, Gewichts-Test
  des Grundstocks (höchstens 1.060 KB, keine Treiber im Browser; Analyse
  `ladezeiten-und-nachladen` §13 „Nach L6“). Welle H2 (07.12., gemergt
  #594): Verbundene Library lesen und öffnen — lesende Fern-Aufrufe mit
  Rechteprüfung je Aufruf, dritte Umsetzung „über die Web-Instanz“ für
  Index, Twin-Index, Vorlagen, Modelle, Chats und Sterne; Öffnen in der App,
  sichtbar „nur lesen“; Datenort über Neustarts in der verschlüsselten
  Verbindungsdatei (Plan `offline-desktop` §6, „Gebaut (H2)“). Welle H3
  (07.12., gemergt #595): Verbundene Library schreiben — schreibende
  Fern-Aufrufe für Sterne, Chats, Fragen, Twin-Index, Index mit Vektoren und
  Verbrauch, Rechte je Aufruf (Eigenes für Lesende, Mitgestalten für
  Besitzerin und Co-Creators), Index-Filter nur als geprüfte Beschreibung;
  Sterne in der App frei, Fragen stellen sichtbar gesperrt (hängt an Q2);
  Befund `isCoCreatorOrOwner` als Entscheid E14 (Plan §6 „Gebaut (H3)“, §8).
  E14 geschlossen (07.12., gemergt): Mitgestalten heißt Besitz oder
  aktive Co-Creator-Rolle, Leserinnen bekommen bei Sternen, Kommentar-
  Moderation, Einreichungen, Inbox-Medien und Neuberechnungen 403; Lesen
  bleibt. Gleicher Fehler in `isModeratorOrOwner` als E15 beim Owner;
  geschlossen in der Sicherheitswelle vom 20.12. (Vorhaben 5, vor BR2):
  Owner heißt Besitz; Galerie-Publizieren, -Entfernen, Übersetzungen,
  Fragen-Log und Entwürfe sind Mitgestalten, Zugriffsverwaltung und
  Event-Moderation bleiben bei der Moderation, Anmeldepflicht prüft Lesen.
  Welle H4 (08.12., gemergt): Aufträge einer verbundenen Library über
  die Web-Instanz — eigene Aufträge ansehen (Lesen), abbrechen und neu
  einreihen (Mitgestalten); ausgeführt vom Worker der Web-Instanz mit deren
  Secretary; Auftrags-Panel mit Klartext; neue Aufträge bleiben laut gesperrt
  (H3b, E10).
  Entscheide 08.12.: E10 — der Secretary bekommt Dateien vom Gerät mit einem
  Ticket der Web-Instanz, kein Secretary-Zugang auf Geräten (PR #598 mit
  Zugang aufs Gerät wird nicht gemergt); E16 — Freigabe je Datei „intern“
  oder „öffentlich“, der Kreis kommt von der Library (Plan §6 „T1–T2“,
  „F1–F4“).
  Welle T2 (08.12., gemergt #600): Web-Instanz stellt Secretary-Tickets aus
  (Fern-Aufruf `secretary.ticket`, Mitgestalten), das Gerät ruft den
  Secretary damit und holt mit dem Abholschlüssel ab; eigener Secretary von
  Hand und Wiederaufnahme aus PR #598 übernommen; im Secretary-Repo T1
  (#61) und T1b (#62, Text-Routen, Audio und Video als Auftrag) gemergt,
  T1c (`/api/rag/embed-text` mit Ticket, E17 a) in Arbeit;
  nicht live geprüft (Plan §6 „Gebaut (T2)“).
  Welle F1 (08.12., gemergt #601): Freigabe je Datei — Feld `freigabe` im
  Frontmatter von Transkript und Transformation (fehlt = öffentlich),
  Schalter im Dialog „Aufbereiten & Publizieren“, Mindest-Freigabe der
  Library in Einstellungen und `library.json`, Prüfung auf dem Server;
  „intern“ bleibt bis F3 gesperrt (Plan §6 „Gebaut (F1)“).
  Welle F2 (08.12., gemergt #602): Extrahieren ohne Medienablage bei
  „intern“ — Bilder und Seitenbilder bleiben im Twin-Ordner (Fragmente mit
  Datei-Kennung, relative Pfade), Wächter in `uploadBinaryFragment`; alle
  Wege entscheiden die Freigabe mit derselben Regel (Start-Route speichert
  sie am Auftrag, Writer für Wege ohne Auftrag); Brücke 2.116.0 mit
  Parameter `freigabe`; Medien-Aufbau lädt Kopien interner Dateien nicht
  hoch. `INTERN_GEBAUT` bleibt aus, F3 schaltet frei (Plan §6 „Gebaut (F2)“,
  „Nicht gebaut (F2)“).
  Welle F3 (08.12., gemergt #604): „intern“ ist wählbar.
  Transformation ohne Cover, Ingest und Publizieren nur mit Text,
  Metadaten und Vektoren; einzeln freigegebene Bilder
  (`freigegebene_bilder`) gehen als einzige in die Medienablage; Secretary
  ohne Zwischenspeicher; interne Dateien sieht in Galerie und Chat nur der
  Kreis der Library, kein Bild in der Galerie (E16-Punkte nach
  Empfehlung entschieden); Brücke 2.117.0 (Plan §6 „Gebaut (F3)“,
  „Nicht gebaut (F3)“).
  Welle F4 (08.12., gemergt #608): Wechsel der Freigabe — Knopf im Dialog,
  Route `freigabe/wechsel` (Mitgestalten), Brücke 2.118.0
  `freigabe_wechseln`; öffentlich → intern nach Rückfrage: Twins und
  Lesersicht ohne tote Adressen, dann Löschen in der Medienablage außer
  einzeln freigegebenen Bildern, Ingest neu; intern → öffentlich nur, wenn
  die Mindest-Freigabe es erlaubt, Ingest lädt nach; nicht live geprüft
  (Plan §6 „Gebaut (F4)“, „Nicht gebaut (F4)“).
  Welle H3b (08.12., gemergt #603): Dateien bei den Helfern — Speichertyp
  `helfer` (Web-Instanz ohne Speicherzugang), Ordner je Rechner in der
  verschlüsselten Verbindungsdatei, Kennungsprüfung per Stichprobe bei
  jedem Öffnen (abweichend = gesperrt mit Klartext, ohne Schreiben), danach
  Archiv, Library-Datei und Vorlagen schreiben; E12 „bauen mit Prüfung,
  Messung am Ende“; nicht live geprüft (Plan §6 „H3b“).
  Welle L7 (08.12., gemergt #606): Desktop-Start ohne Warten — Startfenster
  sofort, danach Migrationen, Server und Oberfläche mit Schritt-Anzeige;
  scheitert ein Schritt, zeigt das Startfenster Grund und Protokoll statt
  eines leeren Fensters; mit `KS_AUTH_MODE=lokal` gebaut (Installer) liegt
  Clerk nicht im Bündel (Plan §6 „Leicht bleiben“, „Gebaut (L7)“).
  Welle H4b-1 (08.12., gemergt #607): Aufträge auf dem Gerät — für eine
  verbundene Library mit Dateien bei den Helfern transkribiert das Gerät
  Audio und Video selbst (Auftrag in der Datenbank des Geräts, Pool der
  Installation, Secretary per Ticket, Ergebnis über Twins und Verbrauch an
  die Web-Instanz); alles andere bleibt laut gesperrt; nicht live geprüft
  (Plan §6 „H4b“).
  Welle H4b-2 (08.12., gemergt #609): PDF und Office auf dem Gerät — Teile
  beim Secretary abholen und eingebettet an die Rückruf-Route; Bilder
  öffentlicher Dateien über `medien.bildHochladen` in die Medienablage der
  Web-Instanz (bei „intern“ nichts); Trace und Löschen im Panel für
  Aufträge des Geräts; nicht live geprüft (Plan §6 „H4b“, „Gebaut (H4b-2)“).
  Welle H4b-3 (09.12., gemergt #610): Transformation (Vorlage) auf dem
  Gerät — `/api/transformer/template` mit Ticket der Web-Instanz, ohne
  gesperrte Optionen; Audio und Video mit Ticket als Auftrag nach Secretary
  T1b; Twins wie bei H4b-1/2 an die Web-Instanz; Cover-Bild erzeugen
  gesperrt; nicht live geprüft (Plan §6 „Gebaut (H4b-3)“).
  E17 entschieden (09.12.): (a), der Index einer Büro-Library liegt an der
  Web-Instanz.
  Welle H4b-4 (09.12., Zweig `claude/h4b4-index-geraet`): Index auf dem
  Gerät — Einbettungen per Ticket an `/api/rag/embed-text` (braucht
  Secretary T1c), Abschnitte und Vektoren über die Leitung in den Index der
  Web-Instanz; Modell und Dimension auf beiden Seiten geprüft; „intern“ wie
  an der Web-Instanz, Abschnitte erst als Entwurf, Status aus dem
  gespeicherten Meta-Dokument; Bilder an die Web-Instanz, Original und
  Anhänge noch nicht; nicht live geprüft (Plan §6 „Gebaut (H4b-4)“).
  Welle H6a (11.12., Zweig `claude/h6-bruecke-ueber-das-geraet`, E22,
  Nachtrag ADR 0008): Brücke über das Gerät — Aufrufe der Brücke für eine
  Büro-Library gehen über eine Warteschlange an ein verbundenes Gerät der
  Person (Long-Poll, kein Ausweichen, `ausgefuehrtAuf`); auf dem Gerät laufen
  die lesenden Speicher-Werkzeuge; nicht live geprüft (Plan
  [`bruecke-ueber-das-geraet`](plans/geplant/bruecke-ueber-das-geraet.plan.md) §9).
  Welle H6b (11.12., Zweig `claude/h6b-bruecke-schreiben-auftraege`):
  schreibende Speicher-Werkzeuge, `quelle_erschliessen` und die
  Auftrags-Werkzeuge über das Gerät, Recht je Werkzeug vor dem Weiterleiten,
  Protokoll an der Web-Instanz, `job_status` mit `libraryId`; nicht live
  geprüft (Plan §10).
  Welle H6c (11.12., Zweig `claude/h6c-transformation-geraet`):
  `transformation_starten` über den Auftragsbauer des Dialogs, dazu
  `artefakt_lesen`, `twins_pruefen`, `index_aktualisieren` über das Gerät;
  nicht live geprüft (Plan §11).
  Geplant: Live-Prüfung H6 über die Brücke (Plan §7), Markdown- und
  Sammeldatei-Transformation auf dem Gerät (Auftragsart `text`),
  `bestand_pruefen` und `freigabe_wechseln` über das Gerät;
  Live-Prüfung der Wellen T2 bis H4b-4 durch den Owner (Secretary
  mit T1c, Büro mit zwei Rechnern), Original und Anhänge einer Büro-Library
  in die Medienablage der Web-Instanz, Messung Z2 auf dem NAS (E12, Owner
  am Ende im Büro), E15, H5;
  Reste aus der Probe O3 im Plan
  (Bibliothek-Prüfung, Erfassungs-Assistent, Sprachmodell-Liste,
  angenäherter Vektorindex)
- **Zusammenarbeit in Stufen** (ADR 0011, Owner 16.10.):
  [`plans/geplant/zusammenarbeit-in-stufen.plan.md`](plans/geplant/zusammenarbeit-in-stufen.plan.md),
  Wellen Z1–Z4; nimmt A4 des Speicher-Zwischenschnitts auf und löst ADR 0005
  als Normalfall ab
- Umschlüsselungs-Skript für `CREDENTIALS_ENCRYPTION_KEY` (Rest aus dem
  Speicher-Zwischenschnitt); die Verschlüsselung selbst ist seit A1 gebaut,
  der Branch `origin/claude/lucid-planck-b9i6gj` (Commit 63a64bb9) wird nicht
  mehr gebraucht
- Settings-UX-Folgeplan: Start-Flow, automatisierte Oberflächentests
- Dateigrößen-Reste der Refactor-Wellen: `onedrive-provider.ts` 2.294,
  `job-report-tab.tsx` 2.262, `phase-template.ts` 2.037, `file-list.tsx` 1.761,
  `ingestion-service.ts` 1.474, `client.ts` 1.191; 78 leere Catch-Blöcke in `external-jobs/`
- Drift-Plan-Reste: Backend-Cleanup-Folgewelle (2026-04-28 bewusst übersprungen)
- Juni-Roadmap `docs/roadmap-formatunabhaengige-library-und-onboarding.md`:
  Plan 1 bis auf A4-Feinschliff erledigt, Plan 2 Onboarding-Flow

## Verworfen

- Welle 3-V Job- und Event-Monitor: nur die Vorbereitung 3-V-a lief; bei Bedarf neu aufsetzen
- `p-32874b76` Pinecone-Status-Cache: Pinecone kommt im Code nicht mehr vor
- Nachträgliche Abnahmedokumente für die Refactor-Wellen 1.2 bis 3-IV
- Sprecher-Erkennung weiter ausbauen (Owner 29.11.: ausgiebig versucht, wird
  nicht weiterverfolgt). Der Plan liegt unter
  [`plans/archiv/audio-namensraum-und-diarisierung_c4f81a37.plan.md`](plans/archiv/audio-namensraum-und-diarisierung_c4f81a37.plan.md).
  Am 30.11. auch der gebaute Teil ausgebaut (Werkzeugsatz 2.99.0): Route
  `audio/process-diarized` im Secretary entfernt, `speakerMode`,
  `transcriptionSpeakerMode` und `sprecherErkennung` entfallen. Sprecher
  ordnet der Mensch im Reiter „Korrektur" zu; Sprecherlisten, Segmente und
  Anzeige bleiben. Nicht gebaut wird der Namensraum-Umzug `realtime` → `audio`

## Erledigt (Kurzliste, Details in der Landkarte)

Refactor-Wellen 1.1 bis 3-IV und Welle 4 · Shadow Twin Mongo-only, Wellen
5a–5d · ADR 0004 Inbox-Modell · Pipeline v3, Composite, PDF-Split ·
Live-Diktat (PR #244, #246) · Klimamaßnahmen-Pläne, SDG generisch · DIVA
Stufen 0–3 · Agentensicht W0–W5, Werkbank W1–W8, A1–A7b, ADR 0006, MCP
2.27.0 · Storage über MCP ST1–ST4 (11 von 14) · Modularisierung M1–M4e,
Galerie-Vertrag, -Eine-Quelle, -Betrachter, Umzugs-Messung · Landingpage
und Site-Modus · Favoriten und Kommentare · Settings-UX.

Seit 15.09.: **Vorhaben 1 AECED** (M4f–M4i, M5, `@ks/embed`; Brief
[`AGENT-BRIEF-M5.md`](refactor/modularisierung/AGENT-BRIEF-M5.md),
Verlauf im Archiv) · Twin-Fingerabdruck Stufe 1 · Story-Dreiteilung D1–D7
und Layout-Wellen D8–D12 · Status-Modalität Code (#355) · Brücke Wellen A,
C, D, F (2.38–2.41), I (2.46), J (2.47 mit Nachzügen), K PR 1 (2.48) ·
Transkript-Verlässlichkeit (#364 bis #366) · Reiter „Korrektur" am
Audio-Transkript (P3b) · Wunschliste 6 Code (2.30) · Webseite als Quelle
(`webseite_erschliessen`, #385, 2.49.0) · Wunschliste 8 W8-4, W8-1, W8-2,
W8-3 (2.50, 2.52; Live-Prüfung von W8-3 offen) · Zwischenschnitt
Speicher-Verbindungen und Library-Anlage B1, A1–A3, C1–C3 (#390–#394,
2.54/2.55; Migration in Dev und Prod gelaufen).

Durch Nutzung abgenommen (Owner 29.11.): **Library-Betrieb über die Brücke**
(Wellen A, C, D, F; Plan
[`bruecke-library-betrieb`](plans/geplant/bruecke-library-betrieb.plan.md),
dort bleibt nur Welle K PR 2 aus Vorhaben 2) · **Veranstaltung über die
Brücke** (Wellen B, E, G, H, Skill `veranstaltung-aufbereiten`; Plan
[`veranstaltungen-ueber-die-bruecke`](plans/geplant/veranstaltungen-ueber-die-bruecke.plan.md))
· **Playlist erschließen** (Plan
[`playlist-erschliessen`](plans/playlist-erschliessen.plan.md); die
Secretary-Welle C1 liegt im anderen Repo und ist von hier nicht prüfbar, das
Durchreichen der Video-Anmeldung in KnowledgeScout ist gebaut) · **Reiter
„Korrektur"** am Transkript · **Fragen-Sektion der Website** (Plan
[`website-story-sektion`](plans/website-story-sektion.plan.md), N1–N3 Code;
laufender Feinschliff bis 29.11.) · **Teppich der Dokumente** auf der
Startseite (T0b–T4).

Übersetzungen über die Brücke ansehen und gezielt korrigieren: auf master
als `uebersetzungen_lesen` und `uebersetzung_korrigieren` gebaut (2.114.0,
03.12.); ein früherer Entwurf dieser Werkzeuge vom 29.11. ist damit überholt
und nicht gemergt.

Gebaut und gemergt vom 29.11. bis 02.12. (#520–#547; Abnahme durch Nutzung
nicht vermerkt, außer wo genannt):

- **Kosten einer Library** K0–K7 (Werkzeugsatz 2.95.0–2.103.0, 2.107.0);
  Stand und Rest im Vorrat unter „Kosten einer Library".
- **Art der Antwort** (2.104.0–2.106.0): ein benannter Regelsatz kann eine
  Bezeichnung und eine Erklärung für Besucher tragen
  (`config.chat.antwortregelnVarianten`, Typen in `@ks/contracts`
  `antwort-arten.ts`); die Fragen-Sektion zeigt sie als Reiter am Anfang der
  Antwort, die Antwort ohne Regelsatz heißt seit 26.12. „Standpunkte" und ist
  vorausgewählt; `frage_stellen` nimmt `regelsatz`. Regel in
  `contracts/chat-contracts.md` und `contracts/website-landingpage.md`.
- **Standpunkte statt Zusammenfassung** (26.12., Werkzeugsatz 2.147.0): Ohne
  Regeln der Library stellt die Antwort die Standpunkte der Quellen
  nebeneinander und zieht kein Fazit (`common/standpunkte.ts`). Geplant:
  Vergleich an echten Fragen, Regeltexte je Library nachziehen.
- **Weiche vor der ersten Antwort** (25.12.): Die erste Frage wartet, bis der
  Besucher die Art der Antwort auf einer Karte mit Erklärung gewählt hat; das
  i-Symbol zeigt den Prompt schon vorher (`prompt-vorschau`). Regel in
  `contracts/website-landingpage.md`.
- **Prompt-Info an jeder Antwort** (01./02.12.): ein i-Symbol unter den
  Reitern zeigt, wie die Anfrage an das Sprachmodell aufgebaut ist. Seit
  02.12. als Rekonstruktion aus den Einstellungen der Antwort
  (`prompt-rekonstruktion.ts`): Anweisung, Frage, Vorgaben und Regeltext im
  Wortlaut, Gespräch und Quellen nur benannt; auch für anonyme Besucher.
- **Sprachmodelle**: Ausweich-Modell, wenn das gewählte abgeschaltet ist oder
  beim Anbieter ausfällt (auch in den Frage-Routen ohne Stream);
  Katalog-Abgleich mit dem Anbieter beim Öffnen der Verwaltung,
  abgeschaltete Modelle löschbar; unbekannte Modelle in Libraries werden
  markiert und für den Admin über alle Libraries gelistet; Modell als Spalte
  auf der Verbrauchsseite und als Label in der Einstellungszeile.
- **Zugang zur Brücke**: mehrere benannte Schlüssel je Konto, einzeln
  widerrufbar (höchstens 10); Adresse und Header für den Claude-Konnektor in
  Web und Mobil auf der Konto-Seite. Die offene Kante aus ADR 0008 bleibt:
  jeder Schlüssel trägt die vollen Rechte seines Besitzers.
- **Rechtszeile** auf allen öffentlichen Library-Seiten (Impressum,
  Datenschutz, Nutzungsbedingungen, KI-Hinweis; je Library nicht
  abschaltbar), Rechtstexte in DE, EN, IT neu.
- **Fragen-Sektion und Teppich**: Einstellungszeile immer sichtbar,
  Belegnummern standardmäßig sichtbar (`citations=hidden` blendet aus),
  Belegmarken des Teppichs hinter dem Text abgesoftet.
- **Verarbeitungsseite**: speichert trotz einer alten Unstimmigkeit zwischen
  Vorlage und Inhaltstyp und nennt Feld und Ausweg.

Noch nicht im Betrieb geprüft (Owner 29.11.): `familie_uebergeben`
(Wunschliste 8) mit zwei Libraries; die Befunde der Wunschlisten 5 und 6 im
Archiv, die einen systematischen Durchlauf brauchen.

## Die ADRs

| ADR | Entscheidung in einem Satz | Zustand |
|---|---|---|
| 0001 | Event-Jobs und External-Jobs sind getrennte Domänen | akzeptiert |
| 0002 | Galerie-Sterne kommen aus MongoDB, nicht aus Clerk | akzeptiert |
| 0003 | Wizard (Ablauf) und Schema-Template (Datenmodell) trennen | geplant, reserviert für Vorhaben 3 |
| 0004 | Erfassen schreibt in eine Inbox, Veröffentlichen ist ein eigener Schritt | akzeptiert 2026-09-09 (gebaut seit Juni) |
| 0005 | Co-Creator nutzen eigene Storage-Zugangsdaten | als Normalfall abgelöst durch 0011 |
| 0006 | Maschinenarbeit gilt als angenommen, der Mensch markiert nur Fehler | akzeptiert |
| 0007 | Monorepo mit Schale, Modul-Paketen und geteilten Bibliotheken | akzeptiert 2026-09-09 (M1–M4e gebaut) |
| 0008 | Ein Deployment, viele Sites; Embed liefert nur Öffentliches | akzeptiert 2026-09-09 |
| 0009 | Mehrere Libraries pro Site, Brücken dazwischen | geplant (nur Typfeld `federated?`) |
| 0010 | Retrieval-Profil je Library: Zugang, Strategie, Sprachen | geplant |
| 0011 | Zusammenarbeit in Stufen: Co-Creators arbeiten sichtbar mit dem Speicherzugang des Owners, Urheberschaft am Artefakt | akzeptiert 2026-10-16; Z1 gebaut 26.12. (Abnahme und Lauf über den Altbestand offen), Z2–Z4 geplant |
| 0012 | Sterne-Zahl öffentlich, Namen privat; Fokus aus Sternen | akzeptiert 2026-10-16, gebaut (F1–F4) |
| 0015 | Die Datei im Library-Ordner ist die Wahrheit, die Datenbank je Instanz ist abgeleitet | akzeptiert 2026-12-05, Stufe 1 gebaut (beide Wellen) |

## Pflege

- Neuer Punkt beim Bauen ⇒ Zeile mit Datum unter „Neu dazugekommen" des
  laufenden Vorhabens in `24.09 KnowledgeScout/STAND-Vorhaben.md` im Archiv
  (MCP-Brücke, `datei_patchen`); hier nur, wenn sich Gemacht oder Geplant
  ändert. Ohne Archivzugang: in den Hand-off, der Owner trägt nach.
- Vorhaben fertig ⇒ Abschnitt nach „Erledigt" kürzen, Reste in den Vorrat.
- Termine, Reihenfolge und Priorität ⇒ nicht hier, sondern im Archiv beim Owner.
- Plan-Dateien: aktiv unter `docs/plans/`, wartend unter `docs/plans/geplant/`, fertig unter `docs/plans/archiv/`.
