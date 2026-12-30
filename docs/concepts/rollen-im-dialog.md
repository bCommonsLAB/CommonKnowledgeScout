# Rollen in einer Library — erklärt als Gespräch

Stand 20.12.2026, abgenommen vom Owner. Gilt für die MCP-Brücke seit
Werkzeugsatz 2.131.0 (Vorhaben 5, Welle BR1); die Prozessbegleitung seit
2.141.0 (Welle BR6) in Brücke und Oberfläche. Technische Grundlage:
`src/lib/mcp/werkzeug-rechte.ts`, `src/lib/repositories/library-prozessbegleitung.ts`.

Diese Seite ist zugleich die Methode, mit der das Handbuch die Rechte
erklärt: erst das Bild eines Gesprächs, dann was es in der Anwendung heißt.

## 1. Das Bild: eine Library ist ein Dialog

Eine Library ist wie ein Gespräch, das eine Gruppe miteinander führt und
festhält. In einem Gespräch gibt es vier Arten, dabei zu sein:

| Im Gespräch | Was man dort tut | In der Library |
|---|---|---|
| **Zuhören** | zuhören, nachfragen | lesen, im Chat fragen, sehen, nach welchen Regeln die Library arbeitet und was sie kostet |
| **Mitreden** | eigene Gedanken einbringen, ergänzen, das Gesagte festhalten und berichtigen, andere dazuholen | Dokumente aufnehmen, korrigieren, ordnen, veröffentlichen, übersetzen, entfernen; Co-Creators und Gäste einladen |
| **Das Gespräch begleiten** | den Rahmen halten: Themen ordnen, Gesprächsregeln vereinbaren, eine Vorlage fürs Protokoll | Facetten und Suchfilter, Regeln für den Chat, Vorlagen, Suchindex neu aufbauen |
| **Gastgeben** | den Raum stellen, den Schlüssel haben, einladen | Speicherplatz, Zugangsdaten, Adresse der Library, öffentlich schalten |

Wer das Gespräch begleitet, redet nicht mehr mit als die anderen. Diese
Person sorgt dafür, dass alle gut miteinander reden können. Das ist ein
**Dienst am Gespräch**, kein Vorrang. Und wer nicht begleiten will, wird
damit nicht belastet: Die Technik bleibt aus dem Weg, nicht aus Misstrauen,
sondern damit man sich auf den Inhalt konzentrieren kann.

## 2. Wer was macht

| Person | Zuhören | Mitreden | Begleiten | Gastgeben |
|---|:-:|:-:|:-:|:-:|
| **Leserin** — hört zu | ✓ | | | |
| **Co-Creator** — redet gleichberechtigt mit | ✓ | ✓ | | |
| **Prozessbegleitung** — redet mit und hält den Rahmen | ✓ | ✓ | ✓ | |
| **Owner** — Gastgeberin | ✓ | ✓ | ✓ | ✓ |

Beim Inhalt sind Co-Creator und Owner **gleich**. Begleiten ist kein
Vorrecht des Owners, sondern eine Aufgabe, die man übernehmen kann. Die
Prozessbegleitung ist **keine eigene Rolle**, sondern ein Zusatz an einer
Co-Creator-Mitgliedschaft (Owner-Entscheid 20.12.2026, Weg a). Moderation
(Tür und Ablauf eines Treffens: Zugriffsanfragen, Einladungen, QR-Code)
bleibt davon getrennt und hält den Rahmen nicht. Über Zugriffsanfragen
entscheiden seit dem 25.12.2026 auch Co-Creators, und seit dem 26.12.2026
laden sie selbst ein (§4).

### Wie man die Prozessbegleitung vergibt

