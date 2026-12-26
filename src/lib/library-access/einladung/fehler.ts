import type { EinladungsVorschau, PersonErgebnis } from '@/types/library-einladung'

/** Erwartete Ablehnung mit Klartext; die Routen antworten mit `status`. */
export class EinladungFehler extends Error {
  constructor(message: string, readonly status: 400 | 403 | 404 | 409 | 429, /** Neuer Kreis, wenn er sich seit der Anzeige geaendert hat. */ readonly vorschau?: EinladungsVorschau, /** Beim Einladen mehrerer: Einordnung dieser einen Person. */ readonly ergebnis?: PersonErgebnis) {
    super(message)
    this.name = 'EinladungFehler'
  }
}
