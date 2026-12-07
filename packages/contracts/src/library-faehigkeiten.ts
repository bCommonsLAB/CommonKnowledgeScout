/**
 * @fileoverview Was mit einer Library an dieser Stelle geht (Wellen H2, H3).
 *
 * Die Oberflaeche fragt Faehigkeiten, nie den Ort der Daten oder ob sie in
 * der Desktop-App laeuft. Eine Library an einer verbundenen Web-Instanz ist
 * in H2 nur lesbar: Was fehlt, zeigt die Oberflaeche gesperrt mit `hinweis`,
 * statt es still auszublenden.
 *
 * Welle H3: Sterne setzen geht an einer Web-Instanz fuer Besitzerin und
 * Co-Creators; Fragen stellen ist eigene Faehigkeit, weil der Chat neben dem
 * Ablegen der Fragen auch Suche und Sprachmodell braucht.
 *
 * Fehlt das Feld an einer `ClientLibrary`, gilt alles: Nur Libraries an einer
 * Web-Instanz tragen es (der Server setzt es dort immer).
 *
 * @module contracts/library-faehigkeiten
 */

export interface LibraryFaehigkeiten {
  /** Galerie, Fragenverlauf, Vorlagen lesen. */
  lesen: boolean
  /** Dokumente, Einstellungen, Vorlagen aendern. */
  aendern: boolean
  /** Eigene Sterne und „nicht wichtig“ setzen (ADR 0012: nur Mitglieder). */
  sterneSetzen: boolean
  /** Im Chat Fragen stellen (Fragen und Antworten werden abgelegt). */
  fragenStellen: boolean
  /** Auftraege (Transkription, Transformation, Erschliessen). */
  auftraege: boolean
  /** Dateien im Archiv oeffnen und hochladen. */
  dateien: boolean
  /** Kurzes Kennzeichen zur Anzeige, z. B. „verbunden“. */
  kennzeichen?: string
  /** Klartext fuer gesperrte Stellen. */
  hinweis?: string
}
