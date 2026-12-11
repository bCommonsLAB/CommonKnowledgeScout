/**
 * @fileoverview Werkzeuge, die bei einer Buero-Library auf dem Geraet laufen (Welle H6, B5).
 *
 * Steht ein Werkzeug hier und hat die Library den Speichertyp `helfer`, stellt
 * die Weiche (`geraete-weiche.ts`) einen Auftrag fuer ein verbundenes Geraet
 * der Person ein, statt es an der Web-Instanz auszufuehren. Jedes Werkzeug
 * kommt einzeln und mit Test auf die Liste
 * (`tests/unit/mcp/geraete-werkzeuge-auf-dem-geraet.test.ts`): Es laeuft auf dem Geraet
 * nur ueber `requireLibrary` und den Speicher der Library (Ordner dieses
 * Rechners nach bestandener Kennungspruefung).
 *
 * H6a (11.12.2026): die lesenden Speicher-Werkzeuge. Schreibende Werkzeuge
 * und Auftraege (`quelle_erschliessen`, `job_status` …) folgen mit H6b; sie
 * brauchen das Aktions-Protokoll und die Auftragsliste des Geraets ueber die
 * Leitung. Werkzeuge, die nicht hier stehen, laufen weiter an der
 * Web-Instanz; brauchen sie die Dateien einer Buero-Library, scheitern sie
 * dort laut, und die Weiche sagt dazu, dass das Werkzeug nicht ueber das
 * Geraet laeuft.
 */

export const GERAETE_WERKZEUGE: ReadonlySet<string> = new Set([
  'ordner_listen',
  'pfad_aufloesen',
  'stat',
  'datei_lesen',
  'datei_binaer_lesen',
  'speicher_info',
])

/** Speichertyp „Dateien bei den Helfern“: Die Web-Instanz liest die Dateien nicht selbst. */
export const BUERO_SPEICHERTYP = 'helfer'
