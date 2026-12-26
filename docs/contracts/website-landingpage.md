> Contract fuer die Website-Landingpage (detailViewType website) am Library-Slug + host-basierte Root-Landingpage (Variante B). Verhindert Wiedereinfuehrung des entfernten web/-Snapshot-Publishings.
>
> **Gilt für:** `src/app/page.tsx`, `src/app/layout.tsx`, `src/lib/root-landing.ts`, `packages/module-website/**`, `src/lib/website/**`, `src/components/library/website/**/*.tsx`, `src/app/explore/[slug]/**/*.tsx`, `src/components/settings/public/public-form.tsx`, `src/app/api/chat/[libraryId]/docs/route.ts`, `src/app/api/chat/[libraryId]/doc-meta/route.ts`, `src/lib/website/link-sicht*.ts`, `src/lib/chat/link-website-kontext.ts`

# Website-Landingpage & Root-Domain (Variante B)

Verbindliche Architektur nach dem Umbau vom 2026-07. Wer an Landingpage,
Explore-Slug, Root `/` oder Public-Settings arbeitet, haelt diese Punkte ein.

**Wo die Regeln liegen (seit WE1, 18.11.2026):** Parser, Design-Profil,
Kachelziele, Banner, Story-Karten, Seiten-Navigation und die Detail-Daten
einer Seite samt Mapper (`mapToWebsiteDetail`) stehen im Paket
`@ks/module-website` (`packages/module-website/src/`). Renderer, Bruecke und
spaeter das Startseiten-Embed holen sie dort — eine Quelle. In der App bleiben
nur die Schriften (`src/lib/website/site-fonts.ts`, `next/font`) und der
Uebersetzungs-Waechter (`website-translation-guard.ts`). Paketgrenze: kein
`next/*`, kein Clerk, kein `@/`, keine Adresszeile, kein nacktes `fetch`
(`tests/unit/packages/module-website/paket-schnitt.test.ts`).

**Bausteine und Wege (seit WE2):** Kopf-Varianten, Sektionen, Kacheln,
Banner, Fußzeile, Kontaktformular, `WebsiteDetail` und der Kern der
Live-Seite (`WebsiteLanding`) liegen unter `@ks/module-website/react`. Jeder
Weg aus der Seite hinaus — Kachel, Handlungsaufruf (`cta_url`, `cta2_url`),
Link im Sektions-Markdown, Fußzeile, Banner — läuft über
`WebsiteNavigation.weg(ziel)`; kein Baustein kennt Router, Adresszeile oder
Explore-Adressen. Die App baut die Navigation mit `appNavigation` aus ihren
zwei Modi; `WebsiteLandingLive` ist die App-Hülle (nuqs `?site=`,
`router.push`, `next/font`, `next/dynamic`). Abrufe gehen über die Instanz,
die Sprache als `Accept-Language`.

**Fragen- und Themen-Sektion (seit WE3):** liegen ebenfalls im Paket und
kennen die App nicht. Was nur der Gastgeber hat, kommt über
`WebsiteStoryGastgeber`: Instanz, Anmeldung, Perspektive, Eingabegrenzen;
Dialog „Antworten anpassen“, Fuß der Antwort, Bild und Detailansicht als
Slots. Den Gastgeber der App baut `story/website-story-app.tsx` (Clerk,
Story-Kontext, Library-Konfig, App-Renderer); Belege, Katalog und „frühere
Fragen“ gehen über `WebsiteNavigation`.

**Teppich der Dokumente hinter der Fragen-Sektion (optional, Plan
`teppich-der-dokumente`, T2):** Reicht der Gastgeber `teppich: true`, liegt
hinter der ganzen Sektion eine Canvas-Ebene (`WebsiteTeppichEbene`): jedes
Dokument als Punkt an seinem festen Platz aus `GET /api/chat/<id>/teppich`.
Die Karte bleibt weiß; Klicks erreichen den Teppich nur dort, wo keine Karte
liegt. Klick auf einen Punkt öffnet das Dokument wie einen Beleg (Gastgeber
`detail`, sonst Navigation), Klick ins Leere blendet Kopfzeile und Karte aus,
ein zweiter Klick oder Escape holt sie zurück. Ohne `teppich` ändert sich
nichts. Die App reicht `teppich` nach dem Schalter
`publicPublishing.carpetEnabled` (Vorgabe aus; Formular „Öffentlich“ oder
`veroeffentlichung_setzen`); das Embed zusätzlich nur mit Prop `carpet`
(Standard an). Die Common-UX-Bühne ist seit T0b ausgebaut; das Paket
importiert kein `@commonux/*`.

## 1. `siteEnabled` = Website-Landingpage am Slug (KEIN web/-Snapshot mehr)

- Ist `publicPublishing.siteEnabled === true`, rendert `/explore/<slug>` als
  **Default-Ansicht** die Website-Landingpage (`WebsiteLandingLive`) statt der
  Galerie. Inhalt kommt aus **Live-Dokumenten** mit `detailViewType: website`
  (Menue sortiert nach `menu_order`).
- Die Galerie bleibt ueber Tab/Menue erreichbar; der Wechsel nutzt **explizit**
  `?view=gallery` (sonst faellt die leere URL wieder auf den Site-Default).
- **Banner (Welle S1):** Das Raster „Mehr aus dieser Bibliothek" wird vom
  Seiten-Doc gesteuert, nicht von Settings: `banner_tag` (Facetten-Filter
  `tags=`), `banner_title`, `banner_limit` (3–12, Vorgabe 6). Eine Sektion
  `<!-- section layout=banner -->` setzt es an diese Stelle der Seite; ohne
  Sektion steht es unter der Seite. Sortierung bleibt `sort=rating`
  (`prioritaets_index`), anonym lesbar. `heading_case: none` schaltet das
  `capitalize` der Vorlage ab. Ungueltige Werte werden geloggt, nie still
  ersetzt (`packages/module-website/src/banner.ts`, `website-detail-daten.ts`).
- **Banner ganz aus (Welle N4):** `banner_hidden: true` am Seiten-Doc nimmt
  das Galerie-Raster komplett von der Seite — weder in einer `banner`-Sektion
  noch angehaengt. Fuer Startseiten, bei denen es nur um die Frage geht und der
  Galerie-Link schon als Kachel steht (`?view=gallery`). Fehlt das Feld oder
  ist es nicht `true`, bleibt es beim Standard (Banner wird gezeigt).
- **Banner aus der Rangliste (Welle F3, ADR 0012):** `banner_sort` am
  Seiten-Doc: `rating` (Vorgabe, wie oben) oder `stars` — dann fragt das
  Banner `sort=stars&starred=1` an (Eintraege mit Stern, die meisten zuerst)
  und der Link „mehr Inhalte" nimmt `starred=1&sort=stars` mit, damit die
  Galerie die ganze Rangliste zeigt (Root-Modus als Adresse, Site-Modus als
  `extra` an `onShowGallery`). Voraussetzung ist
  `publicPublishing.starCountsPublic`; ohne ihn antwortet die Docs-Route
  anonym 403 und das Banner bleibt leer — `seite_pruefen` meldet das als
  Fehler, nicht der Renderer still. Unbekannter Wert: `bannerSortAus` wirft,
  Mapper loggt und rendert `rating`, `dokument_publizieren` warnt.
