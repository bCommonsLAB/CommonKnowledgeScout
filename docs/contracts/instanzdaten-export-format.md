> Format der Instanz-Sicherung einer Library `instanzdaten-<libraryId>-<zeit>.jsonl` (Zeilen, Bereiche, Lese-Regeln)
>
> **Gilt für:** `src/lib/library/instanzdaten-*.ts`, `src/lib/repositories/instanzdaten-repo.ts`, `src/lib/mcp/tools-instanzdaten.ts`, `scripts/instanzdaten-exportieren.ts`

# Contract: Instanz-Sicherung einer Library (JSONL)

[ADR 0015](../adr/0015-datei-ist-die-wahrheit.md): Was eine Library ausmacht,
liegt im Ordner. Was eine **Instanz** zu einer Library führt — Mitglieder,
Sterne, Kommentare, Chats, Fragen, Verbrauch —, lebt zur Laufzeit nur in der
Datenbank dieser Instanz. Es lässt sich je Library **bewusst** exportieren und
in eine neue Instanz importieren (Plan `library-lebenszyklus`, UC14, E16).
Dieses Dokument beschreibt die Datei so, dass eine fremde Software sie lesen
kann.

## §1 Datei und Ort

- Name: `instanzdaten-<libraryId>-<JJJJMMTT>T<HHMMSS>Z.jsonl` (Zeit in UTC).
- UTF-8, eine Zeile je Datensatz (JSON Lines), Zeilenende `LF`.
- **Der Ort ist frei wählbar und wird beim Export immer genannt** (E16). Der
  Ordner der Library selbst ist es nur auf ausdrücklichen Wunsch
  (`inLibraryOrdner: true`): Alle Bereiche außer `verbrauch` tragen
  Mail-Adressen, Fragen oder Gespräche, und ein geteilter Ordner macht die
  Datei für alle lesbar, die ihn sehen.

## §2 Zeilen (Formatversion 1)

Jede Zeile ist ein JSON-Objekt mit dem Feld `art`.

**Erste Zeile — Kopf:**

```json
{"art":"kopf","format":"knowledgescout.instanzdaten","formatVersion":1,"geschriebenAm":"2026-12-05T10:00:00.000Z","library":{"id":"…","label":"…"},"bereiche":["mitglieder","sterne"]}
```

**Datenzeilen:** `{"art": "<art>", "daten": { … }}`. `daten` ist der Datensatz,
wie ihn die Instanz führt.

| Bereich | `art` der Zeilen | Inhalt |
|---|---|---|
| `mitglieder` | `mitglied`, `zugangsanfrage` | Mitglieder der Library mit Rolle und Status; Zugangsanfragen und Einladungen |
| `sterne` | `stern` | Markierungen je Person und Dokument (`favorite`, `not_important`) |
| `kommentare` | `kommentar` | Kommentare je Dokument mit Fassungen |
| `chats` | `chat` | Gespräche (Titel, Person oder Sitzung) |
| `fragen` | `frage` | Fragen mit Antwort, Quellenangaben und Verlauf der Suche |
| `verbrauch` | `verbrauch` | Verbrauch je Aufruf der Erschließung |
| (zu `sterne`, `kommentare`) | `quelle` | Zuordnung einer Storage-Id zum Pfad im Library-Ordner, siehe §4 |

Die Bereiche stehen in der Reihenfolge der Tabelle; innerhalb eines Bereichs
in der Reihenfolge der Datenbank. `quelle`-Zeilen stehen nach allen Bereichen.

**Letzte Zeile — Ende:**

```json
{"art":"ende","zeilen":{"mitglied":3,"zugangsanfrage":1,"stern":12,"quelle":9}}
```

`zeilen` nennt je `art` die Zahl der Datenzeilen. Fehlt die Ende-Zeile oder
stimmt eine Zahl nicht, ist die Datei unvollständig.

## §3 Werte

MongoDB Extended JSON, „relaxed“: Zeitpunkte als `{"$date": "<ISO-8601>"}`,
Objekt-Ids als `{"$oid": "<24 Hex-Zeichen>"}`; Zahlen, Texte und
Wahrheitswerte als gewöhnliches JSON. Die Felder eines Datensatzes sind die
der Anwendung (`src/types/library-members.ts`, `library-access.ts`,
`source-user-state.ts`, `source-comment.ts`, `chat.ts`, `query-log.ts`).
Unbekannte Felder bleiben erhalten; neue Felder erhöhen die Formatversion
nicht.

## §4 Storage-Ids und `quelle`-Zeilen

