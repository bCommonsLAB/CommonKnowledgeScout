# ADR 0011 — Zusammenarbeit in Stufen: geliehener Speicherzugang, Urheberschaft am Artefakt, Commons

- **Status**: Akzeptiert (2026-10-16), Umsetzung geplant ab 2026-10-23
- **Datum**: 2026-10-16
- **Entscheider**: Repo-Owner
- **Löst ab**: die vorgeschlagene Richtung von
  [ADR 0005](0005-co-creator-eigene-storage-auth.md) als Normalfall. Die eigene
  Speicher-Verbindung je Mitglied bleibt eine spätere, höhere Stufe.
- **Plan**: [`plans/geplant/zusammenarbeit-in-stufen.plan.md`](../plans/geplant/zusammenarbeit-in-stufen.plan.md)
- **Ergänzt durch**: [ADR 0016](0016-co-creators-eigener-speicherzugang-waehlbar.md)
  (05.12.2026) — die „höhere Stufe“ mit eigenem Speicherzugang ist je Library
  wählbar; der geliehene Zugang bleibt gültig.

## Kontext

Schritt A4 des Plans `speicher-verbindungen-und-library-anlage` hätte
Co-Creators auf Nextcloud-/OneDrive-Libraries ohne eigene Speicher-Verbindung
den Archiv-Zugriff entzogen (ADR 0005). Der Owner will das Gegenteil:
Zusammenarbeit soll niederschwellig beginnen. Wer eine gemeinsame Library
aufbaut, soll nicht zuerst Rechte im Speicher pflegen müssen.

Befund im Code (2026-10-16):

- Rollen sind fest (`owner`, `moderator`, `co-creator`, `contributor`); ein
  Co-Creator hat im Archiv immer volle Rechte, „nur lesen" gibt es nicht.
- Co-Creators arbeiten auf Nextcloud/OneDrive bereits mit der Verbindung des
  Owners, aber stillschweigend (`getServerProvider`).
- `generated_by` an Transkript und Transformation nennt die Maschine
  (`knowledgescout/pipeline`), nicht die Person. Die handelnde Person steht nur
  am Job (`userEmail`), im Brücken-Protokoll (`akteur`) und bei Korrekturen
  (`revised_by`, `flagged_by`). Im Speicher erscheint alles als Werk des
  Owners.

## Entscheidung

1. **Geliehener Speicherzugang ist ein ausdrücklicher Modus.** Der Owner gibt
   ihn je Mitglied frei. Er ist für beide Seiten sichtbar: das Mitglied sieht im
   Archiv „Sie arbeiten mit dem Speicherzugang von …", die Mitgliederliste zeigt,
   wer das tut. Zugangsdaten verlassen nie den Server.
2. **Urheberschaft steht am Artefakt, nicht in einem zentralen Register.** Zwei
   flache Felder (Frontmatter-Regel): `erstellt_von` (E-Mail der Person, immer)
   und `im_namen_von` (E-Mail des Owners, nur bei geliehenem Zugang). Sie stehen
   an Markdown-Dateien, an Transkript und Transformation (Frontmatter und
   Twin-Dokument) und am Index-Eintrag (beim Ingest übernommen). Binäre Quellen
   tragen sie über ihren Shadow Twin (`quelle_erstellt_von`). `generated_by`
   bleibt die Maschine.
3. **Lesen umfasst die ganze Library; Schreiben hängt an Funktionen.** Keine
   Rechte je Verzeichnis. Drei Voreinstellungen je Mitglied:
   - **Lesen**: Archiv, Galerie, Story; nichts schreiben.
   - **Eigenes**: hochladen, Ordner anlegen, transkribieren und transformieren
     (auch fremde Quellen; es entsteht ein neues, eigenes Artefakt); Eigenes
     ändern, verschieben, löschen. Nicht publizieren.
   - **Mitgestalten**: zusätzlich Fremdes ändern, verschieben, löschen und
     publizieren (= heutiger Co-Creator).
   Die Einstellungen der Library bleiben in allen Stufen beim Owner.
4. **Eine Prüfstelle auf dem Server.** Jede schreibende Handlung aus App,
   Brücke und Jobs prüft im Moment der Handlung die aktuelle Identität (E-Mail)
   und deren Voreinstellung gegen `erstellt_von` des betroffenen Artefakts.
   Ordner-Operationen betreffen alles darin. Jede schreibende Handlung wird mit
   der Person protokolliert.
5. **Altbestand** ohne `erstellt_von` gehört dem Owner: eine einmalige
   Migration setzt das Feld an Twins und Index-Einträgen; für Rohdateien ohne
   Twin gilt diese Regel ausdrücklich dokumentiert, nicht als stiller Rückfall.
