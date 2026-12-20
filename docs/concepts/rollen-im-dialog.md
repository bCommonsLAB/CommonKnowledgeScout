# Rollen in einer Library — erklärt als Gespräch

Stand 20.12.2026, abgenommen vom Owner. Gilt für die MCP-Brücke seit
Werkzeugsatz 2.131.0 (Vorhaben 5, Welle BR1); die Oberfläche folgt in
späteren Wellen. Technische Grundlage: `src/lib/mcp/werkzeug-rechte.ts`.

Diese Seite ist zugleich die Methode, mit der das Handbuch die Rechte
erklärt: erst das Bild eines Gesprächs, dann was es in der Anwendung heißt.

## 1. Das Bild: eine Library ist ein Dialog

Eine Library ist wie ein Gespräch, das eine Gruppe miteinander führt und
festhält. In einem Gespräch gibt es vier Arten, dabei zu sein:

| Im Gespräch | Was man dort tut | In der Library |
|---|---|---|
| **Zuhören** | zuhören, nachfragen | lesen, im Chat fragen, sehen, nach welchen Regeln die Library arbeitet und was sie kostet |
| **Mitreden** | eigene Gedanken einbringen, ergänzen, das Gesagte festhalten und berichtigen | Dokumente aufnehmen, korrigieren, ordnen, veröffentlichen, übersetzen, entfernen |
| **Das Gespräch begleiten** | den Rahmen halten: Themen ordnen, Gesprächsregeln vereinbaren, eine Vorlage fürs Protokoll | Facetten und Suchfilter, Regeln für den Chat, Vorlagen, Suchindex neu aufbauen |
| **Gastgeben** | den Raum stellen, den Schlüssel haben, einladen | Speicherplatz, Zugangsdaten, Adresse der Library, Einstellungen für die Website |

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
| **Prozessbegleitung** — Co-Creator, der zusätzlich den Rahmen hält *(geplant)* | ✓ | ✓ | ✓ | |
| **Owner** — Gastgeberin | ✓ | ✓ | ✓ | ✓ |

Beim Inhalt sind Co-Creator und Owner **gleich**. Begleiten ist kein
Vorrecht des Owners, sondern eine Aufgabe, die man übernehmen kann. Bis es
die Rolle „Prozessbegleitung“ gibt, hält der Owner den Rahmen.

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

## 5. Was das in der Anwendung heißt

Jedes Werkzeug der MCP-Brücke verlangt eine **Stufe**. Die Weiche
(`src/lib/mcp/geraete-weiche.ts`) prüft sie vor jedem Aufruf an jeder
genannten Library. Grundsatz: Ein Schlüssel darf nie mehr als die Person im
Browser.

| Stufe im Code | Im Gespräch | Wer kommt heute durch | Beispiele |
|---|---|---|---|
| `lesen` | Zuhören | jede Person mit Zugang | `ordner_listen`, `dokumente_auflisten`, `frage_stellen`, `konfiguration_lesen`, Verbrauch lesen |
| `mitgestalten` | Mitreden | Owner, Co-Creators | `datei_anlegen`, `dokument_publizieren`, `bild_veroeffentlichen`, `loeschen`, `fragen_log` |
| `einrichten` | Begleiten | Owner (später auch Prozessbegleitung) | `konfiguration_setzen`, `vorlage_schreiben`, `index_aktualisieren`, `golden_set_fahren` |
| `owner` | Gastgeben | nur Owner | `speicher_verbindung_zuweisen`, `adresse_setzen`, `veroeffentlichung_setzen`, Instanzdaten |
| `person` | — | jede angemeldete Person, ohne Library | `bibliotheken_auflisten`, `bruecke_info`, `bibliothek_anlegen` |

Fehlt die Stufe, sagt die Brücke im Klartext, welches Werkzeug welche Stufe
braucht und welche Rolle die Person in der Library hat. `bibliotheken_auflisten`
nennt je Library die Rolle und die Stufen, die die Person dort hat.

## 6. Was noch fehlt (ehrlich)

- **Prozessbegleitung** gibt es noch nicht. Entschieden (Owner 20.12.2026):
  Sie kommt als Zusatz an der Mitgliedschaft eines Co-Creators („pflegt die
  Library mit“, Stufe `einrichten`), nicht als Umdeutung der Rolle Moderator.
- **Moderation** heißt im Gesprächsbild „Tür und Ablauf eines Treffens“
  (Zugriffsanfragen, Einladungen, QR-Code, Abschluss einer Veranstaltung):
  ein Dienst am Gastgeben, kein Mitreden (Owner 20.12.2026).
- **Moderator** und **Mitwirkende** kommen über die Brücke heute nur durch
  `lesen`; `bibliotheken_auflisten` zeigt ihre Libraries noch nicht.
- **Aufgabenbereiche am Schlüssel** (Welle BR2/BR3): Dann sieht eine Person,
  die nicht begleitet, die Werkzeuge zum Einrichten gar nicht erst. Heute
  sieht sie sie, wird aber beim Aufruf abgelehnt.
- In der **Oberfläche** prüfen die Routen seit der Sicherheitswelle vom
  20.12.2026 dieselben Stufen: Publizieren, Entfernen, Übersetzungen,
  Fragen-Log und Entwürfe sehen sind Mitreden (Owner, Co-Creators);
  Zugriffsanfragen, Einladungen und die Moderation einer Veranstaltung
  (Testimonials, QR-Code) bleiben bei Owner und Moderation. Die Knöpfe der
  Galerie zeigen sich noch jeder Person, die die Library in ihrer Liste hat;
  wer nicht darf, wird beim Klick abgelehnt. „Fragen & Antworten“ erreichen
  Co-Creators in den Einstellungen noch nicht.