- **Design-Profil (Welle S2):** Farben und Schriften der Landingpage kommen
  aus `publicPublishing.siteTheme` (`SiteTheme` in `@ks/contracts`), nicht
  aus dem Code. Der Code kennt die Stellschrauben (CSS-Variablen, Flaechen
  `SITE_SURFACES`, registrierte Schriften in `src/lib/website/site-fonts.ts`);
  die Werte je Library setzen Formular und Bruecke ueber dieselbe Pruefung
  (`packages/module-website/src/site-theme.ts`: Hex-Farben, registrierte Schriften,
  bekannte Flaechen — alles andere wird abgewiesen). **Ohne Profil rendert
  die Vorlage „Oldies for Future" unveraendert** (`OLDIES_THEME`); nur
  genannte Flaechen weichen ab. Bausteine lesen Farben NUR ueber
  `surfaceStyle()` und die Variablen `--site-*` — keine festen Hex-Klassen
  mehr in `src/components/library/website/**`. Ein gespeichertes Profil,
  das die Pruefung nicht besteht, wird laut geloggt und die Vorlage gerendert.
- **Hero `campaign` und Kennzeile (S2):** `hero_layout: campaign` mit
  `hero_kicker` (Kennzeile im Bild), `hero_title2` (kursive Zweitzeile),
  `cta2_label`/`cta2_url` (zweiter Handlungsaufruf); `hero_title` ersetzt
  die Hero-Ueberschrift, `title` bleibt der Menuepunkt. Marker-Attribut
  `kicker="…"` setzt eine Versalzeile ueber die Sektions-Ueberschrift;
  Attributwerte in Anfuehrungszeichen duerfen Leerzeichen enthalten.
- **Hero `band` (N4, 2.65.0):** `hero_layout: band` rendert ein schlankes
  farbiges Band (kraeftiger Akzent des Profils, `--site-accent-strong`) mit
  `hero_kicker`, `hero_title` und `hero_subtitle`, niedriger als `campaign`.
  Ein `hero_image` ist optional und liegt als Hintergrund hinter dem Text
  (dunkler Schleier, weisser Text); die Hoehe des Bands bleibt gleich. Fuer Startseiten, die zuerst die Frage stellen und
  die Story-Sektion gleich darunter zeigen (Figma S1).
- **Ausschnitt des Kopfbilds (Owner 18.11.2026, 2.76.1):** `hero_image_position`
  richtet den Ausschnitt in der Hoehe aus, wo `band`, `campaign` und der
  Standard-Kopf das Bild mit `object-cover` zuschneiden (je breiter der
  Bildschirm, desto flacher): `top`, `center` (Vorgabe), `bottom` oder
  `0%`–`100%` — fuer Bilder, deren Wichtiges nicht in der Mitte liegt.
  `cover` zeigt das Bild ungeschnitten. Reine Funktion
  `packages/module-website/src/hero-bild-position.ts` (wirft bei ungueltigem Wert);
  der Mapper meldet ungueltig laut und zeigt die Mitte,
  `dokument_publizieren` nennt es als Warnung.
- **Heller Kopf (Owner 26.11.2026, 2.93.0):** `hero_tone: light` am
  Standard-Kopf (`hero_layout: overlay` mit `hero_image`) laesst den dunklen
  Schleier weg (`hero-light.tsx`): Bild am rechten Rand ausgerichtet
  (`object-position: 100% <hoehe>`, Hoehe aus `hero_image_position`), Text
  linksbuendig, senkrecht mittig, ab `md` in den linken drei Fuenfteln von
  `SECTION_WIDTH`, darunter ueber die volle Breite. `hero_title` gross und fett
  im Akzent (`--site-accent`), `hero_subtitle` fett in der Textfarbe der
  Flaeche `default` (ohne Farbwerte im Profil: Fast-Schwarz auf Weiss — der
  helle Kopf folgt dem Bild, nicht dem Dark-Mode), `cta_label` als eckiger,
  gefuellter Balken im Akzent; ohne `cta_url` eine reine Kennzeile (`<p>`,
  kein Link). `dark` ist die Vorgabe. Regel in
  `packages/module-website/src/hero-ton.ts`: `heroTon` wirft bei ungueltigem
  Wert — `dokument_publizieren` fuehrt ihn als FEHLER (kein Publizieren),
  `seite_pruefen` ebenso, der Mapper meldet laut und rendert dunkel (die
  oeffentliche Seite stirbt nicht daran). `light` an einem anderen
  `hero_layout` oder ohne `hero_image` bleibt ohne Wirkung und ist eine
  Warnung. Die Auswahl der Kopf-Variante steht in `website-kopf.tsx`.
- **Kein Kopf (2.48.1):** `hero_layout: none` rendert keinen `<header>`;
  die erste Sektion beginnt oben. Ein unbekannter `hero_layout`-Wert faellt
  im Renderer weiterhin auf `overlay` zurueck, `pruefeMarkdownDokument`
  (`dokument_publizieren`) nennt ihn als Warnung (`HERO_LAYOUTS`).
- **Bildspalte (2.48.1):** `image-left`/`image-right` nehmen `image_width`
  (`1/2` Vorgabe, `1/3` = Drittel Bild, zwei Drittel Text) und `image_align`
  (`center` Vorgabe, `top` = obenbuendig). Der Renderer setzt dafuer
  `md:grid-cols-3` + `md:col-span-2` bzw. `items-start`. Ungueltige Werte
  und die Attribute an Layouts ohne Bildspalte werfen im Parser;
  `seite_pruefen` nennt `bildBreite`/`bildAusrichtung` je Sektion.
- **Bloecke in Sektionen (S3):** innerhalb einer Sektion zerlegt
  `parse-section-blocks.ts` den Markdown in Text und Sonderbloecke:
  `<!-- stats -->` + Liste `- **Wert** Beschriftung` (Kennzahl-Kacheln),
  `<!-- chips label="…" -->` + Liste (Chips), `<!-- box label="…" kind=card|note -->`
  … `<!-- /box -->` (weisse Karte bzw. durchscheinender Streifen). Blockquotes
  bekommen den Randstreifen in Kennzeilenfarbe. Jede Sektion traegt die
  Folge als `blocks`; der Renderer (`section-content.tsx`) liest NUR diese.
  Kachel ohne `**Wert**`, Block ohne Liste, Kasten ohne Ende oder unbekanntes
  `kind` werfen im Parser — `seite_pruefen` meldet sie vor dem Publizieren.

