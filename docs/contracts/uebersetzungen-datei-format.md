> Format der Übersetzungs-Datei `uebersetzungen.json` im Twin-Ordner (Ort, Aufbau, Lese-Regeln, Schreiben, Aufbau)
>
> **Gilt für:** `src/lib/library/uebersetzungen/**`, `src/lib/library/uebersetzungen-bestand.ts`, `src/lib/library/aufbau-uebersetzungen.ts`, `src/lib/ingestion/uebersetzungen-bewahren.ts`, `tests/unit/library/uebersetzungen/**`

# Contract: Übersetzungs-Datei `uebersetzungen.json`

[ADR 0015](../adr/0015-datei-ist-die-wahrheit.md): Die Datei ist die Wahrheit.
Die Übersetzungen eines Dokuments (Galerie- und Detail-Fassung je Sprache,
Hand-Korrekturen) führte bis Dezember 2026 nur die Datenbank am Index-Eintrag
(`docMetaJson.translations*`). Ohne Datei hätte eine neue Instanz sie nur mit
dem Sprachmodell neu erzeugen können, und Hand-Korrekturen wären verloren.
Diese Datei hält sie neben dem Twin, damit `bibliothek_aus_verzeichnis` sie
**ohne Sprachmodell** wieder aufbaut (Plan `library-lebenszyklus`, Stufe 2,
Entscheid A1 vom 05.12.2026).

Diese Beschreibung ist veröffentlicht: Eine fremde Software muss die Datei
lesen können, ohne den Code von KnowledgeScout zu kennen.

## §1 Ort und Name

- Die Datei liegt **im Twin-Ordner der Quelle** (`_<Quelldatei>/`), neben der
  Transformation, aus der der Index-Eintrag entstand.
- Name: immer `uebersetzungen.json`. Eine Datei je Dokument — die Datenbank
  führt Übersetzungen je Index-Eintrag, nicht je Transformation.
- Welche Transformation gemeint ist, sagt `twin` im Inhalt.
- Kein Frontmatter: Übersetzungen sind verschachtelt (Sprache → Feld → Text)
  und gehören deshalb nicht ins flache Frontmatter des Twins.

## §2 Aufbau (Formatversion 1)

UTF-8, JSON, eingerückt mit zwei Leerzeichen, ein Zeilenumbruch am Ende.
Schlüssel unter `sprachen` sind sortiert, damit gleicher Inhalt gleiche Bytes
ergibt.

```json
{
  "format": "knowledgescout.uebersetzungen",
  "formatVersion": 1,
  "geschriebenAm": "2026-12-05T18:00:00.000Z",
  "twin": { "art": "transformation", "vorlage": "session-de", "sprache": "de" },
  "sprachen": {
    "en": {
      "status": "done",
      "galerie": { "title": "…" },
      "detail": { "title": "…", "markdown": "…" },
      "maschinell": { "title": "…", "markdown": "…" },
      "quelle": { "mode": "heading", "fields": { "title": "9f2c…" }, "sections": ["…"] },
      "korrekturen": { "fields": {}, "sections": [] }
    },
    "it": { "status": "failed", "fehler": "…" }
  }
}
```

| Feld | Pflicht | Bedeutung |
|---|---|---|
| `format` | ja | Immer `knowledgescout.uebersetzungen`. |
| `formatVersion` | ja | Ganze Zahl ≥ 1; heute `1`. |
| `geschriebenAm` | ja | ISO-8601. Zählt beim Vergleich nicht mit. |
| `twin.art` | ja | Immer `transformation`. |
| `twin.vorlage`, `twin.sprache` | ja | Die Transformation des Index-Eintrags (`<name>.<vorlage>.<sprache>.md`). |
| `sprachen.<kürzel>` | — | Eine Sprache, Kürzel wie `en`, `it`, `pt-BR`. |

Je Sprache, alle Felder optional, Spalte rechts ist das Feld in `docMetaJson`:

| Feld | Inhalt | `docMetaJson` |
|---|---|---|
| `status` | `done` oder `failed` | `translationStatus.<sprache>` |
| `fehler` | Text | `translationErrors.<sprache>` |
| `galerie` | Objekt (Feld → Text) | `translations.gallery.<sprache>` |
| `detail` | Objekt (Feld → Text) | `translations.detail.<sprache>` |
| `maschinell` | Objekt: maschinelle Fassung vor den Korrekturen | `translationMachine.<sprache>` |
| `quelle` | Objekt: Fingerabdruck des Originals beim Übersetzen | `translationSource.<sprache>` |
| `korrekturen` | Objekt: Hand-Korrekturen | `translationOverrides.<sprache>` |

Die Objekte werden **unverändert** übernommen; ihre innere Form ist die der
Anwendung (`src/lib/doc-translations/types.ts`). `pending` (ein laufender Job
dieser Instanz) wird nie geschrieben.

## §3 Lesen (kein stiller Fallback)