6. **Commons-Libraries.** Wird eine Library als Commons freigegeben, sind ihre
   Originale für alle unveränderlich; der Owner ändert nur als neue Fassung, die
   alte bleibt adressierbar. Kopieren in die eigene Library ist frei; die Kopie
   trägt `abgeleitet_von` (Adresse `@<slug>/<pfad>`) und `urheber_original`. Eine
   Lizenz (z. B. CC BY-SA) ist beim Freigeben Pflicht. Öffentlich erscheint der
   Anzeigename, die E-Mail nur intern. Zuerst gilt das für Galerie-Inhalte und
   Transformationen, Rohdateien später.

## Konsequenzen

- Die Grenze liegt bei geliehenem Zugang in KnowledgeScout, nicht im Speicher.
  Wer selbst direkten Speicherzugang hat (Nextcloud-Oberfläche, Sync-Ordner),
  umgeht KnowledgeScout; Co-Creators mit geliehenem Zugang haben den nicht.
- Die offene Kante aus ADR 0008 (Brücken-Schlüssel mit allen Rechten seines
  Besitzers) schließt sich für Mitglieder: über die Brücke gilt ihre
  Voreinstellung.
- Pipeline, Upload, Brücke und Ingest müssen `erstellt_von`/`im_namen_von`
  setzen; ein Artefakt ohne Feld nach der Migration ist ein Fehler, kein
  Default.
- A4 des Speicher-Plans entfällt in seiner bisherigen Form und geht in diesem
  Plan auf.

## Nachtrag 20.12.2026: Prozessbegleitung (Vorhaben 5, Welle BR6)

Punkt 3 („Die Einstellungen der Library bleiben in allen Stufen beim Owner“)
wird geteilt: Einstellungen zum **Begleiten** (Stufe `einrichten`: Facetten,
Chat- und Antwortregeln, Galerie-Texte, Vorlagen, Suchindex, Nachbarn und
Berichte, Golden Set) darf neben dem Owner auch ein aktiver Co-Creator mit dem
Zusatz **Prozessbegleitung** an seiner Mitgliedschaft
(`LibraryMember.prozessbegleitung`). Owner-Entscheid 20.12.2026, Weg a: keine
eigene Rolle, ein Zusatz. **Gastgeben** (Speicher, Zugänge, Adresse, öffentlich
schalten, Website, Mindest-Freigabe, Instanzdaten, Personen) bleibt beim Owner.
Moderation bekommt `einrichten` nicht. Den Zusatz vergibt nur der Owner. Eine
Prüfstelle: `darfEinrichten` (`src/lib/repositories/library-prozessbegleitung.ts`)
für Brücke, Werkzeuge und App-Routen; Feld-Einordnung der Einstellungs-Route in
`src/lib/library-access/einrichten-felder.ts`. Erklärt in
[`rollen-im-dialog`](../concepts/rollen-im-dialog.md).


## Nachtrag 25.12.2026: Website freigeben und Zugang geben als Co-Creator

Owner-Entscheid; ersetzt für diese Punkte „Website und Zugänge bleiben beim
Owner“ (Punkt 3 und Nachtrag vom 20.12.2026).

- **Website:** Owner und Co-Creators setzen `siteEnabled`, `siteLinkVisible` und
  `slugName`, solange er leer ist. Eine bestehende Adresse, `isPublic`,
  `showOnHomepage`, `requiresAuth`, Passwort und alles Übrige bleiben beim
  Owner. Ein Schreibweg für App und Brücke, je Feld geprüft:
  `src/lib/library-access/website-freigabe.ts`.
- **Zugriffsanfragen:** Jeder aktive Co-Creator bekommt sie per Mail und
  entscheidet allein, wie Owner und Moderation. Zugesagt heißt Lesen, nie mehr.
  Die Anfrage hält fest, wer entschieden hat; die erste Entscheidung gilt.
  Einladen und Zugang entziehen bleiben bei Owner und Moderation.
- **Widerstand statt Zustimmung:** Der Owner stimmt nicht zu, er wird
  informiert: gesammelt, wenn Fremde an der Website etwas anderes sehen, und
  bei jeder Entscheidung, die er nicht selbst trifft. Er kann die Website
  abschalten und Zugänge entziehen.

## Nachtrag 26.12.2026: Co-Creators laden selbst ein

Owner-Entscheid; ersetzt „Einladen bleibt bei Owner und Moderation“ (Nachtrag
25.12.2026). Niemand vergibt mehr Rechte, als er selbst hat.

| Wer lädt ein | Co-Creator | Gast | Mitwirkende | Moderation |
|---|:-:|:-:|:-:|:-:|
| Owner | ✓ | ✓ | ✓ | ✓ |
| Co-Creator, auch mit Prozessbegleitung | ✓ | ✓ | | |
| Moderation | | ✓ | | |
| Mitwirkende, Gast, Fremde | | | | |

- **Vorher wissen, wer es erfährt:** Der Dialog zeigt vor dem Absenden Namen und
  Rollen aller, die informiert werden: Owner, aktive Co-Creators, Moderation,
  ohne die einladende Person. Liste und Vormerkung kommen aus derselben Funktion
  (`einladung/kreis.ts`). Lässt sie sich nicht laden, geht nichts hinaus; ändert
  sie sich, wird sie neu gezeigt.
