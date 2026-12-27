/** Erwartete Ablehnung mit Klartext; die Routen antworten mit `status`. */
export class GastFehler extends Error {
  constructor(message: string, readonly status: 400 | 403 | 404 | 409 | 502) {
    super(message)
    this.name = 'GastFehler'
  }
}