- **Story-Sektion (Welle N1, Plan `website-story-sektion`):** `layout=story`
  setzt den Chat der Library an diese Stelle der Seite — EINE Fragebox
  (Owner 24.11.2026), darunter die Beispielfragen als Kacheln und NUR die
  juengste Antwort der Sitzung (Owner 08.11.2026: wie eine Suche — eine
  neue Frage ersetzt die Anzeige; `sichtbaresPaar` in
  `packages/module-website/src/story-sichtbares-paar.ts`). Die Box ist Eingabe
  UND Anzeige der gestellten Frage: der Text bleibt nach dem Senden stehen und
  ist editierbar, es gibt weder einen Block „Deine Frage" (`ohneFrage` an
  `StoryKonversation`) noch eine zweite Eingabe unter der Antwort. Weil die Box
  editierbar ist, steht ueber der fertigen Antwort „Antwort auf „<Frage>"" mit
  einem X (`website-story-antwort-kopf.tsx`, Owner 22.12.2026): Es blendet die
  Antwort aus und stellt die Ansicht vor der Frage her (leere Box,
  Beispielfragen offen, Teppich in Ruhe ohne Belegnummern und Auswahl). Geloescht wird nichts — die Frage bleibt in der Sitzung
  und zaehlt zu den frueheren; gemerkt je Library in `sessionStorage`
  (`use-antwort-schliessen.ts`). Im Vollbild fehlt das X (eigenes Kreuz). Jede
  angebotene Frage — Beispiel, populaer, Thema, Weiterfrage unter der Antwort —
  fuellt die Box und wird SOFORT gestellt (im Story-Modus fuellt eine
  Weiterfrage weiter nur das Feld). Gibt es eine Antwort, klappen die
  Beispielfragen zu einer Zeile ein (`website-story-beispiele.tsx`).
  **Gemeinsame Breite (Owner 24.11.2026):** Kopf (`campaign`, `cover`),
  Sektionen, Fragebox, Themen, Raster, Fusszeile und Detail nehmen ihre
  Breite aus `SECTION_WIDTH` (`surface-style.ts`, `max-w-5xl`) und fluchten ab
  `sm` an EINER linken Kante; kein Baustein setzt daneben eine eigene
  `max-w-*`-Stufe (`tests/unit/packages/module-website/sektions-breite.test.ts`).
  Reine Textsektionen und das Kontaktformular sind schmaler
  (`SECTION_READING_WIDTH`), stehen aber an derselben Kante, nicht mittig.
  Mit Teppich hat die Fragebox auf keiner Breite einen waagrechten
  Innenabstand. Ausnahme: der Kopf `band` (Text mittig).
  **Telefon (unter `sm`, Owner 24.11.2026):** Sektionen mit 16 px Rand und
  kleinerem Abstand (`px-4 py-10`), keine Karte in der Karte (mit Teppich
  ohne Innenabstand, die Antwort ohne Bild-Spalte in voller Lesebreite), die
  Beispielfragen als waagrechte Reihe zum Wischen, die Themen als Akkordeon
  (`useSchmal`, erstes Thema offen), Tippziele mindestens 44 px. Breit sind
  die Themen ebenfalls ein Akkordeon, anfangs alle zu (Owner 24.11.2026). Die
  Karten der zitierten Dokumente (`cards=column`) stehen unter der Antwort als
  waagrechte Reihe zum Wischen, ab `sm` (Tablet) als zweispaltiges Raster, ab
  `lg` als Spalte rechts. Der Name der Library steht auf dem Telefon in der
  TopNav neben dem Menue (`SiteLogo`, `data-site-titel`; dort gibt es kein
  Logo) — der Kopfstreifen der Erkunden-Seite zeigt ihn unter `sm` nicht noch
  einmal (`ExplorerRoot` mit `titelInNavigation`, die Ueberschrift bleibt fuer
  Vorleser). Ohne die Angabe (Embed ohne eigene Navigation) bleibt der Name
  im Kopf. Die Variante
  `max-sm:` erzeugt dieses Tailwind-Setup NICHT — Telefon ist der
  Grundzustand, `sm:` stellt die breite Darstellung her.
  **Vollbild der Frage (Telefon, Owner 24.11.2026):** Mit dem Absenden liegt
  DIESELBE Sektion fest ueber dem Bildschirm (`use-story-vollbild.ts`,
  `data-story-vollbild`) — kein Portal, kein zweiter Baum: oben die Fragebox
  mit Schliessen-Knopf, in der Mitte die Wolke, die Botschaft am unteren
  Rand; danach scrollt die Antwort als Leseansicht in der Sektion.
  **Kompakt im Vollbild (Owner 29.11.2026):** Solange gerechnet wird (Suche
  und Flug der Belege) UND ueber der fertigen Antwort ist die Fragebox
  `kompakt` — kleinere Schrift, der Text ueber die ganze Breite, KEIN
  Leeren-Knopf (das Vollbild hat sein eigenes Schliessen-Kreuz) und kein
  Anpassen-Knopf (der steht am Ende der Antwort); der Sende-Knopf liegt klein
  und leicht durchscheinend unten rechts ueber dem Text. Wer die Frage aendert,
  bekommt die grosse Box. **Einstellungen beim Rechnen:** Solange die Frage
  laeuft, steht ganz unten am Bildschirm EINE Zeile
  (`website-story-einstellungen.tsx`): links die Labels der gewaehlten Werte,
  ganz rechts das Regler-Symbol — zusammen EIN Knopf zum Dialog „Antworten
  anpassen"; die Botschaft laesst ihr Platz (`mitFuss`). Die Labels sind
  `PerspektiveLabels` aus `@ks/module-story` — EINE Darstellung fuer diese
  Zeile und den Fuss jeder Antwort (Website, Story-Modus, Chat): nur Werte
  (Sprachkuerzel, Laenge, Perspektive), nie die Frage dazu, nicht Festgelegtes
  fehlt; einzeilig je Mehrfach-Feld der erste Wert mit „…". Wer im Dialog
  etwas aendert, wartet die alte Antwort nicht ab: die laufende Frage wird
  abgebrochen und mit den neuen Einstellungen neu gestellt (`useNeuStellen`
  mit `neuStarten`), und der ganze Ablauf beginnt SICHTBAR von vorn
  (`neustarts` → `useTeppichAblauf`: Botschaft ab der ersten Zeile, Knaeuel
  neu). Speichern ohne Aenderung startet nichts neu. Die Botschaft ist KEIN Blatt
  mehr: kein Rahmen, kein Hintergrund, kein Schatten — der Text laeuft in schwarzer
  Schrift ueber der Wolke, mit einem Hof in der Farbe der Flaeche (`website-teppich-botschaft.tsx`). **Schreiben im Vollbild (R5):** Schon der Tipp
  in die Fragebox oeffnet es (`oeffnen`), damit ueber der Tastatur Platz ist:
  die Box gross (mehrzeilig, Antwortlaenge, breiter Sende-Knopf), darunter
  die Beispielfragen. Gross ist sie, solange eine neue Frage entsteht (noch
  keine gestellt oder der Text geaendert), sonst die schmale Zeile ueber der
  Antwort. Die Huelle um die Box ist in der Seite und im Vollbild DIESELBE —
  das Feld darf beim Wechsel nicht neu eingehaengt werden, sonst verliert es
  Fokus und Tastatur. Zu geht es nur durch den Leser; dann steht die
  Antwort inline in der Seite. Solange das Vollbild steht, haelt der Anker die
  Hoehe der Sektion, die Seite scrollt nicht, und `useZurFrageScrollen` tut
  nichts. Ist die Fragebox aus dem Bild, bleibt auf dem Telefon eine
  Frage-Leiste am unteren Rand (`website-story-frage-leiste.tsx`), nur solange
  die Seite der Sektion im Bild ist. Aeltere Fragen erreicht der
  Verweis „N fruehere Fragen dieser Sitzung im Story-Modus" unter der
  Antwort (`?mode=story&q=<queryId der juengsten frueheren Frage>`, Ziel-
  aufloesung wie die Kacheln; ohne `q` zeigte der Story-Modus nur die
  Uebersicht), kein Loesch-Knopf;
  **Graph-Ansicht (Owner 24.11.2026):** „Graph ansehen" legt die Ebene des
  Teppichs als eigene Seite ueber den Bildschirm (`fixed`, in der Farbe der
  Flaeche; die Sektion steht dann auf `z-50`). Kopfzeile mit Schliessen-Knopf
  und Zoom-Knoepfen; Mausrad und zwei Finger zoomen, Ziehen verschiebt
  (`use-teppich-sicht.ts`, die Sicht liegt an der Szene, Punkte wachsen nur
  mit der Wurzel). Ein Tipp auf einen Punkt WAEHLT ihn (Karte mit Titel und
  „Dokument oeffnen"), ein Tipp ins Leere waehlt ab. Zu geht sie NUR ueber
  den Knopf oder Escape, nie ueber den Hintergrund. Steht eine Antwort, sind
  ihre Belege doppelt so gross und halten Respektabstand: die uebrigen Punkte
  weichen aus ihrem Umkreis, Belege ruecken auseinander
  (`teppich-respekt.ts`); beim Treffen haben sie Vorrang. Das gilt schon am
  Ende der Animation HINTER der Antwort und in der Graph-Ansicht. Belege
  stehen als MARKEN wie im Text der Antwort (`zeichneMarken`, Vorbild
  `Zitatmarke` Groesse `text`): Kreis von 20 px, duenner Rand im Akzent der
  Site (`--site-accent-ink`), innen weiss, die Nummer mittig in 12 px
  halbfett, Schrift der Seite — auch in der Storyline. Am Rechner weicht die
  Liste der Storyline der Botschaft links oben aus (`storylineLage` mit
  `frei`): rechts daneben, bei wenig Breite darunter. Hinter dem Text ist die Wolke blass
  (Deckkraft `HINTEN` in `teppich-bild.ts`, Belege zurueckhaltend), in der
  Graph-Ansicht hat sie ihre normalen Farben. Eine neue Frage schliesst
  sie. Mit der Maus oeffnet ein Klick auf eine freie Stelle der Wolke sie
  weiterhin, mit dem Finger nicht.
  Der Knopf „Antworten anpassen" steht dezent als Regler-Symbol IN DER
  FRAGEBOX, neben dem Senden (Owner 24.11.2026, zweiter Entscheid des Tages:
  dort entsteht die Frage; vorher stand er im Kopf der Antwort). Die
  ANTWORTLAENGE waehlt man in diesem Dialog (`antwortLaenge` am Slot
  `perspektiveDialog`, Abschnitt `AntwortLaengeAbschnitt`), nicht mehr in der
  Box; sie gilt wie die uebrige Wahl mit dem Speichern, und die sichtbare
  Frage wird damit neu gestellt. Ohne Dialog des Gastgebers gibt es weder
  Knopf noch Laengenwahl — dann gilt die Vorgabe.
  Am ENDE JEDER ANTWORT steht derselbe Dialog noch einmal als beschrifteter,
  gut sichtbarer Knopf „Diese Antwort aus einer anderen Perspektive neu
  generieren" (Owner 28.11.2026: das Regler-Symbol allein wird kaum
  gefunden; es bleibt in der Box). Waehrend eine Antwort laeuft, ist er
  gesperrt; ohne Dialog des Gastgebers fehlt auch er.
  Belege einer Antwort und die Perspektive („Antworten anpassen") kommen als
  Blatt, nie von selbst. Dokumentgetrieben: Markdown VOR dem Block
  `<!-- questions -->` (+ Markdown-Liste) steht ueber der Eingabe, die Liste
  sind die Beispielfragen, Markdown DANACH steht darunter; Marker-Attribut
  `placeholder="…"` fuer das Eingabefeld. Keine Library-Einstellung, kein
  Frontmatter-Feld. Regeln im Parser (`parse-website-sections.ts`, werfen):
  `questions` nur in `layout=story`, `placeholder` nur dort, hoechstens EINE
  Story-Sektion je Seite (Sitzung und Story-Zustand sind geteilt).
  `seite_pruefen`/`dokument_publizieren` warnen bei einer Story-Sektion ohne
  Fragen. Die Sektion ist der dritte Gastgeber der Story-Bausteine
  (`@ks/module-story`: `useStoryKonversation` mit `ohneUebersicht`,
  `StoryEingabeInline`, `StoryKonversation`; `@ks/module-explorer`:
  `ReferencesSheet`/`BelegListe`) und teilt Sitzung und Perspektive mit dem
  Story-Modus. Montage ueber `storySlot` in `WebsiteDetail`
  (`website-landing-live.tsx`, faul geladen); ohne Slot (Archiv-Vorschau)
  zeigt `WebsiteStorySektionRahmen` die Fragen als Liste. Ein Beleg oeffnet
  sein Dokument wie eine Banner-Karte: Site-Modus `onShowGallery({ doc })`,
  Root-Modus Galerie-Adresse mit `?doc=`; die zitierten Dokumente kommen
  ueber `docs/by-fileids`.

- **Facettenfilter und populaere Fragen der Story-Sektion (09.11.2026, SFSCON):**
  Marker-Attribut `filter="year=2026"` (mehrere Paare mit `;`, Werte mit `,`;
  `packages/module-website/src/story-filter.ts`) beschraenkt Chat, Belege und die Zahl des
  Katalogs auf die Facette — als `GalleryFilters` an `useStoryKonversation`,
  der Stream nimmt sie als Adress-Parameter wie die Galerie. Der Filter steht
  als Chip im Kopf der Story-Karte (`website-story-status.tsx`), nie unsichtbar.
  Block `<!-- popular n=5 -->` (nur in `layout=story`, ohne Liste, `n` 1–12):
  die meistgestellten Fragen der Library aus dem Fragen-Log der letzten 30 Tage
  (`GET /api/chat/<libraryId>/popular-questions?limit=&days=`, anonym bei
  oeffentlicher Library, nur Fragetext und Zaehler; Themenuebersicht zaehlt
  nicht), als Chips unter den Beispielfragen; ohne Treffer kein Block. Parser
  wirft bei `filter`/`popular` ausserhalb von `layout=story` und bei unlesbarem
  Filter; `seite_pruefen` nennt je Story-Sektion `filter` und `populaer`.
  Design-Profil: Schriften `source-sans`, `source-code` und Feld `fontKicker`
  (Kennzeilen/Plaketten, `--site-font-kicker`; Vorgabe `fontHeading`).
- **Karten-Darstellungen, Regelsaetze und Bezeichnung der Story-Sektion
  (Owner 09.11.2026, Figma Klickmodell D0 S2-A/S2-B, Plan `website-story-sektion` N6):**
  Marker-Attribut `cards=column|inline|hidden` (nur `layout=story`, Vorgabe
  `hidden` = heutige Antwort mit Belege-Blatt; `packages/module-website/src/types.ts`
  `StoryCards`). `column`: alle zitierten Dokumente als Galerie-Bildkarten
  (`DocumentCard`, kompakt, Zitatnummer als `Zitatmarke groesse="karte"` oben
  links; `website-story-vortragskarte.tsx`) in einer Spalte rechts neben der
  Antwort — ab `lg` zwei Spalten `2fr/1fr`, Spalte `self-start`, NICHT
  sticky, so lang wie noetig, unter `lg` ein Raster unter der Antwort
  (`website-story-vortragsspalte.tsx`). `inline`: die Antwort zweispaltig je
  Absatz — der rohe Markdown in Bloecke (Leerzeilen-Absaetze, Listenpunkte;
  `packages/module-website/src/story-karten.ts`), je Block die erste noch nicht gezeigte
  Dokumentnummer, Zeile Karte links (1/3) + `AntwortText` des Blocks rechts,
  Bloecke ohne neue Nummer volle Breite, nicht zugeordnete Dokumente als
  Raster darunter, Telefon Karte ueber dem Absatz
  (`website-story-antwort-zweispaltig.tsx`); setzt einen Regelsatz voraus,
  der je Dokument einen Absatz schreibt. KEINE Obergrenze der Kartenzahl.
  Beide nur bei fertiger Antwort mit Belegen und NUR in der Website-Sektion
  (Haken `antwortDarstellung`/`quellenPlakette` an `StoryKonversation`,
  Vorgabe unveraendert); Story-Modus und Galerie-Chat zeigen weiter Antwort
  mit Belegliste. Der Klick auf eine Karte oeffnet den Eintrag wie eine
  Banner-Karte (`use-website-story-navigation.ts`); „weitere …" unter den
  Karten und der Knopf im Antwortkopf oeffnen das Belege-Blatt mit den
  Textstellen. Marker-Attribut `rules=<name>` (nur `layout=story`, Name klein
  `a-z 0-9 - _`): die Sektion waehlt einen benannten Regelsatz der Library
  (`config.chat.antwortregelnVarianten`, Settings „Benannte Regelsaetze"
  unter den Antwortregeln, Bruecke `konfiguration_setzen varianten`), der
  als Adress-Parameter `rules` an den Chat-Stream geht und dort statt
  `antwortregeln` gilt (`waehleAntwortregeln`; unbekannter Name = HTTP 400
  vor dem Stream; der aufgeloeste Text geht wie heute in den Cache-Hash, der
  Name steht als `regelsatz` am Query-Log und in der Konfig-Anzeige). Ohne
  `rules` — Story-Modus, Galerie-Chat, Golden-Set — gilt
  `antwortregeln`. Die Bruecke kann den Regelsatz seit 2.106.0 waehlen
  (`frage_stellen regelsatz`, derselbe Text und Cache-Schluessel wie der
  Reiter); ohne Angabe gilt auch dort `antwortregeln`. **Art der Antwort** (Owner 01.12.2026): Hat die
  Library Regelsaetze mit Bezeichnung (`chat-contracts.md`, „Art der
  Antwort"), waehlt der Besucher die Art selbst — als Reiter am Anfang der
  Antwort (`website-story-art-reiter.tsx`, Haken `antwortTitel` an
  `StoryKonversation`), dort, wo sonst das Wort „Antwort" steht. An ERSTER
  Stelle stehen immer die „Standpunkte" (bis 26.12.2026 „Zusammenfassung"; kein `rules`, die Antwort nach
  `antwortregeln`), danach die Regelsaetze mit Bezeichnung in der Reihenfolge
  der Konfiguration. VORAUSGEWAEHLT ist mit Auswahl IMMER die
  „Standpunkte": `rules=<name>` der Sektion wirkt dann nicht mehr
  (`seite_pruefen` warnt) und gilt nur noch in Libraries OHNE Regelsatz mit
  Bezeichnung. VOR der ersten Antwort waehlt
  der Besucher an der WEICHE (Owner 25.12.2026, `use-story-weiche.ts`,
  `website-story-weiche.tsx`): Die erste Frage der Sitzung wartet, je Art
  steht eine Karte mit Name, Erklaerung und i-Symbol da, ein Klick waehlt und
  fragt. Keine Weiche ohne waehlbare Art, nach einer Wahl oder wenn die
  Sitzung schon eine Frage hat. Bilder tragen die Karten nur, wenn jede Art
  einen Namen mit fester Bedeutung hat (ohne Regelsatz, `einladung`).
  An der Antwort ist die geltende Art markiert; unter JEDEM Reiter steht seine
  Erklaerung (Owner 26.12.2026), auf dem Telefon nur die der geltenden Art;
  ein Tipp auf einen anderen Reiter stellt die sichtbare Frage
  sofort in dieser Art neu. Neben dem geltenden Reiter steht ein i-Symbol
  (Prompt-Info, Owner 01.12.2026, `website-story-prompt-info.tsx`): Ein Tipp
  oeffnet ein Fenster, das zeigt, wie die Frage an das Sprachmodell
  formuliert ist — nur eine Ueberschrift und darunter EIN Text zum Scrollen
  (Anweisung, Frage, Vorgabe zur Laenge; Quellen und technische Vorgaben nur
  kursiv benannt), ohne Zwischenueberschriften, Erklaerung im Kopf oder
  Modellnamen; geladen wird erst beim Oeffnen (`chat-contracts.md`,
  „Prompt-Info"). Dieselbe Wahl steht im Dialog „Antworten
  anpassen" (Abschnitt „Art der Antwort", je Art eine Zeile mit Erklaerung, wirksam mit dem Speichern). Jede
  Aenderung stellt die sichtbare Frage neu (`useNeuStellen`, wie Sprache und
  Laenge). Die Reiter-Zeile bricht nie um; bei vielen oder langen
  Bezeichnungen laeuft sie nach rechts aus und laesst sich wischen —
  Bezeichnungen deshalb kurz halten (ein Wort; „Standpunkte" plus ein
  Wort bis rund 14 Zeichen passt bei 360 px in eine Zeile). KEIN Label in
  der Einstellungszeile und KEIN zweiter Knopf am Ende der Antwort. Ohne
  Regelsatz mit Bezeichnung gibt es weder Reiter noch Abschnitt, das Wort
  „Antwort" bleibt. Die Wahl gilt fuer die laufende Sitzung der Seite
  (`websiteAntwortArtAtom`, je Library) — nicht im Profil, nicht im
  localStorage. Logik: `antwort-art.ts`,
  `use-antwort-art.ts`; der Gastgeber nennt die Arten (`antwortArten`). Tests:
  `tests/unit/website/antwort-art.test.ts`,
  `tests/unit/website/story-sektion-antwort-art.test.tsx`. `seite_pruefen` nennt `kartenDarstellung` und `regelsatz`
  und meldet `rules` ohne Regelsatz in der Library als Fehler. Bezeichnung der
  Eintraege: `publicPublishing.gallery.itemLabel`/`itemLabelPlural` (beide
  oder keins; Settings „Veroeffentlichung", Bruecke
  `veroeffentlichung_setzen gallery`), EINSPRACHIG je Library; `eintragsBezeichnung`
  (`packages/module-website/src/eintrags-bezeichnung.ts`) setzt sie in Plakette („5 Talks
  zitiert"), Knopf („Talks anzeigen"), Spaltentitel, Verweis und Blatt-Titel;
  ohne Eintrag die heutigen i18n-Texte.
  Nachzug 10.11.2026 (Owner): (1) Die Karten stehen in der niedrigen
  Teaser-Form (`DocumentCard teaser`, wirkt auf die Standard-Karte): kein
  Cover-Thumbnail (Cover und Personenbild standen fast gleich gross
  nebeneinander), keine Zeilen Autor/Seiten/Datum, Track-Plakette oben neben
  dem Jahr — die Hoehe ist dort kostbar. (2) Solange die
  `DocCardMeta` der zitierten Dokumente laden, steht je Dokument ein
  Platzhalter mit Nummer und Titel aus der Referenz (`kartenEintraege(…, laedt)`,
  `useBelegDokumenteStand`); die Karten-Ansicht ist mit der fertigen Antwort
  da und springt nicht nachtraeglich aus der Textantwort um. (3) Der Klick auf
  eine Karte oder auf „Detailansicht oeffnen" im Belege-Blatt oeffnet die
  `DetailOverlay` der Galerie UEBER der Startseite (`website-story-detail.tsx`,
  faul geladen, lokaler Zustand ohne Adress-Parameter, ohne „In Story Mode
  ansehen"); die Seite mit Frage und Antwort bleibt im Hintergrund. Nur der
  Weg in den Katalog fuehrt in die Galerie; ein Beleg, dessen Dokument hier
  nicht geladen ist, geht gemeldet (`console.warn`) dorthin.
- **Themenuebersicht als Sektion (Owner 18.11.2026, Werkzeugsatz 2.76.0):**
  `<!-- section layout=topics -->` zeigt das Inhaltsverzeichnis des
  Story-Modus auf der Seite: Markdown der Sektion (Kennzeile, Ueberschrift,
  Einleitung) ueber einer Karte je Thema mit Kurztext und den vorgeschlagenen
  Fragen (`website-themen-rahmen.tsx`). Die Gliederung kommt wie im
  Story-Modus ueber die Systemfrage `STORY_TOC_QUESTION` und den Antwort-Cache
  (`use-website-themen.ts` mit `useStoryStream`), mit der Perspektive der
  Story-Sektion (`use-website-perspektive.ts`, beide Sektionen rechnen
  dieselbe), aber OHNE deren Regelsatz und ohne Sitzung. Ein Klick auf eine
  Frage legt einen Auftrag ab (`websiteStoryFrageAtom`); die Story-Sektion
  nimmt ihn genau einmal an, rollt zu sich hinauf und stellt die Frage — laeuft
  noch eine Antwort, steht die Frage im Eingabefeld (`auftragSchritt` in
  `packages/module-website/src/story-frage-auftrag.ts`). Regeln im Parser (werfen):
  `topics` nur mit einer Sektion `layout=story` auf derselben Seite,
  hoechstens eine je Seite, kein Bild-Auszug; die Story-Attribute und
  -Bloecke bleiben `story` vorbehalten. Montage ueber denselben `storySlot`
  (faul geladen); ohne Slot (Archiv-Vorschau) zeigt der Rahmen einen Hinweis.
  Fehlende Gliederung oder Stream-Fehler stehen als Klartext in der Sektion
  und in der Konsole, nie als leere Flaeche.
- **Kacheln mit Link (Welle N2, Plan `website-story-sektion`):**
  `<!-- cards -->` + Liste `- **Titel** Text [Linktext](Ziel)` in JEDER
  Sektion (nicht nur Story): drei Karten nebeneinander ab `md`, Karte im Stil
  `box kind=card` (`section-cards.tsx`). Ziele (`kartenziel.ts`, reine
  Funktion): `?view=gallery`, `?mode=story`, `?site=<slug>` oder eine
  absolute `http(s)`-Adresse; alles andere wirft. Eintrag ohne `**Titel**`
  oder ohne Link und ein Block ohne Liste werfen ebenfalls — beim Lesen, also
  vor dem Publizieren. Der Text darf fehlen. Der Klick wechselt im Site-Modus
  ohne Neuladen (`onShowGallery`, `onShowStory` aus dem `siteView`-Slot der
  Galerie, `?site=` ueber nuqs); im Root-Modus fuehren `?view=gallery` und
  `?mode=story` auf die Adresse der Explore-Seite; ohne Navigation (Archiv-
  Vorschau, Kacheln in einer Story-Sektion) bleibt es ein gewoehnlicher
  Link. `seite_pruefen` nennt je Sektion `karten` (Anzahl) und meldet ein
  `?site=`-Ziel ohne website-Doc als toten Link. Der Pfeil der Karte kommt vom
  Renderer — kein `→` in den Linktext schreiben (sonst doppelt).
- **Karten-Symbol (Welle N4):** ein fuehrendes `:name:` am Textanfang gibt der
  Karte ein Symbol (gruen, ueber dem Titel): `- **Titel** :archive: Text
  [Link](Ziel)`. Erlaubt sind `CARD_ICON_NAMES` (archive, list, help, book,
  search, map, info, compass, leaf, users, file, calendar, image, message,
  sparkles) — ein unbekannter Name wirft beim Lesen (kein stiller Fallback).
  Neue Symbole: `CARD_ICON_NAMES` (`parse-section-blocks.ts`) UND die Map in
  `section-cards.tsx` ergaenzen.

## 1b. Website eines Wir-Raums über den Link (Welle BR8, Owner-Entscheid 21.12.2026)

Eine **nicht öffentliche** Library (Wir-Raum) kann ihre Website über den Link
zeigen: Wer `/explore/<slug>` kennt, sieht die Seiten auch ohne Konto — wie eine
nicht gelistete Seite. Schalter `publicPublishing.siteLinkVisible`, **Vorgabe
aus**, seit 25.12.2026 von **Owner und Co-Creators** gesetzt (siehe „Freigeben“).
Er wirkt nur mit `siteEnabled` und ohne `isPublic` (`linkSichtWirkung` in
`src/lib/website/link-sicht.ts`: `wirksam | aus | oeffentlich | ohne_website`).

- **Server erzwingt** (nicht nur die Oberfläche): `ladeLinkWebsiteKontext`
  (`src/lib/chat/link-website-kontext.ts`) öffnet die Library ohne
  Mitgliedschaft NUR für zwei Lese-Routen: `docs` mit
  `detailViewType=website` (sonst 403, zusätzlich strenger Filter auf
  `docMetaJson.detailViewType`) und `doc-meta` einer Website-Seite (jedes
  andere Dokument `exists: false`, Geheimnisse wie `testimonialWriteKey` nie).
  Alle übrigen Routen (Chat, Stream, Fragen-Log, Suche, Facetten, Teppich,
  `by-fileids`, Verbrauch, Kontakt) bleiben bei `loadLibraryChatContext` und
  damit für Fremde zu. Neue Routen dürfen `ladeLinkWebsiteKontext` nur für
  Website-Seiten nutzen.
- **Explorer:** `GET /api/public/libraries/[slug]` liefert für den Wir-Raum
  eine knappe Antwort mit `nurWebsite: true` (ohne Chat-Konfig, Mitreden,
  Sterne, Teppich; `link-sicht-library.ts`). Kontext `link`: `ExplorerRoot`
  rendert nur den Slot `renderSiteOnly` (keine Galerie, kein Story-Modus, TopNav
  nur Home und Seiten). Ohne Slot lädt der Explorer die Link-Sicht nicht —
  **das Embed bleibt bei ausschließlich öffentlichen Inhalten** (ADR 0008,
  Nachtrag a). Angemeldete Teilnehmende (Owner, Co-Creators, Leserinnen,
  `canReadLibrary`) laden über `explore-by-slug` die volle Sicht.
- **Sichtbarkeit je Abschnitt** (Owner 25.12.2026, ersetzt `linkSichtSektion`):
  `<!-- section layout=… sichtbar=teilnehmende -->` schützt einen Abschnitt; jeder
  andere Wert wirft. Im Wir-Raum sind `story`, `topics`, `banner` und das
  angehängte Raster immer geschützt, in öffentlichen Libraries nur Markiertes.
  `besucherSicht` (`@ks/module-website`, rein) ersetzt geschützte Abschnitte
  durch ein Türschild. **Der Server wendet das an**, nicht der Client:
  `seiteFuerFremde` (`src/lib/website/besucher-seite.ts`) liefert ohne
  Lesezugang eine Erlaubnisliste von Feldern, auch für Übersetzungen. Ein neues
  Feld am Dokument ist damit zu, bis es dort steht. Unlesbare Marker: der ganze
  Text bleibt zurück, laut geloggt. **Jede neue Route, die Website-Seiten an
  Fremde gibt, geht durch `seiteFuerFremde`** (heute `doc-meta`, `doc-by-slug`;
  `doc-translations` verlangt Lesezugang).
- **Vorschau:** `?ansicht=fremde` an `/explore/<slug>`; der Server antwortet wie
  einer Person ohne Zugang.
- **Freigeben** (`src/lib/library-access/website-freigabe.ts`): EIN Schreibweg
  für App (`PUT /api/libraries/[id]/website-freigabe`, Seite
  `/settings/website`) und Brücke. Owner und Co-Creators setzen `siteEnabled`,
  `siteLinkVisible` und `slugName`, solange er leer ist; jedes andere Feld 403,
  nichts gespeichert. `PUT …/public` bleibt für diese Felder Owner-Sache.
- **Mail an den Owner** (`src/lib/website/website-meldung.ts`): wenn jemand
  anderes die Website für Fremde öffnet oder sich `oeffentlicherTeil` einer
  Seite ändert. Gesammelt zehn Minuten je Person und Library
  (`website_meldungen`), nie bei Änderungen nur an geschützten Abschnitten.
  Wer einen neuen Weg baut, der `docMetaJson` einer Seite ändert, ruft
  `meldeSeitenAenderung`.
- **Zugang anfragen** (`zugriff-anfragen-knopf.tsx`): Anonyme melden sich an und
  kommen zurück; Angemeldete stellen die Anfrage über `access-request`
  (`anfrage-ziel.ts`: öffentlich mit `requiresAuth` oder Website, Wir-Raum mit
  wirksamer Link-Sicht; sonst 404/400). `access-check?fuer=tuerschild` fragt nach
  dem Lesezugang statt danach, ob die Library öffentlich ist. Mails an Owner,
  Moderation und aktive Co-Creators, je Person eine; über Anfragen entscheiden
  sie alle, die erste Entscheidung gilt (409 danach). Doppelte Klicks ergeben
  eine Anfrage, nach einer Ablehnung ist ein Tag Pause (429). Das
  Kontaktformular bleibt in der Link-Sicht aus.
- **Keine eigene Domain** (Owner-Entscheid 22.12.2026, vorerst): Die
  Link-Sicht gibt es nur auf der Hauptplattform. `/` einer gemappten Domain war
  schon zu (`root-landing.ts` verlangt `isPublic`), `/explore/<eigener-slug>`
  dort aber nicht — die Middleware erlaubt den eigenen Slug, die Lese-Routen
  kannten den Host nicht. Jetzt prüfen `public/libraries/[slug]`,
  `ladeLinkWebsiteKontext` (`docs`, `doc-meta`) und `ladeAnfrageZiel` den Host
  (`src/lib/website/link-sicht-host.ts`): jede per `PUBLIC_DOMAIN_LIBRARY_MAP`
  gemappte Domain bekommt keine Link-Sicht (404, laut geloggt `[link-sicht]`).
- **Nicht gelistet:** Übersichten und Startseite nehmen nur `isPublic`
  (`showOnHomepage` bleibt für nicht öffentliche Libraries wirkungslos); eine
  Sitemap gibt es nicht; `src/app/explore/[slug]/layout.tsx` setzt für jede
  nicht öffentliche Library `noindex, nofollow`.
- **Brücke (2.144.0):** `veroeffentlichung_lesen`/`konfiguration_lesen` nennen
  `siteLinkVisible` und `siteLinkSicht`; `seite_pruefen` nennt unter
  `linkSicht.ausblendungen` je Seite, was Besucher ohne Teilnahme nicht sehen
  (`was`) und was offen bleibt (`offen`, 2.150.0, auch vor dem Einschalten).
- Tests: `tests/unit/api/wir-website-link-sicht.test.ts`,
  `tests/unit/packages/module-explorer/explorer-link-sicht.test.tsx`,
  `tests/unit/packages/module-website/link-sicht.test.tsx`,
  `tests/unit/api/wir-website-zugriff-anfragen.test.ts`,
  `tests/unit/library/website/zugriff-anfragen-knopf.test.tsx`,
  `tests/unit/api/tuerschild-ausgaenge.test.ts`,
  `tests/unit/api/website-freigabe.test.ts`,
  `tests/unit/api/zugang-anfragen.test.ts`,
  `tests/unit/packages/module-website/besucher-sicht.test.ts`.

## 2. Entferntes Legacy — NICHT wiedereinfuehren

Das alte `web/`-Snapshot-Publishing (statischer HTML-Upload nach Azure, iframe-
Einbettung) ist **entfernt**. Nicht neu anlegen:

- Routen `publish-site` / `depublish-site` (geloescht).
- `AzureStorageService.uploadPublicSiteFile / getPublicSiteFileUrl /
  getPublicSiteBlobPath` (entfernt).
- Config-Felder `sitePublished`, `siteUrl`, `siteVersion`, `sitePublishedAt`
  (entfernt). Es bleibt allein `siteEnabled`.
- Kein iframe-`siteViewSrc` mehr in `gallery-root` / Explore.

## 3. Root `/` + Variante B (host-basiert)

- `getRootLandingTargetForHost(host)` in `src/lib/root-landing.ts` entscheidet
  pro **Host**: 1) Domain->Slug aus ENV `PUBLIC_DOMAIN_LIBRARY_MAP`,
  2) Fallback globale `rootLibrarySlug` (app_config-Singleton).
