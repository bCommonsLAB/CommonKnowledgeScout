> Format der Library-Datei `.knowledgescout/library.json` (Versionsfeld, Felder, Lese-Regeln)
>
> **Gilt für:** `src/lib/library/library-datei*.ts`, `tests/unit/library/library-datei*.ts`

# Contract: Library-Datei `.knowledgescout/library.json`

[ADR 0015](../adr/0015-datei-ist-die-wahrheit.md): Die Datei ist die Wahrheit.
Die Einstellungen einer Library liegen ohne Geheimnisse als Datei in ihrem
Ordner (Plan `library-lebenszyklus`, E11). Dieses Dokument ist die
veröffentlichte Beschreibung des Formats
([Gegenprüfung S6](../analysis/souveraenitaet-gegenpruefung.md)): Eine fremde
Software muss die Datei lesen können, ohne den Code von KnowledgeScout zu
kennen.

## §1 Ort und Kodierung

- Pfad: `.knowledgescout/library.json`, im **Wurzelordner der Library**.
- UTF-8, JSON (RFC 8259), eingerückt mit zwei Leerzeichen, Zeilenende am
  Schluss. Die Reihenfolge der Schlüssel hat keine Bedeutung.
- Der Ordner `.knowledgescout/` gehört KnowledgeScout. Weitere Dateien darin
  (Personen-Dateien) bekommen eigene Contracts; die Kopien der Medien liegen
  unter `.knowledgescout/medien/` (§8). Embedding-Dateien liegen
  nicht hier, sondern im Twin-Ordner der Quelle
  ([`embedding-datei-format.md`](embedding-datei-format.md)); der
  Veröffentlichungsstand je Dokument steht im Frontmatter des Twins.

## §2 Aufbau (Formatversion 1)

```json
{
  "format": "knowledgescout.library",
  "formatVersion": 1,
  "geschriebenAm": "2026-12-05T10:00:00.000Z",
  "library": {
    "id": "…",
    "label": "Name der Library",
    "icon": "…",
    "isEnabled": true,
    "transcription": "shadowTwin",
    "config": { }
  }
}
```

| Feld | Typ | Pflicht | Bedeutung |
|---|---|---|---|
| `format` | Text | ja | Immer `knowledgescout.library`. Anderer Wert: keine Library-Datei. |
| `formatVersion` | ganze Zahl ≥ 1 | ja | Version dieses Contracts. |
| `geschriebenAm` | ISO-8601-Zeitpunkt | ja | Wann die Datei geschrieben wurde. Zählt beim Vergleich zweier Fassungen nicht mit. |
| `library.id` | Text | ja | Kennung der Library in der Instanz, die die Datei geschrieben hat. |
| `library.label` | Text | ja | Name der Library. |
| `library.icon` | Text | nein | Symbol. |
| `library.isEnabled` | Wahrheitswert | ja | Library ist eingeschaltet. |
| `library.transcription` | `shadowTwin` \| `db` | nein | Ablage der Transkripte. Fehlt, wenn die Library das Feld nicht führt; beim Übernehmen bleibt dann der Wert der Instanz. Ein anderer Wert ist ein Fehler. |
| `library.config` | Objekt | ja | Einstellungen der Library, siehe §3. |

## §3 `library.config`

`config` ist die Konfiguration der Library, wie sie die Anwendung führt
(`StorageConfig` in `src/types/library.ts`): Verarbeitung, Chat, Facetten,
Galerie, Veröffentlichung, Texte je Sprache, Twin-Schalter, Scan-Ausschluss
und weitere. Die Schlüssel sind dort beschrieben. Für Leser gilt:

- **Unbekannte Schlüssel bleiben erhalten.** Wer die Datei liest und wieder
  schreibt, gibt Schlüssel weiter, die er nicht kennt.
- **Neue Schlüssel in `config` erhöhen die Formatversion nicht.** Die Version
  steigt nur, wenn sich die Bedeutung eines Feldes aus §2 ändert, ein
  Pflichtfeld dazukommt oder ein Feld entfällt.

Schlüssel mit festen Werten, die beim Lesen geprüft werden (ein unbekannter
Wert ist ein `LibraryDateiFehler`, kein Ersatz):

