/**
 * @fileoverview Was mit einer Library an dieser Stelle geht (Welle H2).
 *
 * Die Oberflaeche fragt Faehigkeiten, nie den Ort der Daten oder ob sie in
 * der Desktop-App laeuft. Eine Library an einer verbundenen Web-Instanz ist
 * in H2 nur lesbar: Was fehlt, zeigt die Oberflaeche gesperrt mit `hinweis`,
 * statt es still auszublenden.
 *
 * Fehlt das Feld an einer `ClientLibrary`, gilt alles: Nur Libraries an einer
 * Web-Instanz tragen es (der Server setzt es dort immer).
 *
 * @module contracts/library-faehigkeiten
 */

export interface LibraryFaehigkeiten {
  /** Galerie, Fragenverlauf, Vorlagen lesen. */
  lesen: boolean
  /** Dokumente, Sterne, Einstellungen, Vorlagen aendern. */
  aendern: boolean
  /** Fragen stellen und Auftraege (Transkription, Transformation). */
  auftraege: boolean
  /** Dateien im Archiv oeffnen und hochladen. */
  dateien: boolean
  /** Kurzes Kennzeichen zur Anzeige, z. B. „verbunden“. */
  kennzeichen?: string
  /** Klartext fuer gesperrte Stellen. */
  hinweis?: string
}