- Eine gemappte Domain (z. B. `oldiesforfuture.org`) rendert `/` **shell-frei**
  (keine TopNav) die Landingpage ihrer Library. `knowledgescout.org` bleibt
  **unveraendert** (Uebersicht bzw. globale Config).
- **Layout UND Page MUSSEN denselben host-abhaengigen Wert lesen**
  (`src/app/layout.tsx` fuer die Shell-Ausblendung, `src/app/page.tsx` fuer den
  Inhalt) — sonst Shell/Content-Divergenz und TopNav-Flash.
- `PUBLIC_DOMAIN_LIBRARY_MAP`: ungueltiges JSON wird **laut geloggt** und
  ignoriert (kein stiller Fallback, siehe `no-silent-fallbacks.mdc`).

## 4. website-Docs sind kein Galerie-Inhalt

- In der **oeffentlichen Slug-Galerie** werden `website`-Docs ausgeblendet:
  `/explore/<slug>` gibt `hideWebsiteDocs` -> `excludeDetailViewType=website` an
  die Docs-API. **Serverseitig** gefiltert, damit Liste, Gruppierung UND Zaehlung
  konsistent sind.
- Die **interne** Galerie (`/library/gallery`, Owner) zeigt sie weiter
  (Verwaltung/Bearbeitung).

