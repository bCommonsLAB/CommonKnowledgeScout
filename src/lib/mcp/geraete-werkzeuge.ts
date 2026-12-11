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
 * `job_liste`, `job_abbrechen`). Das Aktions-Protokoll schreibt die
 * Web-Instanz (`protokollBeiDerWebInstanz`).
 *
 * Bewusst NICHT auf der Liste: `transformation_starten` legt einen Auftrag
 * der Art `text` an, den das Geraet nach H4b nicht annimmt;
 * `sammeldatei_anlegen`, `index_aktualisieren`, `twins_pruefen`,
 * `bestand_pruefen`, `freigabe_wechseln` und `artefakt_lesen` sind auf dem
 * Geraet noch nicht geprueft. Sie laufen an der Web-Instanz; brauchen sie
 * dort die Dateien einer Buero-Library, scheitern sie laut, und die Weiche
 * sagt dazu, dass das Werkzeug nicht ueber das Geraet laeuft.
 */

/**
 * Welches Recht die Web-Instanz VOR dem Weiterleiten prueft (E22): `lesen`
 * wie `requireLibrary`, `mitgestalten` fuer Besitzerin und Co-Creators, wie
 * die Fern-Route (`fern-rechte.ts`) und wie das Geraet beim Anlegen eines
 * Auftrags (`geraet-auftrag-pruefen.ts`). Ein Geraet darf nie mehr als die
 * Person im Browser.
 */
export type GeraeteRecht = 'lesen' | 'mitgestalten'

export const GERAETE_WERKZEUGE: ReadonlyMap<string, GeraeteRecht> = new Map<string, GeraeteRecht>([
  // H6a: lesende Speicher-Werkzeuge.
  ['ordner_listen', 'lesen'],
  ['pfad_aufloesen', 'lesen'],
  ['stat', 'lesen'],
  ['datei_lesen', 'lesen'],
  ['datei_binaer_lesen', 'lesen'],
  ['speicher_info', 'lesen'],
  // H6b: schreibende Speicher-Werkzeuge.
  ['datei_anlegen', 'mitgestalten'],
  ['datei_schreiben', 'mitgestalten'],
  ['datei_patchen', 'mitgestalten'],
  ['datei_binaer_anlegen', 'mitgestalten'],
  ['ordner_anlegen', 'mitgestalten'],
  ['verschieben', 'mitgestalten'],
  ['kopieren', 'mitgestalten'],
  // H6b: Auftraege, die das Geraet nach H4b selbst ausfuehrt, und ihre Sicht.
  ['quelle_erschliessen', 'mitgestalten'],
  ['job_status', 'lesen'],
  ['job_liste', 'lesen'],
  ['job_abbrechen', 'mitgestalten'],
])

/** Speichertyp „Dateien bei den Helfern“: Die Web-Instanz liest die Dateien nicht selbst. */
export const BUERO_SPEICHERTYP = 'helfer'
