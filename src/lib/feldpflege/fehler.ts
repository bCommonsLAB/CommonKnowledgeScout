/** Fehler der Feldpflege mit Antwort-Status und Kennung fuer die Oberflaeche. */

export type FeldpflegeCode =
  /** Eingabe passt nicht: unbekanntes Feld, Wert nicht erlaubt. */
  | 'ungueltig'
  /** Eintrag oder Quelldatei gibt es nicht. */
  | 'nicht_gefunden'
  /** Dieser Eintrag ist nicht aenderbar, z. B. weil die Quelle keine Textdatei ist. */
  | 'nur_lesen'
  /** Jemand anderes hat inzwischen gespeichert; neu laden. */
  | 'konflikt'
  /** Die Datei ist gespeichert, Kopie oder Galerie nicht. Noch einmal speichern holt es nach. */
  | 'galerie_offen'

const STATUS = new Map<FeldpflegeCode, number>([
  ['ungueltig', 400],
  ['nicht_gefunden', 404],
  ['nur_lesen', 409],
  ['konflikt', 409],
  ['galerie_offen', 502],
])

export class FeldpflegeFehler extends Error {
  readonly status: number
  constructor(message: string, readonly code: FeldpflegeCode, options?: { cause?: unknown }) {
    super(message, options)
    this.name = 'FeldpflegeFehler'
    this.status = STATUS.get(code) ?? 500
  }
}