Der Owner öffnet **Einstellungen → weSpace → Personen**. Bei jedem aktiven
Co-Creator steht der Schalter „begleitet das Gespräch (Prozessbegleitung)“
mit dem Satz „Redet mit und hält zusätzlich den Rahmen: Themen, Regeln,
Vorlagen.“ Einschalten genügt; ein neuer Brücken-Schlüssel ist nicht nötig,
die Brücke prüft bei jedem Aufruf die Person. Wer begleitet, sieht in den
Einstellungen die Seiten zum Begleiten (Explore, Story, Fragen & Antworten,
Personen, Suche & KI, Extraktion, DIVA, Agentensicht); die Seiten zum
Gastgeben zeigen „Das macht die Gastgeberin (Owner)“. Eine neue Einladung der
Person nimmt den Zusatz wieder weg.

Den Zusatz setzen und entfernen **Owner und Prozessbegleitung** (Owner-Entscheid
21.12.2026), immer nur an aktiven Co-Creators. Unter **Personen** sieht die
Begleitung deshalb die Liste mit diesem Schalter — und nur ihn: Rollen ändern
und Entfernen bleiben beim Owner, eingeladen wird unter „Wer ist dabei?“ (§4). Welche Ansicht
erscheint, sagt der Server. Die Begleitung sieht dort **nur Namen, keine
E-Mail-Adressen** (Owner-Entscheid 21.12.2026): den Namen aus dem Konto der
Person, sonst eine neutrale Bezeichnung wie „Mitglied 3“. Der Schalter nennt
das Mitglied über eine undurchsichtige Kennung; der Owner sieht weiter alles.

Auch das **Logo und das Hintergrundbild** hochladen gehört zum Begleiten
(Owner-Entscheid 21.12.2026). Im „Öffentlichen Auftritt“ gilt dieselbe
Feldtrennung wie in den übrigen Einstellungen: Name, Beschreibung, Texte und
Bilder für Besucher sind Begleiten; ob die Library öffentlich ist, ihre
Adresse, die Startseite und der Schlüssel bleiben Gastgeben (die Website
freigeben können seit dem 25.12.2026 alle, die mitreden: eigene Seite
„Website freigeben“, §4).
Ändert die Begleitung dort ein Owner-Feld, lehnt der Server mit Klartext ab
und speichert nichts. Das Formular selbst sieht vorerst nur der Owner.

## 3. Eine kleine Szene

> **Co-Creator:** „Ich habe drei Interviews aufgenommen und korrigiert. Ich
> veröffentliche sie jetzt.“
> *Das darf er — das ist Mitreden.*
>
> **Co-Creator:** „Mir fehlt in der Suche ein Filter nach Region.“
> **Prozessbegleiterin:** „Guter Punkt, ich lege ihn an, damit er für alle
> gleich funktioniert.“
> *Der Wunsch kommt aus dem Gespräch, die Begleitung setzt ihn um. Niemand
> wird gebremst, niemand muss sich mit der Technik herumschlagen.*
>
> **Leserin:** „Wie viel hat das Erschließen dieser Vorträge gekostet?“
> *Das darf sie nachsehen — Regeln und Kosten sind für alle offen.*

## 4. Wie wir es den Leuten sagen

Ein Satz je Rolle, etwa in der Einladung:

- **Leserin:** „Du hörst zu, kannst nachfragen und siehst, nach welchen
  Regeln wir arbeiten.“
- **Co-Creator:** „Du redest gleichberechtigt mit — was du einbringst, zählt
  genauso. Um den Rahmen kümmert sich die Prozessbegleitung, damit du dich
  auf die Inhalte konzentrieren kannst.“
- **Prozessbegleitung:** „Du redest mit und hältst zusätzlich den Rahmen:
  Themen, Regeln, Vorlagen.“
- **Owner:** „Du stellst den Raum zur Verfügung und lädst ein.“

### Wer zuschaut, ohne dabei zu sein (BR8, neu gefasst 25.12.2026)