`leseUebersetzungenDatei` weist mit `UebersetzungenDateiFehler` ab, statt zu
raten: kein gültiges JSON, `format` weicht ab, `formatVersion` keine ganze
Zahl ≥ 1, `geschriebenAm` kein Zeitpunkt, `twin` unvollständig, ein
Sprachschlüssel ist kein Kürzel, `status` ist nicht `done`/`failed`, `fehler`
kein Text, eines der Objekt-Felder kein Objekt. Ist `formatVersion` **größer**
als die der Anwendung, nennt der Fehler, die Anwendung zu aktualisieren.

## §4 Schreiben

- Geschrieben wird aus dem Index der Instanz (`gleicheUebersetzungenAb` in
  `src/lib/library/uebersetzungen-bestand.ts`), ohne Sprachmodell.
  Bedienung: `verzeichnis_pruefen` (`uebersetzungenPruefen`) und
  `verzeichnis_schreiben` (`uebersetzungen: true`), für alle Libraries
  `scripts/verzeichnis-bestand.ts --index`.
- **Selbst nachgezogen** (`src/lib/library/verzeichnis-nachziehen.ts`): nach
  dem Ingest (Anlass `ingest`), nach jedem Lauf des Übersetzungs-Jobs, auch
  einem gescheiterten (`uebersetzt`), und nach jeder Hand-Korrektur im Archiv
  (`uebersetzt`). Scheitert der Nachzug, bleibt die Änderung am Index gültig;
  die Antwort (`verzeichnis`) und das Log nennen den Grund.
- Welche Transformation zum Index-Eintrag gehört, wird nur gewählt, wenn es
  eindeutig ist (`index-twin.ts`).
- Gleicher Inhalt wird nicht neu geschrieben. Eine vorhandene, nicht lesbare
  Datei wird ersetzt; das Ergebnis nennt den Grund.
- Voraussetzung: Die Twins liegen im Verzeichnis (`twins.exportOffen` ist
  `false`).

Stände je Dokument:

| Stand | Bedeutung | Schreiben |
|---|---|---|
| `aktuell` | Datei gleicht dem Index. | nichts |
| `keine` | Weder Index noch Datei führen Übersetzungen. | nichts |
| `fehlt` | Index führt Übersetzungen, Datei fehlt. | schreibt |
| `abweichend` | Datei weicht ab oder ist nicht lesbar (`grund`). | ersetzt |
| `nur-datei` | Datei liegt da, der Index führt keine. | **löscht nie**; offen, bis ein Aufbau sie übernimmt oder ein Mensch entscheidet |
| `nicht-zuordenbar` | Kein eindeutiger Twin oder kein Twin-Ordner. | nichts, Grund in der Zeile |
| `fehler` | Lesen oder Schreiben scheiterte. | Grund in der Zeile |

## §5 Ingest behält die Übersetzungen

Der Ingest ersetzt `docMetaJson` und schreibt die Übersetzungs-Felder nicht
selbst. Seit dem 05.12.2026 übernimmt er alle Felder aus §2 vom bisherigen
Meta-Dokument (`bewahreUebersetzungen`, vorher nur `translationOverrides`).
Damit sind Übersetzungen nach einem erneuten Ingest nicht weg, und der Nachzug
schreibt keine leere Datei über eine volle.

Ob eine behaltene Übersetzung noch zum Original passt, entscheidet der
Übersetzungs-Job über `quelle` (`uebersetzungPasstZumOriginal` in
`src/lib/doc-translations/machine-result.ts`): Weicht der Fingerabdruck des
heutigen Originals ab, übersetzt er neu, auch bei Status `done`. Ohne
gespeicherten Fingerabdruck (Bestand vor dem Feld) gilt sie wie bisher.

## §6 Aufbau aus dem Ordner

`bibliothek_aus_verzeichnis` (Schritt `index`, `src/lib/library/aufbau-uebersetzungen.ts`)
liest die Datei nach dem Ingest des Dokuments und setzt ihre Sprachen an den
Index-Eintrag; die Datei **ersetzt** alle Felder aus §2. Stände in der Zeile:

| Stand | Bedeutung |
|---|---|
| `vorhanden` / `uebernommen` | Datei passt (prüfen / geschrieben). |
| `keine-datei` | Keine Datei: Der Eintrag führt danach keine Übersetzungen. |
| `anderer-twin` | Datei nennt eine andere Transformation — nicht übernommen, Grund in der Zeile. |
| `unlesbar` | Datei verletzt §3 — nicht übernommen, Grund in der Zeile. |

Die Bytes der Datei zählen zum Stand des Aufbaus (`dateiStand`): Ändert sich
die Datei, baut der nächste Lauf das Dokument neu auf. Ohne Datei bleibt der
Stand, wie er vor dem 05.12.2026 berechnet wurde.

## §7 Neue Formatversion

1. `UEBERSETZUNGEN_VERSION` in `src/lib/library/uebersetzungen/format.ts` erhöhen.
2. Der Leser liest weiterhin **alle** älteren Versionen; ein Test je alter
   Version belegt das.
3. Diesen Contract um den Abschnitt der neuen Version ergänzen.

Ein neues optionales Feld je Sprache braucht keine neue Version: §3 prüft nur
bekannte Felder, ältere Leser lassen unbekannte stehen.
