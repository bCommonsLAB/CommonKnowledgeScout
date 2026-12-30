# Agent Instructions for CommonKnowledgeScout

Verbindliche Kurz-Regeln fuer alle Agenten (lokal und in Remote-Sessions).
Detaillierte Begruendungen + Beispiele:
[`docs/agents-handbuch.md`](docs/agents-handbuch.md).

## Aktueller Fahrplan (zuerst lesen)

**Eine Quelle fuer den Stand: [`docs/STAND.md`](docs/STAND.md).** Dort steht
je Vorhaben, was gemacht ist und was geplant ist, dazu Vorrat, Erledigt und
Verworfen. Es gibt keinen Zustand „offen" mehr. **Termine, Reihenfolge und
Prioritaet stehen NICHT im Repo**; sie setzt der Owner im Archiv und nennt
im Auftrag, welches Vorhaben gerade traegt. Agenten arbeiten am Vorhaben,
das der Owner nennt, und holen aus `STAND.md` nur, was dort fuer dieses
Vorhaben als geplant steht.

Vorhaben im Repo (Durchsicht 13.10.2026, Stand 29.11.):

- **Vorhaben 1: AECED, Galerie als einbettbare Komponente (M5) — erledigt**
  (Brief [`AGENT-BRIEF-M5.md`](docs/refactor/modularisierung/AGENT-BRIEF-M5.md)).
  Reste stehen im Vorrat von `STAND.md`.
- **Vorhaben 2: Klimamaßnahmen Südtirol.** Gemacht: OneDrive-Anmeldung,
  Status-Modalität (Code), Website live mit Sektionen S0–S3, Fokus aus
  Sternen, Buergeransicht, Bruecke Wellen I, J, K PR 1. Geplant: Golden-Set
  und Baseline, S4/S5, Index-Bereinigung, Live-Prueffall Welle J, Welle K
  PR 2, unveraendert publizieren; Liste in `STAND.md`.
- **Vorhaben 3: SHF Konsensieren-Modul.** Gemacht: Konzepte, Plaene,
  Pruefbericht, kein Code fuer das Modul. Geplant: Owner-Entscheide O1, O2,
  O10–O20, dann Welle 0 nach dem Parallelisierungsplan; die Erfassung wird
  dort in einem Zug bereinigt (Alt-Endpunkte, ADR 0003, Welle 3-VI).
- **Vorhaben 4: Webseiten erschließen.** Gemacht (Wellen 1 und 2, 24.11.):
  Schutz gegen interne Adressen (`sichererAbruf`), `seite_lesen`,
  `webseite_erschliessen` mit `seitenModus: "struktur"`,
  `datei_von_adresse_holen`; Facetten-Platzhalter in Vorlagen mit Prüfung
  nach der Transformation, `vorlage_lesen` / `vorlage_schreiben`,
  `bibliothek_anlegen` mit Zielordner; nach dem Piloten (2b) HTML aus dem
  Browser übergeben und leere Antworten einordnen, (2c) Obergrenzen und
  berechnete Felder in Vorlagen, Schalter für Cover und Anhänge. Geplant:
  Abnahme-Reste, dann Wellen 3–6 nach [`docs/plans/webseiten-erschliessen.plan.md`](docs/plans/webseiten-erschliessen.plan.md).