| Schlüssel | Werte | Fehlt | Bedeutung |
|---|---|---|---|
| `mindestFreigabe` (seit 08.12.2026, Welle F1) | `oeffentlich` \| `intern` | `oeffentlich` | Mindest-Freigabe der Dateien (E16): je Datei nur strenger. Regeln im Twin-Datei-Contract §3.2c. |
| `originalStorage` (seit 20.12.2026, Welle Q2) | `keep` \| `process_only` | `keep` | Original nach der Erschließung behalten oder nur verarbeiten. Abweichung je Datei im Frontmatter (`original_storage`), strenger oder lockerer. Regeln im Contract `media-lifecycle` („Original ablegen und zeigen“). |
| `originalDisplay` (seit 20.12.2026, Welle Q2) | `link` \| `copy` \| `none` | `copy` | Was die Seite zum Original zeigt: Link zum Original, unsere Kopie, nichts. Abweichung je Datei (`original_display`). |

## §4 Was nicht in der Datei steht

- **Geheimnisse.** Kein API-Schlüssel, kein Connection-String, kein Token,
  kein Passwort. Bekannte Geheimnisse entfernt die Deny-List
  (`src/lib/library/config-export.ts`); die Felder fehlen in der Datei ganz.
  Dahinter liegt ein Sicherheitsnetz: Trägt ein Feld, dessen Name auf
  `apiKey`, `secret`, `password`, `passwort`, `connectionString` oder `token`
  endet, einen Text, wird die Datei **nicht geschrieben** und der Fehler
  nennt das Feld. Ein neues Geheimnis kann so nicht unbemerkt in einen
  geteilten Ordner gelangen.
- **Besucher-Passwort.** `publicPublishing.passwordProtected` steht in der
  Datei, der Prüfwert `passwordHash` nie. Wird eine Instanz aus der Datei neu
  aufgebaut, ist die Library für Besucher gesperrt, bis der Owner ein Passwort
  setzt (`src/lib/besucher-passwort/`); sie geht nie versehentlich auf.
- **Angaben der Instanz.** Speicherart, Pfad, Speicher-Verbindung,
  Lesezeichen (sie tragen Storage-Ids), Mitglieder, Sterne, Chats. Derselbe
  Ordner kann in einer Instanz über OneDrive und in einer anderen als lokaler
  Ordner eingebunden sein.

Wer eine Library aus der Datei aufbaut, muss Geheimnisse und die Verbindungen
`secretaryService` / `ingestionStorage` in der neuen Instanz neu eintragen.

## §5 Lesen (kein stiller Fallback)

`leseLibraryDateiText` weist ab, statt zu raten:

- kein gültiges JSON, `format` weicht ab, `library` fehlt, ein Pflichtfeld
  fehlt oder hat den falschen Typ → Fehler `LibraryDateiFehler`;
- `formatVersion` **größer** als die der Anwendung → Fehler mit dem Hinweis,
  die Anwendung zu aktualisieren. Eine neuere Datei wird nie mit den Regeln
  einer älteren Version gedeutet;
- Datei fehlt → `leseLibraryDatei` liefert `null`. Das ist ein benannter
  Zustand (`fehlt`), kein Anlass für Ersatzwerte.

Ein Fehler des Speichers (nicht verbunden, kein Zugriff) ist kein Befund über
die Datei und wird durchgereicht.

## §6 Schreiben

- Geschrieben wird aus dem Stand der Library in der Instanz, **nach jedem
  Speichern der Einstellungen** (`libraryDateiNachSpeichern`): Formular,
  Veröffentlichung, Texte je Sprache, Brücken-Werkzeuge, Anlegen, Import.
- Gleicher Inhalt wird nicht neu geschrieben (kein Versions-Rauschen im
  geteilten Ordner).
- Scheitert das Schreiben, bleibt das Speichern der Einstellungen gültig. Die
  Antwort nennt es (`libraryDatei.geschrieben: false` mit Grund; bei
  `PUT`/`PATCH /api/libraries/[id]` der Kopf `X-KS-Library-Datei:
  nicht-geschrieben`), und es steht im Log. `pruefeLibraryDatei` zeigt den
  Abstand danach als `fehlt` oder `veraltet` mit den abweichenden Bereichen.
- Eine vorhandene, nicht lesbare Datei wird beim Schreiben ersetzt; das
  Ergebnis nennt den Grund in `ersetztUnlesbar`.