Ein Wir-Raum hat **eine Website**. Im Bild: Der Raum hat ein Schaufenster zur
Straße. Wer den Link kennt, sieht hinein: den Kopf und die offenen Abschnitte,
nirgends verzeichnet. Wo das Gespräch selbst stattfindet (Fragen, Themen,
Dokumente und alles, was die Autoren mit `sichtbar=teilnehmende` markieren),
hängt für Vorbeigehende ein **Türschild** mit „Zugang anfragen“. Eingeladene
sehen an derselben Adresse die ganze Seite.

- **Das Schaufenster öffnen** alle, die mitreden: Owner und Co-Creators. Eine
  bestehende Adresse ändert nur der Owner, ebenso, ob die Library ganz
  öffentlich ist.
- **An der Tür öffnen** Owner, Moderation und jeder Co-Creator, allein. Wer
  hereinkommt, hört zu (Leserin), nie mehr. Wieder hinausbitten bleibt bei
  Owner und Moderation.
- **Der Owner erfährt es**, er muss nicht zustimmen: eine Mail, wenn Fremde
  etwas Neues sehen, und eine, wenn jemand anderes über einen Zugang
  entschieden hat. Wir suchen nur Widerstände. Er kann beides rückgängig machen.

Das Schaufenster gibt es nur an der Adresse der Hauptplattform, nicht unter
einer eigenen Domain (vorerst). Anleitung für Co-Creators:
[So baue ich eine Seite, die auch Fremde sehen](../guides/seite-fuer-fremde-bauen.md).

### Wer andere dazuholt (26.12.2026)

Wer mitredet, lädt selbst ein: Co-Creators und Gäste, nie mehr, als man selbst
darf. Seit dem 30.12.2026 laden sie auch Mitwirkende ein. Moderation und
Prozessbegleitung ernennt der Owner. Der Kreis
(Owner, Co-Creators, Moderation) wird nach etwa einer Stunde gesammelt
informiert, mit einer Mail je Person, und kann Einwände äußern; gewartet wird
nicht. **Vor dem Absenden** steht im Dialog, wer davon erfährt. So
lassen sich Konflikte vorher ahnen und lösen. Ein Einwand geht an die einladende
Person und den Owner und sperrt nichts.

Oben in jeder Library steht „5 dabei“: Namen und Rollen für alle, die dabei
sind, auch Gäste. Wer nur vorbeischaut, sieht weder Namen noch Anzahl. Anleitung:
[So lade ich andere ein](../guides/andere-einladen.md).

### Wer nur Angaben aktuell hält (30.12.2026)

Manche helfen mit, ohne mitzureden: Sie halten zu einem Eintrag einzelne Angaben
aktuell, etwa Status oder Standort. Dafür gibt es keine eigene Rolle, sondern den
Zusatz **Feldpflege** an einer Mitgliedschaft als Mitwirkende. Die Person wählt aus
Listen, die die Library vorgibt; wo es erlaubt ist, ergänzt sie einen neuen Wert.
Das Archiv bleibt für sie zu. Die Änderung landet in der Quelldatei. Vergeben
können den Zusatz Owner und Co-Creators beim Einladen, danach der Owner unter
**Personen**. Bearbeitet wird direkt im Steckbrief
(„Angaben bearbeiten“); den Knopf sehen nur Personen mit diesem Recht, und nur in
Libraries mit freigegebenen Feldern. Bisher gibt es ihn nur in der Geräte-Ansicht
(`refurbedDevice`).

## 5. Was das in der Anwendung heißt

Jedes Werkzeug der MCP-Brücke verlangt eine **Stufe**. Die Weiche
(`src/lib/mcp/geraete-weiche.ts`) prüft sie vor jedem Aufruf an jeder
genannten Library. Grundsatz: Ein Schlüssel darf nie mehr als die Person im
Browser.