- **Mehrere auf einmal, gesammelt informieren:** Bis zu 25 Personen je Absenden,
  mit Ergebnis je Person. Die Einladungen gehen sofort hinaus. Der Kreis bekommt
  60 Minuten nach der ersten Einladung EINE Mail je Person mit allen Einladungen
  der Library aus diesem Fenster; weitere Einladungen verschieben es nicht. Beim
  Versand entfallen zurückgezogene Einladungen und alle, die nicht mehr dabei
  sind. Informiert wird nur, wer im Dialog stand; wer inzwischen angenommen hat,
  bekommt keine Mail.
- **Eine Sammelstelle:** Website-Änderungen und Einladungen liegen in
  `sammelmeldungen` (`src/lib/sammelmeldungen/**`). Sie übersteht Neustarts und
  mehrere Serverprozesse und versucht Gescheitertes bis zu achtmal; Aufgegebenes
  bleibt mit Vermerk liegen.
- **Einwand statt Zustimmung:** Die Einladung geht sofort hinaus. Informierte
  äußern einen Einwand (nur angemeldet, einmal je Person); er geht an
  einladende Person und Owner, bleibt an der Einladung bzw. Mitgliedschaft
  stehen und sperrt nichts.
  Möglich ist er, sobald die Einladung unter „Wer ist dabei?“ steht, auch vor der
  gesammelten Mail; nach der Annahme nur noch für Informierte.
- **Andere Rolle für ein Mitglied:** Bietet der Owner jemandem, der schon
  mitarbeitet, eine andere Rolle an, gilt die alte bis zur Annahme weiter. Das
  Angebot steht im Feld `rollenwechsel` neben Rolle und Status
  (`library-rollenwechsel.ts`); Ablehnen oder Zurückziehen ändert an der
  Mitarbeit nichts.
- **Entfernen und Zurückziehen** beenden bei Gästen alle Einträge der Person; wer nur
  eingeladen hat, beendet nur die eigenen offenen. Der Eintrag bleibt mit Zeitpunkt
  und Person stehen. Ein Mitglied entfernen beendet jeden Zugang, auch als Gast.
  Alte Links genehmigen nichts mehr.
- **Zurücknehmen:** der Owner alles, die Moderation Gäste, die einladende Person
  ihre eigene Einladung, solange sie offen ist. Rolle ändern, Mitglieder
  entfernen und Prozessbegleitung bleiben, wo sie waren.
- **Wer ist dabei?** Alle mit Zugang, auch Gäste, sehen Namen und Rollen, nie
  Adressen. Ohne Zugang gibt es weder Namen noch Anzahl, auch bei öffentlichen
  Libraries. Offene Einladungen sieht nur, wer einladen darf.
- **Adresse der eingeladenen Person:** steht in der Mail an die Informierten.
  Ohne sie wäre oft nicht zu erkennen, um wen es geht.

Code: `src/lib/library-access/einladung/**`, `src/lib/library-access/dabei.ts`.

## Nachtrag 30.12.2026: Felder pflegen ohne Archivzugang

Owner-Entscheid; ändert die Tabelle vom 26.12.2026 in einem Punkt: Auch
Co-Creators laden **Mitwirkende** ein. Moderation ernennt weiter nur der Owner.

- **Keine neue Rolle:** `feldpflege` ist ein Zusatz an einer aktiven Mitgliedschaft
  als Mitwirkende, wie die Prozessbegleitung an einem Co-Creator. Mitgeben können
  ihn Owner und Co-Creators beim Einladen; an bestehenden Mitgliedschaften setzt
  und entfernt ihn der Owner. Ein Rollenwechsel nimmt ihn weg.
- **Was er erlaubt:** an veröffentlichten Einträgen genau die Felder ändern, die die
  Library freigibt (Facette mit `pflege: auswahl` oder `auswahl-und-neu`), immer
  über eine Auswahlliste. Owner und Co-Creators dürfen das ohne Zusatz.
- **Die Datei bleibt die Wahrheit** (ADR 0015): Geschrieben wird zuerst das
  Frontmatter der Quelldatei, mit Versionsschutz, dann Twin, dann Galerie. Scheitert
  ein späterer Schritt, sagt es die Antwort; erneutes Speichern holt ihn nach.
- **Geliehener Speicherzugang:** Der Server schreibt mit dem Zugang des Owners. Das
  Aktions-Protokoll nennt die Person.
- **Archiv zu:** Wer den Zusatz hat, liest keine Archivdateien, auch nicht über Brücke
  und Gerät (`istArchivGesperrt`). Mitwirkende ohne Zusatz lesen wie bisher.

Code: `src/lib/feldpflege/**`, `src/lib/repositories/library-feldpflege.ts`,
`src/lib/library-access/archiv-recht.ts`, `src/lib/chat/facet-pflege.ts`.