- **Die lesbare Datei einer anderen Library** (andere `library.id`, etwa nach
  dem Anlegen einer neuen Library auf dem Ordner einer bestehenden) wird nie
  überschrieben: `schreibeLibraryDatei` wirft `FremdeLibraryDatei`,
  `libraryDateiNachSpeichern` liefert `geschrieben: false` mit
  `fremdeKennung`, `pruefeLibraryDatei` den Stand `fremd`. Übernommen wird
  sie nur ausdrücklich: `bibliothek_aus_verzeichnis`, Schritt
  `einstellungen` mit `schreiben: true` übernimmt die Einstellungen und
  schreibt die Datei danach mit der Kennung dieser Library
  (`fremdeUebernommen`).
- Von Hand: Brücken-Werkzeuge `verzeichnis_pruefen` (Stand) und
  `verzeichnis_schreiben` mit `libraryDatei: true`; für den Bestand aller
  Libraries `scripts/verzeichnis-bestand.ts` (Vorgabe: nur prüfen).

**Seit Stufe 2:** `bibliothek_aus_verzeichnis` (Schritt `einstellungen`,
`src/lib/library/einstellungen-aus-datei.ts`) übernimmt die Datei in die
Library dieser Instanz: `label`, `icon`, `isEnabled`, `transcription` und die
ganze `config` kommen aus der Datei. Aus der Instanz bleiben die Kennung der
Library, Speicherart und -verbindung und die Geheimnisse in `config` (§4);
ein Geheimnis der Instanz, für das die neue `config` keinen Platz hat, steht
als `geheimnisseOhnePlatz` in der Antwort, eine eigene Verbindung
(`useCustomConfig`) ohne Geheimnis wird ausgeschaltet und als
`verbindungenAus` gemeldet. Ebenso aus der Instanz bleibt die Index-Sammlung
`config.chat.vectorStore.collectionName`: der Name der Instanz, sonst der aus
der eigenen Kennung (`doc_meta__<id>`). Antwort `vektorSammlung`; nennt die
Datei eine andere, steht sie als `vektorSammlungDerDatei` da. Sonst schriebe
die neue Library in den Index des Originals, wenn beide dieselbe Datenbank
nutzen (Befund der Probe 05.12.2026). Nennt die Datei eine andere
`library.id`, steht sie als `fremdeKennung` da. Das Übernehmen schreibt die Datei nicht zurück.
Danach führt diese Library die Datei (ihre Kennung). Teilen sich zwei
Instanzen einen Ordner, kann die andere die Datei dann nicht mehr
schreiben, bis sie sie ihrerseits übernimmt — der Konflikt ist sichtbar
(`fremd`), nicht still.

## §7 Neue Formatversion

1. `LIBRARY_DATEI_VERSION` in `library-datei-format.ts` erhöhen.
2. `leseLibraryDateiText` liest weiterhin **alle** älteren Versionen und hebt
   sie beim Lesen an; ein Test je alter Version belegt das.
3. Diesen Contract um den Abschnitt der neuen Version ergänzen. Die
   Beschreibung alter Versionen bleibt stehen.

## §8 Medien unter `.knowledgescout/medien/` (seit 05.12.2026)

Website-Bilder (Logo, Hintergrund, Bilder der Seiten) und Bilder mit Bereich
(`books`, `sessions`; aus dem Erfassungs-Wizard und vom Ingest, z. B. Cover)
liegen in der Medienablage der Instanz (Azure oder lokal). Einstellungen und
Transformationen verweisen mit Adresse darauf. Damit eine Instanz sie ohne
die Ablage der anderen aufbauen kann, liegt je verwiesenem Medium eine Kopie
im Ordner (Plan `library-lebenszyklus`, Entscheid C1 vom 05.12.2026).

- **Pfad:** `.knowledgescout/medien/<pfad>`, `<pfad>` ist der Pfad des
  Mediums in der Ablage ohne den Library-Teil, z. B.
  `website/images/logo.png` oder `books/<owner>/<hash>.jpg`. Die Bytes sind
  die des Mediums, unverändert.
- **Ablage:** Website-Bilder liegen in der Ablage der Instanz; Bilder mit
  Bereich in der Ablage aus den Einstellungen der Library, wie beim Ingest
  (eine eigene Ablage, `ingestionStorage.useCustomConfig`, gilt auch hier).
