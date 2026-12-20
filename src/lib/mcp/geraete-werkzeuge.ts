/**
 * @fileoverview Werkzeuge, die bei einer Buero-Library auf dem Geraet laufen (Welle H6, B5).
 *
 * Steht ein Werkzeug hier und hat die Library den Speichertyp `helfer`, stellt
 * die Weiche (`geraete-weiche.ts`) einen Auftrag fuer ein verbundenes Geraet
 * der Person ein, statt es an der Web-Instanz auszufuehren. Jedes Werkzeug
 * kommt einzeln und mit Test auf die Liste (`tests/unit/mcp/geraete-werkzeuge-*.test.ts`,
 * Summe in `geraet-aufbau.ts` → `GEPRUEFT`): ausgefuehrt wie im Abholer,
 * gegen einen echten Ordner mit bestandener Kennungspruefung.
 *
 * H6a (11.12.2026): lesende Speicher-Werkzeuge. H6b (11.12.2026): schreibende
 * Speicher-Werkzeuge, `quelle_erschliessen` (Auftrag in der Datenbank des
 * Geraets, H4b) und die Sicht darauf (`job_status` mit `libraryId`,
 * `job_liste`, `job_abbrechen`). H6c (11.12.2026): `transformation_starten`
 * mit dem Auftragsbauer des Dialogs (`transformation-geraet.ts`),
 * `artefakt_lesen`, `twins_pruefen` (nur pruefen), `index_aktualisieren`
 * (Index-Auftrag, H4b-4). Das Aktions-Protokoll schreibt die Web-Instanz
 * (`protokollBeiDerWebInstanz`).
 *
 * Bewusst NICHT auf der Liste (Begruendung je Werkzeug):
 * - `sammeldatei_anlegen`: transformiert die Sammeldatei als Auftrag der Art
 *   `text` (Markdown), den das Geraet nach H4b nicht annimmt.
 * - `bestand_pruefen`: liest auf dem Geraet eine Domaene ohne Weg ueber die
 *   Web-Instanz (wirft dort laut); braeuchte einen neuen Fern-Aufruf.
 * - `freigabe_wechseln`: loescht in der Medienablage der Web-Instanz; auf dem
 *   Geraet traefe es die eigene Ablage, ein Weg ueber die Leitung fehlt.
 * Sie laufen an der Web-Instanz; brauchen sie dort die Dateien einer
 * Buero-Library, scheitern sie laut, und die Weiche sagt dazu, dass das
 * Werkzeug nicht ueber das Geraet laeuft.
 */

/**
 * Das Recht, das die Web-Instanz VOR dem Weiterleiten prueft (E22), steht seit
 * Welle BR1 in der zentralen Tabelle `WERKZEUG_RECHTE` (`werkzeug-rechte.ts`),
 * wie fuer jedes andere Werkzeug. Ein Geraet darf nie mehr als die Person im Browser.
 */
export const GERAETE_WERKZEUGE: ReadonlySet<string> = new Set<string>([
  // H6a: lesende Speicher-Werkzeuge.
  'ordner_listen',
  'pfad_aufloesen',
  'stat',
  'datei_lesen',
  'datei_binaer_lesen',
  'speicher_info',
  // H6b: schreibende Speicher-Werkzeuge.
  'datei_anlegen',
  'datei_schreiben',
  'datei_patchen',
  'datei_binaer_anlegen',
  'ordner_anlegen',
  'verschieben',
  'kopieren',
  // H6b: Auftraege, die das Geraet nach H4b selbst ausfuehrt, und ihre Sicht.
  'quelle_erschliessen',
  'job_status',
  'job_liste',
  'job_abbrechen',
  // H6c: Transformation mit dem Auftragsbauer des Dialogs (Art der Quelle, nur Vorlage).
  'transformation_starten',
  // H6c: Twins lesen und pruefen (Twins ueber die Leitung, Ordner dieses Rechners), Index-Auftrag (H4b-4).
  'artefakt_lesen',
  'twins_pruefen',
  'index_aktualisieren',
])

/** Speichertyp „Dateien bei den Helfern“: Die Web-Instanz liest die Dateien nicht selbst. */
export const BUERO_SPEICHERTYP = 'helfer'