## 5. Bilder oeffentlicher Landingpages

- Oeffentliche (anonyme) Landingpages laden Bilder ueber **direkte, anonym
  lesbare Azure-Blob-URLs**, NICHT ueber die auth-gegatete `web/`-Route
  (`/api/library/<id>/web/...` erfordert Login und ist damit fuer anonyme
  Besucher ungeeignet).

## 6. Publizieren ueber die MCP-Bruecke (Werkzeugsatz 2.36.0)

- Eine Website-Seite ist eine Markdown-Quelle im Storage (Konvention
  `Webseite/Seiten/`), deren Transformation `website-page` am Twin haengt
  und deren Meta-Dokument die Landingpage liest. `dokument_publizieren`
  stellt genau das her, **ohne Sprachmodell**; ein zweiter Aufruf
  aktualisiert. Der Vorlagenname ist Teil des Artefakt-Schluessels und
  bleibt `website-page` (Website) bzw. `markdown-page` (andere Markdown-Quellen).
- **Uebersetzen ist ein eigener Schritt** (2.88.0, Befund 25.11.2026):
  `dokument_publizieren` uebersetzt NICHT. Uebersetzungen entstehen als Jobs
  `phase-translations`, einer je Zielsprache; sie loest der Knopf
  „Publizieren" in der Galerie-Tabelle aus — dort stehen website-Seiten nicht —
  oder `dokument_uebersetzen` (Owner und Moderation). Zielsprachen aus dem
  Auftrag, sonst `config.translations.targetLocales`; nach einer Textaenderung
  mit `erzwingen: true`. Der Worker prueft bei website-Seiten Marker und
  Bild-Adressen (`website-translation-guard.ts`). Gelesen wird die
  Uebersetzung nach der Sprache der Oberflaeche (`x-locale`).