- **Erkannt** werden Adressen der Form
  `https://<konto>/<container>/<library>/<bereich>/…` und
  `/api/media/<library>/<bereich>/…` mit `<bereich>` = `website/images`,
  `books` oder `sessions` (`src/lib/library/medien/adressen.ts`). Verweise
  auf eine andere Library zählen nur (`fremd`), es wird nichts kopiert.
- **Geschrieben** wird nach `bild_veroeffentlichen` und dem Hochladen in den
  Einstellungen (Website-Bilder, ersetzt die Kopie) und nach dem Ingest (alle
  Verweise der Transformation des Dokuments). Bilder aus dem Wizard kommen
  erst mit dem Ingest in den Ordner: Die Erfassung schreibt nie in den
  Speicher der Library (ADR 0004). Scheitert die Kopie, bleibt das Medium
  gültig; Antwort (`verzeichnis`) und Log nennen den Grund.
- **Bestand:** `verzeichnis_pruefen` (`medienPruefen`) und
  `verzeichnis_schreiben` (`medien: true`). Stände: `aktuell`, `keine`
  (kein Verweis), `fehlt` (Kopie fehlt, das Medium liegt in der Ablage),
  `medium-fehlt` (weder Kopie noch Medium — der Verweis zeigt ins Leere,
  nicht herzustellen), `nicht-zuordenbar`, `fehler`. Die Einstellungen
  stehen als Zeile mit `fileId: null`. Es wird nie gelöscht.
- **Aufbau:** `bibliothek_aus_verzeichnis`, Schritt `medien` (nach
  `einstellungen`), lädt jede Kopie in die Medienablage dieser Instanz, unter
  der Kennung dieser Library, und schreibt die Adressen in den Einstellungen
  um (danach wird `library.json` neu geschrieben). Der Schritt `index`
  schreibt danach die Adressen im Meta-Dokument jedes Dokuments um
  (Zeilenfeld `medien`). Umgeschrieben wird nur eine Adresse, deren Kopie im
  Ordner liegt **und** in der eigenen Ablage angekommen ist; sonst bleibt sie
  stehen und erscheint als `ohneKopie` bzw. `nichtHochgeladen`.
- **Freigabe (E16, seit Welle F2):** Kopien interner Dateien gehen beim Aufbau
  nicht in die Medienablage (Zeilenstand `nicht-freigegeben`; sie bleiben im
  Ordner). Den Besitzer einer Kopie `books|sessions/<kennung>/…` erkennt der
  Schritt an der Kennung der Quelle, so bereinigt, wie die Ablage sie
  schreibt; die Freigabe liest er aus den Twins dieser Instanz
  (`src/lib/library/medien/freigabe-der-kopien.ts`, gleiche Regel wie
  `freigabeAusTwinDokument`). Teilen sich zwei Quellen dieselbe bereinigte
  Kennung, gilt die strengere Freigabe; ist sie unlesbar, wird die Kopie
  nicht geladen (`fehler`). Kennt die Instanz zur Kennung keinen Twin (frisch,
  vor dem Schritt `twins`), lädt der Schritt nach der Bestandsregel und zählt
  diese Kopien sichtbar in `ohneBekannteFreigabe`: Jede Kopie stammt aus der
  Medienablage, und interne Dateien kommen seit F2 nicht mehr dorthin.
  Ausnahme seit F3: einzeln freigegebene Bilder (`freigegebene_bilder`) einer
  internen Datei gehen in die Medienablage. Ihre Kopie trägt einen
  Hash-Namen, nicht den Bildnamen; der Schritt erkennt sie deshalb nicht als
  freigegeben und lässt sie als `nicht-freigegeben` im Ordner. Der nächste
  Ingest der Datei lädt das Bild aus dem Twin-Ordner neu hoch.
- **Grenzen:** Die Twin-Dateien behalten die Adressen der Instanz, die sie
  geschrieben hat; umgeschrieben wird nur in der Datenbank. Texte der
  Abschnitte im Suchindex behalten sie ebenso. Ein Cover, das der Ingest aus
  einem Bild im Twin-Ordner erzeugt, liegt als Kopie doppelt im Ordner
  (einmal als Twin-Bild, einmal unter `medien/`).