Sterne und Kommentare hängen an `fileId`, der Kennung einer Quelle im
Speicher **dieser** Instanz. Eine andere Instanz kennt dieselbe Datei unter
einer anderen Kennung. Deshalb folgt je `fileId` aus diesen Bereichen eine
Zeile:

```json
{"art":"quelle","daten":{"fileId":"…","pfad":"Ordner/Unterordner/datei.pdf"}}
```

`pfad` ist der Pfad ab der Wurzel der Library. Lässt er sich nicht auflösen
(Datei gelöscht oder verschoben), steht `"pfad": null` und der `grund`; der
Datensatz bleibt in der Sicherung. Wer ohne Speicherzugriff exportiert
(`ohneQuellenPfade`), bekommt keine `quelle`-Zeilen — Sterne und Kommentare
lassen sich dann nicht in eine andere Instanz übernehmen.

Die Kennungen in `frage`-Zeilen (Quellenangaben einer Antwort) werden nicht
aufgelöst; sie sind Verlauf, kein Zustand.

## §5 Was nicht in der Datei steht

- **Einladungs-Token** (`inviteToken`) an Mitgliedern und Zugangsanfragen —
  Zugangsgeheimnisse. Offene Einladungen müssen in der neuen Instanz neu
  verschickt werden.
- **Jobs, Sitzungen, Caches** — vergänglich, reisen nicht.
- **Einstellungen der Library** — stehen in `.knowledgescout/library.json`
  ([`library-datei-format.md`](library-datei-format.md)).
- **Konten und Schlüssel** der Instanz (Anmeldung, MCP-Schlüssel,
  Speicher-Verbindungen).

## §6 Lesen (kein stiller Fallback)

`leseInstanzdaten` weist ab: erste Zeile ist kein Kopf dieses Formats; eine
Zeile ist kein gültiges JSON; die Ende-Zeile fehlt; eine Zeilenzahl stimmt
nicht; `formatVersion` ist **größer** als die der Anwendung.

## §7 Schreiben

- Brücken-Werkzeug `instanzdaten_exportieren` (nur Owner; Ziel ist ein Ordner
  im Speicher einer Library, über das `StorageProvider`-Interface;
  höchstens 50 MB je Aufruf, darüber bricht der Export ab, **bevor** etwas
  hochgeladen wird).
- `scripts/instanzdaten-exportieren.ts` schreibt in eine lokale Datei, ohne
  Größengrenze; eine bestehende Datei wird nicht überschrieben.
- `bereiche` wird immer genannt; es gibt kein stilles „alles“.
- Der Export liest nur. Er verändert weder die Datenbank noch die Library.

## §7a Lesen in eine andere Instanz (Stufe 2)

Brücken-Werkzeug `instanzdaten_importieren` (nur Owner der Ziel- und der
Quell-Library; `src/lib/library/instanzdaten-import.ts`). Vorgabe ist Prüfen.

- Die Datei wird ganz gelesen und nach §6 geprüft; `bereiche` wird genannt
  und muss im Kopf stehen.
- **Nur Fehlendes wird eingefügt.** Vorhanden ist ein Datensatz, wenn sein
  fachlicher Schlüssel in der Ziel-Library belegt ist: `mitglied` userEmail,
  `zugangsanfrage` id, `stern` fileId + userEmail, `kommentar` fileId +
  authorEmail + createdAt, `chat` chatId, `frage` queryId, `verbrauch`
  jobId + schritt + herkunft. Nichts wird ersetzt oder aktualisiert; ein
  zweiter Lauf fügt nichts doppelt ein. Die `_id` der fremden Instanz reist
  nicht mit, `libraryId` wird die der Ziel-Library.
- `fileId` in Sternen und Kommentaren wird über die `quelle`-Zeile (§4) in
  der Ziel-Library neu aufgelöst. Ohne Zeile, ohne Pfad oder mit nicht
  auflösbarem Pfad: `nicht-zuordenbar` mit Grund.
- Nie übernommen: die Rolle `owner` (den Owner bestimmt die Instanz) und
  offene Einladungen (sie tragen nach §5 kein Token mehr).
- Kennungen in `frage` und `verbrauch` bleiben unverändert (Verlauf).

## §8 Neue Formatversion

1. `INSTANZDATEN_VERSION` in `instanzdaten-format.ts` erhöhen.
2. `leseInstanzdaten` liest weiterhin alle älteren Versionen; ein Test je
   alter Version belegt das.
3. Diesen Contract um den Abschnitt der neuen Version ergänzen.