| Stufe im Code | Im Gespräch | Wer kommt heute durch | Beispiele |
|---|---|---|---|
| `lesen` | Zuhören | jede Person mit Zugang | `ordner_listen`, `dokumente_auflisten`, `frage_stellen`, `konfiguration_lesen`, Verbrauch lesen |
| `mitgestalten` | Mitreden | Owner, Co-Creators | `datei_anlegen`, `dokument_publizieren`, `bild_veroeffentlichen`, `loeschen`, `fragen_log`, `veroeffentlichung_setzen` (nur `siteEnabled`, `siteLinkVisible`, leerer `slugName`) |
| `einrichten` | Begleiten | Owner, Prozessbegleitung | `konfiguration_setzen`, `vorlage_schreiben`, `index_aktualisieren`, `golden_set_fahren` |
| `owner` | Gastgeben | nur Owner | `speicher_verbindung_zuweisen`, `adresse_setzen`, `veroeffentlichung_setzen` mit allen übrigen Feldern (prüft das Werkzeug), Instanzdaten |
| `person` | — | jede angemeldete Person, ohne Library | `bibliotheken_auflisten`, `bruecke_info`, `bibliothek_anlegen` |

Fehlt die Stufe, sagt die Brücke im Klartext, welches Werkzeug welche Stufe
braucht und welche Rolle die Person in der Library hat. `bibliotheken_auflisten`
nennt je Library die Rolle und die Stufen, die die Person dort hat.

## 6. Was noch fehlt (ehrlich)

- **Prozessbegleitung** ist seit Welle BR6 gebaut (Zusatz an der
  Co-Creator-Mitgliedschaft, siehe §2; Prüfpunkte am 21.12.2026 entschieden).
  Bekannter Rest: An einer verbundenen Library (Desktop-Gerät) richtet vorerst
  nur ein, wem sie gehört. Die Mindest-Freigabe bleibt Gastgeben. Den Zusatz
  zu vergeben wirkt über die Brücke sofort.
- **Moderator** und **Mitwirkende** kommen über die Brücke heute nur durch
  `lesen`; `bibliotheken_auflisten` zeigt ihre Libraries noch nicht.
- **Aufgabenbereiche am Schlüssel** (Welle BR2/BR3): Dann sieht eine Person,
  die nicht begleitet, die Werkzeuge zum Einrichten gar nicht erst. Heute
  sieht sie sie, wird aber beim Aufruf abgelehnt.
- In der **Oberfläche** prüfen die Routen seit der Sicherheitswelle vom
  20.12.2026 dieselben Stufen: Publizieren, Entfernen, Übersetzungen,
  Fragen-Log und Entwürfe sehen sind Mitreden (Owner, Co-Creators);
  die Moderation einer Veranstaltung (Testimonials, QR-Code) bleibt bei Owner
  und Moderation; Zugriffsanfragen entscheiden (25.12.2026) und Einladen
  (26.12.2026) können auch Co-Creators. Seit der Welle
  „Rollen-Rest“ (20.12.2026) zeigt die Galerie Publizieren, Entfernen und die
  Sammelaktionen nur Owner und Co-Creators (Rolle vom Server), und Vorlagen
  sind auch in der App Begleiten: anlegen, ändern, löschen, Import und Export
  nur Owner und Prozessbegleitung (seit BR6), lesen alle mit Zugang. „Fragen & Antworten“ erreichen
  Co-Creators in den Einstellungen noch nicht.
  Seit dem 26.12.2026 gilt Mitreden auch für alle Routen, die Dateien, Twins
  und Index ändern oder Verarbeitungsaufträge einer Library anlegen (gemeinsame
  Prüfung `mitgestaltenRechtAntwort`); reines Prüfen bleibt beim Zuhören. Wer
  zuhört, liest, fragt und kommentiert. Kommentieren setzt Lesezugang
  voraus, außer in frei zugänglichen öffentlichen Libraries. Offen: Aufrufe an den
  Verarbeitungsdienst ohne Bezug zu einer Library (Diktat, Textentwurf,
  Bildentwurf) prüfen nur die Anmeldung.
