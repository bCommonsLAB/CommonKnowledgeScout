/**
 * @fileoverview Welcher Secretary einen Auftrag einer verbundenen Library ausfuehrt (Welle T2).
 *
 * Zwei Wege, ausdruecklich und ohne Ausweichen:
 * 1. **Eigener Secretary**, von Hand auf diesem Geraet eingetragen
 *    (`secretary-hand.ts`): Adresse und Schluessel des Bueros.
 * 2. Sonst **Ticket der Web-Instanz** (E10 (b), 08.12.2026): Das Geraet fragt
 *    je Auftrag ueber die Leitung (`secretary.ticket`) und schickt die Datei
 *    damit direkt an den Secretary der Web-Instanz.
 *
 * Scheitert der gewaehlte Weg, scheitert der Auftrag mit Klartext; es gibt
 * keinen Wechsel auf den anderen. Welcher lief, steht im Ergebnis und am
 * Auftrag (`secretaryWegVermerk`).
 */
import 'server-only'
import type { WebInstanzOrt } from '@/lib/db/umsetzung'
import { parseSecretaryTicket, type SecretaryTicket, type TicketRoute } from '@/lib/geraete/secretary-ticket-format'
import { aktuelleVerbindung } from './fern-client'
import { fernSchreiben, WebInstanzFehler } from './fern-lesen'

export type SecretaryWeg =
  | { art: 'ticket-web-instanz'; ort: WebInstanzOrt }
  | { art: 'eigener-secretary'; adresse: string; schluessel: string }

/** Der Weg fuer eine Library an der verbundenen Web-Instanz. */
export async function secretaryWegFuer(ort: WebInstanzOrt): Promise<SecretaryWeg> {
  const verbindung = await aktuelleVerbindung()
  if (!verbindung) {
    throw new WebInstanzFehler('nicht-verbunden', `Die Library liegt an der Web-Instanz ${ort.adresse}, aber diese App ist mit keiner Web-Instanz verbunden.`)
  }
  const hand = verbindung.secretary?.hand
  if (hand) return { art: 'eigener-secretary', adresse: hand.adresse, schluessel: hand.schluessel }
  return { art: 'ticket-web-instanz', ort }
}

export interface TicketWunsch {
  auftrag: string
  pfad: TicketRoute
  dateiGroesse: number
}

/**
 * Holt ein Ticket ueber die Leitung. Lehnt die Web-Instanz ab (kein
 * Mitgestalten 403, kein Secretary oder falsche Angaben 400), wirft
 * `WebInstanzFehler` mit ihrem Klartext.
 */
export async function ticketUeberLeitung(ort: WebInstanzOrt, wunsch: TicketWunsch): Promise<SecretaryTicket> {
  const roh = await fernSchreiben(ort, 'secretary.ticket', { auftrag: wunsch.auftrag, pfad: wunsch.pfad, dateiGroesse: wunsch.dateiGroesse })
  try {
    return parseSecretaryTicket(roh)
  } catch (error) {
    throw new WebInstanzFehler('fehler', error instanceof Error ? error.message : String(error))
  }
}