- Vor dem Schreiben prueft die Bruecke `detailViewType`, Pflichtfelder der
  Registry, die Sektions-Marker (der Parser wirft) und ob Bild-URLs anonym
  ladbar sind (§5). Warnungen blockieren bis `trotzWarnungen`, harte Fehler
  immer — kein stilles Publizieren eines kaputten Dokuments.
- Felder an publizierten Dokumenten (z. B. ein Tag zur Auswahl fuer das
  Banner) setzt `dokument_felder_setzen` an Twin-Frontmatter UND
  Meta-Dokument (`doc-meta-felder.ts` spiegelt die Facetten auf oberster
  Ebene wie `meta-document-builder.ts`). Pipeline-Felder
  (`prioritaets_index`, `bewertung_*`) und Pflichtfelder sind gesperrt.
- Bilder fuer die Landingpage legt `bild_veroeffentlichen` aus dem
  Library-Storage (`web/images/`) in den oeffentlichen Blob
  (`src/lib/services/website-image-blob.ts`, dieselbe Konvention wie das
  Spiegelskript); die Seiten tragen nur diese anonymen URLs.
- `publicPublishing` (Slug, `isPublic`, `siteEnabled`, Logo, Galerie-Texte,
  seit S2 das Design-Profil `siteTheme`)
  setzen Formular UND Bruecke (`veroeffentlichung_setzen`) ueber dieselbe
  Validierung und denselben Merge in
  `src/lib/services/public-publishing-validation.ts`. Wer eine Regel
  aendert, aendert sie dort — nie in der Route allein. Der API-Schluessel
  geht nie ueber die Bruecke.
