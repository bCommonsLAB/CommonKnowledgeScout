/**
 * @fileoverview Zeilen aus `db.execute()` beider Treiber (Welle P1).
 *
 * postgres.js liefert ein Array, PGlite ein Objekt mit `rows`. Anderes ist ein
 * Fehler, kein leeres Ergebnis (no-silent-fallbacks).
 */

import 'server-only'

export function zeilenAus<T>(ergebnis: unknown): T[] {
  if (Array.isArray(ergebnis)) return ergebnis as T[]
  const mitRows = ergebnis as { rows?: unknown }
  if (mitRows && Array.isArray(mitRows.rows)) return mitRows.rows as T[]
  throw new Error(`Unerwartetes Ergebnis von execute(): ${typeof ergebnis}`)
}
