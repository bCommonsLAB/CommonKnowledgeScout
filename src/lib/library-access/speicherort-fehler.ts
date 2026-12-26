/**
 * Speicherort einer Library abgelehnt (`library/speicherort-pruefen.ts`).
 * Eigene Klasse, damit `LibraryService.updateLibrary` den Grund durchreicht
 * und die Routen ihn mit passendem Status beantworten.
 */
export class SpeicherortFehler extends Error {
  constructor(message: string, readonly status: 400 | 403) {
    super(message)
    this.name = 'SpeicherortFehler'
  }
}

/** HTTP-Status fuer die Antwort einer Route, die eine Library speichert. */
export function speicherStatus(error: unknown): number {
  return error instanceof SpeicherortFehler ? error.status : 500
}