- `seite_pruefen` ist die Vorschau ohne Browser und nutzt dieselben Regeln
  wie der Renderer (`site-navigation.ts`, `parse-website-sections.ts` aus
  `@ks/module-website`).

- **Knopf in der App (Vorhaben 5, Welle BR4):** In der Datei-Vorschau einer
  Markdown-Datei mit `detailViewType: website` (Reiter „Original“,
  `src/components/library/website-seite/`) stehen „Seite prüfen“ und „Seite
  veröffentlichen“ — nur für Besitzerin und Co-Creators (Stufe mitgestalten,
  `isCoCreatorOrOwner`, bei jedem Aufruf serverseitig; Leserinnen sehen die
  Knöpfe nicht). Sie rufen DIESELBEN Funktionen wie die Brücke
  (`pruefeWebsiteSeiten` = `seite_pruefen`, `veroeffentlicheWebsiteBilder` =
  `bild_veroeffentlichen`, `publiziereMarkdownQuelle` = `dokument_publizieren`),
  Ablauf in `src/lib/website-seite/`, Routen
  `api/library/<id>/website-seite/{rechte,pruefen,veroeffentlichen}`. Bilder der
  Seite, die auf den Blob der Library zeigen und dort fehlen, werden aus
  `web/images/` vor dem Publizieren mitveröffentlicht; fehlt die Datei auch dort,
  bricht der Ablauf VOR dem Schreiben ab und nennt das Bild. Warnungen blockieren
  bis „Trotz Warnungen veröffentlichen“, Fehler immer. Protokoll-Eintrag mit
  `kanal: 'app'` (`seite_veroeffentlichen`). Übersetzen bleibt ein eigener Schritt.

