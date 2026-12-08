/**
 * @fileoverview Tickets fuer den Secretary: was Web-Instanz und Geraet teilen (Welle T2).
 *
 * Owner-Entscheid E10 (b), 08.12.2026: Die Web-Instanz behaelt den
 * Secretary-Schluessel. Fuer jeden Auftrag, den ein Geraet ausfuehrt, stellt
 * sie ein kurzlebiges Ticket aus (`fern-secretary-ticket.ts`); das Geraet
 * schickt die Datei damit direkt an den Secretary und holt das Ergebnis mit
 * einem Abholschluessel ab (`src/lib/external-jobs/secretary-vom-geraet.ts`).
 *
 * Das Format prueft der Secretary seit Welle T1 (CommonSecretaryServices,
 * `docs/tickets-web-instanz.md`). Hier steht nur, was beide Seiten von
 * KnowledgeScout gleich wissen muessen: welche Routen ein Ticket annehmen,
 * wie die Antwort der Web-Instanz aussieht, die Namen der Kopfzeilen.
 *
 * Ohne Importe: Die Datei laeuft auf beiden Seiten.
 */

/** Kopfzeile mit dem Ticket beim Senden der Datei. */
export const TICKET_KOPF = 'X-Secretary-Ticket'
/** Kopfzeile mit dem Abholschluessel beim Abholen eines Auftrags. */
export const ABHOL_KOPF = 'X-Secretary-Job-Key'

/**
 * Routen, die ein Ticket annehmen (alle POST):
 * - `auftrag`: Antwort 202 mit `job.id` und `abholschluessel`, Ergebnis per Abholen;
 * - `sofort`: das Ergebnis steht direkt in der Antwort.
 * `/api/transformer/*` nimmt noch kein Ticket an (Secretary-Welle T1b).
 */
export const TICKET_ROUTEN = {
  '/api/pdf/process': 'auftrag',
  '/api/pdf/process-mistral-ocr': 'auftrag',
  '/api/office/process': 'auftrag',
  '/api/audio/process': 'sofort',
  '/api/video/process': 'sofort',
  '/api/imageocr/process': 'sofort',
  '/api/image-analyzer/process': 'sofort',
} as const

export type TicketRoute = keyof typeof TICKET_ROUTEN
export type TicketRoutenArt = (typeof TICKET_ROUTEN)[TicketRoute]

export function istTicketRoute(pfad: unknown): pfad is TicketRoute {
  return typeof pfad === 'string' && Object.prototype.hasOwnProperty.call(TICKET_ROUTEN, pfad)
}

/** Kennung eines Auftrags in KnowledgeScout, wie der Secretary sie im Ticket annimmt. */
export const TICKET_AUFTRAG_MUSTER = /^[A-Za-z0-9._:-]{1,200}$/

/**
 * Aufschlag auf die Dateigroesse fuer `max_bytes`: Der Secretary vergleicht
 * die Laenge der GANZEN Anfrage (Datei, Formularfelder, Trenner).
 */
export const TICKET_FORMULAR_PUFFER = 64 * 1024

/** Groesste Datei, fuer die die Web-Instanz ein Ticket ausstellt (2 GiB). */
export const TICKET_MAX_DATEI_BYTES = 2 * 1024 * 1024 * 1024

/** Antwort der Web-Instanz auf `secretary.ticket`: nie der Schluessel. */
export interface SecretaryTicket {
  /** `<payload>.<signatur>` fuer die Kopfzeile `X-Secretary-Ticket`. */
  ticket: string
  /** Adresse des Secretary, an den das Ticket gebunden ist (ohne Schraegstrich am Ende). */
  adresse: string
  /** Ablauf in Unix-Sekunden (Feld `exp` des Tickets). */
  ablauf: number
}

/** Prueft die Antwort der Web-Instanz; eine andere Form ist ein Fehler. */
export function parseSecretaryTicket(roh: unknown): SecretaryTicket {
  const t = (roh ?? {}) as Record<string, unknown>
  const gueltig = t.ok === true
    && typeof t.ticket === 'string' && /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(t.ticket)
    && typeof t.adresse === 'string' && /^https?:\/\//.test(t.adresse)
    && typeof t.ablauf === 'number' && Number.isInteger(t.ablauf)
  if (!gueltig) throw new Error('Antwort der Web-Instanz auf „secretary.ticket“ hat eine unbekannte Form.')
  return { ticket: t.ticket as string, adresse: t.adresse as string, ablauf: t.ablauf as number }
}