- **Zwischenschnitt Speicher-Verbindungen und Library-Anlage — erledigt**:
  B1, A1–A3, C1–C3 gemergt (#390–#394), Migration in Dev und Prod gelaufen.
  A4 (Mitglieder) geht in ADR 0011 und
  [`docs/plans/geplant/zusammenarbeit-in-stufen.plan.md`](docs/plans/geplant/zusammenarbeit-in-stufen.plan.md)
  auf (Wellen Z1–Z4, geplant).

**Neue Punkte, die beim Bauen sichtbar werden**, traegt der Agent mit Datum
unter „Neu dazugekommen" des laufenden Vorhabens in
`24.09 KnowledgeScout/STAND-Vorhaben.md` im Archiv ein (MCP-Bruecke); in
`docs/STAND.md` nur, wenn sich Arbeitsliste oder naechster Schritt aendern.
Ohne Archivzugang: in den Hand-off, der Owner traegt nach.

**Pflicht seit dem Build-Fehler nach M4b**: Eine A-Welle wird NICHT gemergt,
bevor `pnpm build` lokal gruen ist. `check-build` (PR) faehrt den
Docker-Build nicht — gruene PR-Checks sind kein Beleg.

**Abgeschlossene Straenge** (nicht neu aufgreifen; Kurzliste in
`docs/STAND.md`): Refactor-Wellen 1.1–3-IV und 4, Shadow Twin Mongo-only,
Werkbank/Agentensicht W0–W5, W1–W8, A1–A7b (Kuration nach ADR 0006, Tab
„Aktuell" aus den Bericht-Feldern der `VorhabenCard`s, Postfach-Frische
ueber `agentView.postfachMaxRueckstandWochen`), Modularisierung M1–M4e
und M4f–M5 (Vorhaben 1), Storage ueber MCP ST1–ST4, Twin-Fingerabdruck
(Stufe 1; Stufe 2 entfaellt nach Messung).

**Ruhend / geplant**: alles im Vorrat von `docs/STAND.md`, darunter die
Juni-Roadmap
[`docs/roadmap-formatunabhaengige-library-und-onboarding.md`](docs/roadmap-formatunabhaengige-library-und-onboarding.md)
(Plan 1 bis auf A4-Feinschliff erledigt, Plan 2 Onboarding-Flow). Erst
wieder aufgreifen, wenn der Owner es in ein Vorhaben holt.

## Pflicht-Lektuere zu Beginn jedes Tasks

1. `CLAUDE.md` (Einstiegs-Memory: Routing-Index, Coding-Konventionen;
   laedt die immer geltenden Contracts per `@`-Import)
2. Fuer den bearbeiteten Pfad: die im Routing-Index genannten Contracts
   unter `docs/contracts/` — der passende Contract-Skill fasst sie zusammen
3. Diese Datei — insb. den Abschnitt „Aktueller Fahrplan" — und
   [`docs/STAND.md`](docs/STAND.md) (welches Vorhaben traegt, was wartet)
4. Den Brief des laufenden Vorhabens (in `STAND.md` verlinkt)
5. Bei Refactor-Tasks: `docs/refactor/<modul>/00-audit.md` (Bestands-
   Audit) und `docs/refactor/<modul>/AGENT-BRIEF.md` (falls vorhanden)

## Repo-Konventionen

- Sprache: Code englisch, Kommentare und Commit-Messages auf Deutsch
- Dateien max. 200 Zeilen, sonst aufsplitten
- Kein `any`, kein leeres `catch {}` — beides ist Lint-Error
- Silent Fallbacks verboten — siehe
  [`no-silent-fallbacks.md`](docs/contracts/no-silent-fallbacks.md)
- UI darf Storage-Backend nicht kennen — siehe
  [`storage-abstraction.md`](docs/contracts/storage-abstraction.md)
- TypeScript-Strict-Mode bleibt aktiv, `unknown` + Type-Guard statt `any`
- Pipeline-Aenderungen muessen die Contracts in
  [`contracts-story-pipeline.md`](docs/contracts/contracts-story-pipeline.md) einhalten
- **Frontmatter-Format**: Template-/Material-Frontmatter ist FLACH und
  Obsidian-kompatibel — `snake_case`-Keys auf EINER Ebene, KEINE Dot-Notation
  (`a.b:`) und KEINE verschachtelten YAML-Objekte. Verschachtelte Datenmodelle
  (z.B. ein Digital-Twin-Objekt) entstehen erst downstream (MongoDB), nicht im
  Frontmatter/Template. Gilt rueckwirkend: bestehende nested Frontmatter sind
  zu vermeiden, nicht zu erweitern.

## Oeffentliches Repo: was hinein darf (Owner 15.09.2026)

Das Repo ist oeffentlich. KnowledgeScout ist eine Querschnitts-Anwendung;
was hier liegt, darf keiner konkreten Library, Organisation oder Person
zuzuordnen sein, die das nicht selbst oeffentlich gemacht hat.

- **Konzepte entstehen im Archiv** (KnowledgeScout-Library ueber die
  MCP-Bruecke), nicht im Repo. Ins Repo kommen nur **abgenommene** Konzepte
  und Dokumentation, die die Anwendung als Ganzes beschreiben: Stationen,
  Regelsatz, Datenmodell, Contracts, ADRs. Vorhaben-Stand, Handover, Analysen
  mit Bezug auf eine bestimmte Library und alle Zwischenstaende bleiben im
  Archiv; `docs/STAND.md` verweist darauf.
- **Keine realen Personennamen** ausser dem Owner. Menschen erscheinen als
  Rolle (Moderation, Teilnehmende, Projektpartnerin) oder als erkennbar
  erfundene Persona.
- **Libraries nur unter ihrem Steckbrief-Kuerzel**
  (`docs/architecture/library-steckbriefe.md`). Verfahrensdetails einer
  Organisation (Termine, Tische, interne Ablaeufe, Gespraechsinhalte) gehoeren
  ins Archiv, nicht ins Repo.
- **Keine Chat-Exporte** im Repo (`docs/_chats/` ist ignoriert). Verlaeufe
  sind Archiv-Geschichte, nicht Repo-Doku.
- **Sperrliste:** `bash scripts/welle-pre-merge-check.sh` prueft `docs/`,
  `src/`, `packages/` gegen `.sperrliste.local` (ein Begriff je Zeile,
  gitignoriert, liegt nur beim Owner; Vorlage `.sperrliste.example`). Ein
  Treffer blockiert den Merge. Cloud-Agenten haben die Liste nicht — sie
  halten sich an die Regeln oben.

## Querschnitt-Konventionen (vor Reverse-Engineering lesen)

- MongoDB-Repos: [`mongodb-repository-pattern.md`](docs/architecture/mongodb-repository-pattern.md)
- API-Routes: [`api-route-conventions.md`](docs/architecture/api-route-conventions.md)
- File-Preview-Tabs: [`file-preview-tab-architecture.md`](docs/architecture/file-preview-tab-architecture.md)
- Live-Diktat: [`live-transkription.md`](docs/architecture/live-transkription.md)
- Neues Per-Library-Config-Feld: [`library-config-field.md`](docs/contracts/library-config-field.md)
- Lokale Live-Verifikation (ohne Zeit zu verlieren): [`verification-playbook.md`](docs/guides/verification-playbook.md)

## Test- und Lint-Commands (Kurz)

**Im Cloud-Agent (Pflicht):** `pnpm test` + `pnpm lint`. Kein
`pnpm build` (kostet 3-5 USD pro Lauf, lokal kostenlos). Ausnahme:
einmal bei konkretem Build-Fehler-Verdacht.

**ACHTUNG, Luecke zwischen den Gates (Befund 28.08.2026):** `pnpm test` und
`pnpm lint` pruefen KEINE Typen im App-Code. Eine falsche Property auf einem
Interface laeuft durch beide gruen durch und bricht erst `pnpm build` — also
erst nach dem Merge, im Docker-Build von `ci-main`. `check-build` an der PR
faengt es NICHT.

Wer App-Code (`src/**`) anfasst, prueft deshalb zusaetzlich:

```bash
npx tsc --noEmit -p tsconfig.json 2>&1 | grep '^src/'
```

Muss LEER sein. **Nicht auf einzelne Dateien filtern:** Genau daran ist der
Fehler vom 28.08. vorbeigerutscht.

**ACHTUNG, der `^src/`-Filter reicht NICHT (Befund 09.09.2026):** Hier stand,
die uebrigen Treffer laegen in `tests/**` und der Next-Build pruefe sie nicht.
Das ist FALSCH. `tsconfig.json` zieht mit `**/*.ts` und `**/*.tsx` auch
`tests/**` ein, und `pnpm build` typprueft das mit — der `ci-main`-Lauf 515 ist
genau daran gescheitert (`tests/unit/agent-view/report-merge.fixtures.ts`,
zwei neue Pflichtfelder an einem Interface). Dass eine Reihe alter
`.test.ts`-Fehler den Build trotzdem passieren laesst, ist kein Verlass: Next
meldet den ERSTEN Fehler, den es findet, und welcher das ist, haengt an der
Auswertungsreihenfolge.

Wer ein Interface um ein Pflichtfeld erweitert, prueft deshalb VOLLSTAENDIG
und vergleicht gegen den Stand vor der Aenderung — neu dazugekommene Zeilen
sind die eigenen:

```bash
npx tsc --noEmit -p tsconfig.json 2>&1 | grep 'error TS' | sed 's/(.*//' | sort -u > /tmp/nachher.txt
git stash -q && npx tsc --noEmit -p tsconfig.json 2>&1 | grep 'error TS' | sed 's/(.*//' | sort -u > /tmp/vorher.txt && git stash pop -q
comm -13 /tmp/vorher.txt /tmp/nachher.txt   # muss LEER sein
```

Guenstiger und sicherer, als das an `ci-main` zu merken: dort faellt es erst
nach dem Merge auf, im Docker-Build auf `master`.

**Beim User lokal vor Merge (Pflicht):**

```bash
bash scripts/welle-pre-merge-check.sh
```

Detail (warum, Symptome, Ausnahmen):
[`docs/agents-handbuch.md` §1](docs/agents-handbuch.md#1-test--und-build-strategie).

## Pläne

- Aktive Plaene liegen unter [`docs/plans/`](docs/plans/) — dort liegt seit
  2026-09-11 das Detailkonzept des Erfassungs-Composers fuer Vorhaben 3
  (`erfassungs-composer-s4-s5.plan.md`) und das Konzept zu Architektur und
  Datenhaltung der Stationen (`erfassungs-architektur-stationen-datenhaltung.plan.md`);
  das laufende Vorhaben hat seinen
  Brief, siehe [`docs/STAND.md`](docs/STAND.md)
- Geplante Plaene (gewollt, ohne Termin): [`docs/plans/geplant/`](docs/plans/geplant/)
- Erledigte/gegenstandslose Plaene: [`docs/plans/archiv/`](docs/plans/archiv/)
  (mit Beleg und Restnotiz je Plan in der dortigen README)
- Bei jedem Task: zuerst den referenzierten Plan bzw. Brief komplett lesen,
  dann das genannte Todo abarbeiten. Die `status:`-Marker in den Plan-Dateien
  sind NICHT verlaesslich gepflegt — massgeblich sind `STAND.md` und der Code.

## Architecture Decision Records (ADR)

- Verbindliche Architektur-Entscheidungen liegen unter `docs/adr/`
- Aktiv: `docs/adr/0001-event-job-vs-external-jobs.md` —
  `event-job` und `external-jobs` sind getrennte Domaenen, keine
  Vermischung in PRs
- Aktiv: `docs/adr/0002-galerie-sterne-ohne-clerk-read.md` —
  Galerie-Sterne und Voter-Namen kommen aus MongoDB + `GET docs`,
  nicht aus Clerk-Aggregations- oder Display-Name-Routen
- Vorgeschlagen (geplant, reserviert fuer Vorhaben SHF): `docs/adr/0003-wizard-schema-template-trennen.md` —
  Wizard (Flow/UI, generisch) und Schema-Template (Datenmodell + Renderer +
  Extractor, pro docType) werden getrennt und zur Laufzeit gemerged;
  Feld-Bindungsmodell bewusst offen
- Aktiv (akzeptiert 2026-09-09, gebaut seit Juni): `docs/adr/0004-capture-publish-entkopplung-inbox-modell.md` —
  Creation-Wizard schreibt bei Erfassung nie direkt in den Ziel-Provider;
  Submissions landen in interner Inbox (MongoDB + Azure Blob), Publikation
  ist ein rechte-gateter, idempotenter Promotion-Job
- Zurueckgestellt (2026-09-09): `docs/adr/0005-co-creator-eigene-storage-auth.md` —
  Co-Creator mit „Zugriff Archiv" nutzen kuenftig EIGENE Storage-Auth
  (OneDrive/Nextcloud) statt der Owner-Credentials; Galerie/Erkunden (MongoDB)
  vs. Archiv (Storage) trennen; Auth bei Invite eingeben + testen — spaeterer Schritt
- Aktiv: `docs/adr/0006-beweislast-umdrehen-werkbank-kuration.md` —
  Werkbank-Kuration: Modell B angenommen (2026-08-26). Maschinenarbeit gilt als
  angenommen (oranger Haken), der Mensch markiert nur Fehler (Stopp-Zeichen,
  `twin_status: fehlerhaft` + `flagged_by/at/note`); Sammelaktionen werden
  zurueckgebaut, Zaehler zaehlt Widerstaende statt Bestaetigungen
- Aktiv (akzeptiert 2026-09-09): `docs/adr/0007-modularisierung-monorepo-schale-module.md` —
  pnpm-Monorepo mit Schale (`@ks/shell`), Modul-Paketen (`@ks/module-*`) und
  Shared Libraries; SiteConfig pro Deployment; Core- vs. Modul-APIs mit
  Route-Handler-Fabriken; Detail: `docs/architecture/modul-landkarte.md` +
  `docs/architecture/einsatz-szenarien.md` + `migrations-strategie.md`
- Aktiv (akzeptiert 2026-09-09): `docs/adr/0008-deployment-ziele.md` — Ein Deployment, viele
  Sites (Host→SiteConfig zur Laufzeit, `next/dynamic` je Modul); eigene
  Compilate nur bei anderer Laufzeit (Electron, npm-Embed); Module exportieren
  montierbare Wurzelkomponenten.
  **Nachtrag 2026-08-29 (zwei Owner-Entscheidungen, bindend)**:
  (a) Die Huelle `embed` liefert AUSSCHLIESSLICH oeffentliche Inhalte — kein
  Site-Token, keine Besucher-Anmeldung, keine Uebernahme fremder Identitaeten.
  Geschuetztes gibt es nur in der eigenstaendigen Anwendung. Folge:
  `@ks/embed` braucht keine Anmelde-Mechanik, die Remote-Lese-API ist anonym,
  und die offene TopNav-Auth-Frage wird dadurch kleiner.
  (b) Die Headless-API (P8) nutzt DENSELBEN MCP-Konto-Schluessel
  (`src/lib/mcp/account-key-service.ts`), kein zweiter Mechanismus. Das
  Konzeptpapier nannte hier faelschlich `api/libraries/[id]/tokens` — diese
  Route liefert OneDrive-Zugangsdaten, keine Konsumenten-Schluessel.
  **Offene Kante**: Der Schluessel gilt mit den vollen Rechten seines
  Besitzers und kennt keine Scopes; wer ihn hat, erreicht auch die
  schreibenden MCP-Werkzeuge. Bis das anders ist: Schluessel nur an Parteien,
  denen man auch Schreibzugriff anvertraut
  **Nachtrag 2026-12-07 (bindend)**: Die Desktop-App verbindet sich mit
  einem eigenen **Geraete-Schluessel** je Geraet (nicht dem MCP-Schluessel):
  nur Pruefwert auf dem Server, einzeln widerrufbar, erreicht nur
  `POST /api/geraete/fern`, Rechte der Person bei jedem Aufruf neu geprueft.
  Offene Kante: gilt fuer alle Libraries der Person; Beschraenkung spaeter
  **Nachtrag 2026-12-11 (E22, bindend)**: Der Geraete-Schluessel erreicht
  zusaetzlich Abholen und Antworten der Bruecke ueber das Geraet
  (`/api/geraete/bruecke/*`), nur fuer Auftraege an genau dieses Geraet und
  nur an Geraete der Person des MCP-Schluessels
  **Nachtrag 2026-12-22 (bindend)**: Die Link-Sicht eines Wir-Raums (BR8,
  `siteLinkVisible`) ist „nicht gelistet, aber lesbar“; ein Embed kann
  hoechstens zeigen, was jeder mit dem Link sieht. Die Sperre gegen das Embed
  liegt bewusst im Client, eine serverseitige Unterscheidung kommt spaeter.
  Keine eigene Domain fuer einen Wir-Raum (vorerst, serverseitig gesperrt)
  **Nachtrag 2026-12-25 (bindend)**: Eine Website je Raum; Abschnitte mit
  `sichtbar=teilnehmende` ersetzt der SERVER fuer Fremde durch ein Tuerschild
  („Zugang anfragen“). `siteEnabled`, `siteLinkVisible` und eine leere Adresse
  setzen Owner und Co-Creators; der Owner bekommt eine Mail
- Vorgeschlagen (geplant, M8): `docs/adr/0009-library-foederation.md` — mehrere Libraries
  pro Site (primary + federated); Frage- und Inhalts-Bruecken auf Basis des
  Perspektiven-Bruecken-Zielbilds; Inhalts-Bruecken vorberechnet
- Vorgeschlagen (geplant, M8): `docs/adr/0010-retrieval-profile.md` — Profile pro Library
  (UI-Variante + pluggbare Retrieval-Strategie + Sprachen), Laie/Experte;
  Ingestion-Post-Prozesse (z.B. Geo-Normalisierung) als Pipeline-Phasen
- Akzeptiert (2026-10-16, Umsetzung geplant): `docs/adr/0011-zusammenarbeit-in-stufen.md` —
  Co-Creators arbeiten bewusst und sichtbar mit dem Speicherzugang des Owners;
  Urheberschaft `erstellt_von`/`im_namen_von` am Artefakt (kein zentrales
  Register); Voreinstellungen Lesen/Eigenes/Mitgestalten, eine Prüfstelle auf
  dem Server; Commons-Libraries mit unveränderlichen Originalen. Löst die
  Richtung von ADR 0005 als Normalfall ab; Plan
  `docs/plans/geplant/zusammenarbeit-in-stufen.plan.md`.
  **Nachtrag 2026-12-25 (bindend)**: Co-Creators geben die Website frei und
  entscheiden allein ueber Zugriffsanfragen (nur Lesen); der Owner wird
  informiert, stimmt nicht zu, kann abschalten und entziehen
  **Nachtrag 2026-12-26 (bindend)**: Co-Creators laden Co-Creators und Gaeste
  ein; der Dialog zeigt VOR dem Absenden, wer informiert wird (gesammelt nach
  60 Minuten, eine Mail je Person); Einwand statt Zustimmung;
  „Wer ist dabei?“ nur mit Namen und nur fuer Personen mit Zugang
  **Nachtrag 2026-12-30 (bindend)**: Zusatz `feldpflege` an Mitwirkenden (keine
  neue Rolle): aendert nur freigegebene Felder ueber Auswahllisten, zuerst in
  der Quelldatei; das Archiv bleibt fuer diese Personen zu. Co-Creators laden
  auch Mitwirkende ein
- Akzeptiert (2026-10-16, Welle F1 gebaut 18.10.): `docs/adr/0012-sterne-zahl-oeffentlich-namen-privat.md` —
  Fokus aus Sternen: Library-Schalter `publicPublishing.starCountsPublic`
  macht die ZAHL der Sterne anonym lesbar (nie die Namen), `sort=stars` und
  `starred=<k>` laufen serverseitig; bewerten bleibt Mitgliedern vorbehalten;
  kein Tag/Feld „fokus" mehr. Plan `docs/plans/galerie-fokus-aus-sternen.plan.md`
- Akzeptiert (2026-12-04, Umsetzung geplant): `docs/adr/0013-datenhaltung-postgresql.md` —
  Datenhaltung in PostgreSQL statt MongoDB, auf dem Server (PostgreSQL 18) und in
  der Desktop-App (PGlite); ein Schema, zwei Treiber, `src/lib/db/` als einziger
  Einstieg; kein Dauer-Doppelbetrieb, MongoDB entfaellt mit P7. Plan
  `docs/plans/geplant/offline-desktop.plan.md`, Wellen P0–P7 aus
  `docs/analysis/mongodb-zu-postgresql-analyse-und-empfehlung.md`
- Vorgeschlagen (gebaut 04.12.2026, Abnahme offen): `docs/adr/0014-library-texte-je-oberflaechensprache.md` —
  Library-Texte fuer Besucher (Galerie, Story, Mitreden, Name, Chat, Facetten,
  Woerterbuch, Antwortarten) behalten die Grundfassung; Fassungen je
  Oberflaechensprache liegen daneben in `localized`; die Besucher-Routen waehlen
  serverseitig nach Cookie/Accept-Language (`pickLocalized`), `metaKey`/`wert`
  bleiben kanonisch
- Akzeptiert (05.12.2026, Stufe 1 gebaut): `docs/adr/0015-datei-ist-die-wahrheit.md` —
  aendert ADR 0013: Die Datei im Library-Ordner ist die Wahrheit; jede Instanz
  (Server mit MongoDB, Desktop mit PGlite) baut ihre Datenbank daraus ohne
  Sprachmodell auf; Abgleich nur ueber das Dateisystem; Raeume Me, We
  (nur lokale Datenbanken), Us; kein Pflicht-Umzug P7; P1–P6 fuer den
  Desktop (Stufe 3), Server-Wechsel nach Stufe 3 entscheiden. Plan
  `docs/plans/geplant/library-lebenszyklus.plan.md`
- Akzeptiert (05.12.2026, Umsetzung geplant): `docs/adr/0016-co-creators-eigener-speicherzugang-waehlbar.md` —
  ergaenzt ADR 0011: Clerk bleibt vorerst einzige Anmeldung, abgeloest
  durch Modus `selbst` (E18, Wellen L1–L2); je Library waehlbar,
  ob Co-Creators mit dem geliehenen Zugang des Owners oder mit eigenem
  Speicher-Konto (Zugangsnachweis, Ordnerfreigabe als Bedingung) schreiben;
  kein stilles Ausweichen. Wellen A1–A3 im Plan `library-lebenszyklus`
- Akzeptiert (27.12.2026, Fall 1 gebaut): `docs/adr/0017-gast-library-im-speicher-des-gastgebers.md` —
  Co-Creators legen eine EIGENE Library im Speicher eines Gastgebers an (eigener
  Ordner, vorerst nur Nextcloud); der Gastgeber waehlt je Gast Speicher und Ordner, wird informiert
  (nicht gefragt) und kann beenden. Erlaubnis ist ein Vermerk auf dem Server,
  geprueft in `gastZugang`; Zugangsdaten bleiben dem Gast verborgen

## Branching, Commits, PRs (Kurz)

- Default-Branch: `master`
- Branch-Schema Welle:
  `cursor/refactor-welle-<welle>-<beschreibung>-<suffix>`
- **Pro Welle EINE PR** mit max. 1.000z Diff/Commit, max. 5.000z
  Brutto-Diff/PR, max. 15 Commits/PR
- Cleanup-Commits gehoeren ZWINGEND in den PR ihrer Ursache
- Wellen-Naming: Plan-Wellen-Nummern sind reserviert, Future-Work
  bekommt Mutter-Name + Suffix — siehe
  [`refactor-naming-konvention.md`](docs/contracts/refactor-naming-konvention.md)

Detail-Regeln:
[`docs/agents-handbuch.md` §3](docs/agents-handbuch.md#3-branching-commits-prs-detail)
und [`refactor-batch-strategy.md`](docs/contracts/refactor-batch-strategy.md).

## Stop-Bedingungen (Kurz)

Sofort abbrechen + im PR/Comment melden bei:

- Tests vor Aenderung schon rot, ohne klare Reproduktion
- Plan-Schritt verweist auf nicht existierende Datei/Funktion
- Konflikt mit anderem offenen `refactor/cloud-*`-Branch
- Mehr als 3 fehlgeschlagene Versuche fuer dieselbe Aenderung
- Sicherheitsrelevante Aenderungen ohne expliziten Auftrag
- Diff-Limit-Verstoss (>1.000z/Commit hart, >5.000z/PR weich)
- Kosten-Eskalation (>3 grosse File-Reads ohne Fortschritt,
  `pnpm build` >2x ohne Fortschritt)

Vollstaendige Liste:
[`docs/agents-handbuch.md` §4](docs/agents-handbuch.md#4-stop-bedingungen-nicht-raten-abbrechen--in-prcomment-melden).

## Hand-off am Welle-Ende (PFLICHT)

Jede Welle-PR endet mit einem **Hand-off-Block** im PR-Body und in
der Antwort an den User:

1. Aufruf von `bash scripts/welle-pre-merge-check.sh` (lokal vor Merge)
2. Naechste Welle-Identifikation (Name, Branch, AGENT-BRIEF-Sektion)
3. Modellempfehlung (Sonnet/Opus + Thinking-Level mit Begruendung)
4. Agent-Typ-Empfehlung (NEUER Agent als Default)
5. Konkreter Start-Prompt (kopierbar in den naechsten Cloud-Agent)
6. Kosten-Schaetzung

Vorlage + Modellwahl-Tabelle:
[`docs/agents-handbuch.md` §5-§6](docs/agents-handbuch.md#5-hand-off-am-welle-ende-pflicht)
und [`docs/refactor/cloud-agent-kostenoptimierung.md`](docs/refactor/cloud-agent-kostenoptimierung.md).