## 7. Einbettung (`KnowledgeScoutSite`, WE4)

- Die Startseite einer oeffentlichen Library mit Website ist eine eigene
  Komponente in `@ks/embed` (`KnowledgeScoutSite`). Sie montiert dieselbe
  `WebsiteLanding` wie die App — keine zweite Seite, nur ein anderer Gastgeber.
- **Jeder Weg hinaus ist ein Link der Container-Anwendung** (`hrefFor(ziel)`,
  Ziele wie `KsZiel`: `galerie`, `dokument`, `story`, `seite`). `null` heisst:
  dafuer gibt es dort keine Seite — das Element entfaellt, die Konsole sagt es
  einmal (Entscheid E). Kein Wechsel innerhalb der Komponente.
- Relative Autoren-Adressen ausserhalb des Vokabulars (`/kontakt` im Text,
  `cta_url: /…`) entfallen im Embed mit Meldung; `seite_pruefen` meldet sie
  vor dem Publizieren. In der App bleiben sie gewoehnliche Links.
- Unbekannte `page`: Fehler im Rahmen, kein Rueckfall auf die Startseite (in
  der App weiterhin Meldung und Startseite). Library ohne `siteEnabled` oder
  mit Anmeldung: Fehler im Rahmen.
- Banner-Karte und Beleg oeffnen die Detailansicht ueber der Seite (Entscheid
  A) — nur fuer Typen mit eingebetteter Ansicht (`EMBED_DETAIL_TYPEN`), sonst
  Ziel `dokument`. Blaetter, Dialoge und Detailansicht liegen in einem
  Portal-Ort am `body` (Klasse `.ks-embed`), also ueber dem Fenster; der Rahmen
  hat kein `contain: layout`.
- **Ueberlagerungen der Fragen-Sektion** (Telefon-Vollbild, Graph-Ansicht,
  Statusblatt, Frage-Leiste; Owner 24.11.2026) liegen NICHT im Portal, sondern
  in der Sektion und haengen per `position: fixed` am Bildschirm. Spannt ein
  Vorfahr in der fremden Seite selbst den Bezug auf (`transform`, `filter`,
  `perspective`, `contain`, `will-change`, `container-type`), blieben sie in
  ihm gefangen. `useBildschirmFest` (`use-ueberlagerung.ts`) erkennt das; dann
  gilt: kein Telefon-Vollbild (die Frage laeuft in der Seite, die Botschaft
  frei ueber der Wolke), keine Frage-Leiste, und die Graph-Ansicht liegt auf
  der Flaeche der Sektion (`absolute`), die Seite scrollt weiter. Elemente der
  fremden Seite mit `z-index` ueber 50 liegen ueber den Ueberlagerungen — wie
  ueber den Blaettern.
- **Zurueck-Taste:** In der App schliesst sie die zuletzt geoeffnete
  Ueberlagerung (`WebsiteStoryGastgeber.zurueckTaste`, App-Teil
  `src/components/library/website/story/zurueck-taste.ts`: ein Schritt in der
  Chronik je Ueberlagerung, gleiche Adresse). Das Paket fasst die Chronik
  nicht an (Paketgrenze). Das Embed reicht die Funktion NICHT herein — die
  Chronik der fremden Seite bleibt unberuehrt, dort schliesst nur der Knopf.
- Menuezeile oben (Entscheid B): Website-Seiten nach `menu_order`, „Inhalte",
  „Story" — alle ueber `hrefFor`; `menu={false}` blendet sie aus.
- Kontaktformular im Embed: nein (Entscheid C), die Sektion zeigt den Hinweis.
- Schriften des Design-Profils: `@font-face` in `@ks/embed/styles.css`, die
  Dateien liegen dem Paket bei (`dist/fonts`, dieselben wie `next/font`).
- Fuer fremde Herkunft zusaetzlich freigegeben: `GET popular-questions`
  (`src/lib/embed/embed-cors.ts`).

## Verwandte Rules

- `no-silent-fallbacks.mdc` — ENV-/Typ-Validierung ohne stille Defaults
- `library-config-field.mdc` — Checkliste fuer Per-Library-Config-Felder
- `detail-view-type-checklist.mdc` — neuen detailViewType registrieren
- `storage-abstraction.mdc` — Storage nur ueber Provider-Interface
