/**
 * @fileoverview Ein Ticket fuer den Secretary ausstellen und unterschreiben (Welle T2).
 *
 * Nur an der Web-Instanz: Sie haelt den Secretary-Schluessel einer Library
 * (eigene Konfiguration der Library oder die Umgebung der Web-Instanz, wie
 * jeder Auftrag, den sie selbst ausfuehrt: `resolveLibrarySecretaryConfig`).
 * Das Geraet bekommt nur Ticket, Adresse und Ablauf, nie den Schluessel.
 *
 * Format (Secretary-Welle T1, `docs/tickets-web-instanz.md`):
 * `<payload>.<signatur>`, beide base64url ohne Auffuellzeichen; Signatur
 * HMAC-SHA256 mit dem Schluessel ueber die ASCII-Form des Payloads. Felder
 * genau `v, lib, auftrag, pfad, max_bytes, exp, nonce, kein_cache,
 * loeschen_nach_abholen`; der Secretary lehnt jedes weitere Feld ab.
 *
 * `kein_cache` und `loeschen_nach_abholen` setzt die Web-Instanz immer:
 * Ein Geraet fuehrt Auftraege aus, deren Dateien die Web-Instanz gerade
 * nicht haben soll (E10, Buero-Library). Dann soll auch der Secretary nichts
 * davon behalten.
 *
 * Ins Protokoll kommen Library, Auftrag, Route, Groesse und Ablauf, nie
 * Ticket oder Schluessel.
 */
import 'server-only'
import { createHmac, randomBytes } from 'node:crypto'
import { getSecretaryConfig } from '@/lib/env'
import { resolveLibrarySecretaryConfig, type LibraryLikeForSecretaryConfig } from '@/lib/external-jobs/secretary-url'
import { FernArgumentFehler } from './fern-argumente'
import { TICKET_FORMULAR_PUFFER, type SecretaryTicket, type TicketRoute } from './secretary-ticket-format'

/** Lebensdauer eines Tickets: Vorgabe, wenn `SECRETARY_TICKET_TTL_SECONDS` fehlt. */
export const TICKET_LEBENSDAUER_VORGABE = 300
/** Kuerzeste und laengste erlaubte Lebensdauer (der Secretary nimmt hoechstens 900 s an). */
export const TICKET_LEBENSDAUER_MIN = 30
export const TICKET_LEBENSDAUER_MAX = 900

/**
 * Lebensdauer aus `SECRETARY_TICKET_TTL_SECONDS`. Fehlt sie, gilt die
 * Vorgabe; ein ungueltiger Wert ist ein Fehler, kein stiller Ersatz.
 */
export function ticketLebensdauer(roh: string | undefined = process.env.SECRETARY_TICKET_TTL_SECONDS): number {
  if (roh === undefined || roh.trim() === '') return TICKET_LEBENSDAUER_VORGABE
  const wert = Number(roh.trim())
  if (!/^\d+$/.test(roh.trim()) || wert < TICKET_LEBENSDAUER_MIN || wert > TICKET_LEBENSDAUER_MAX) {
    throw new Error(
      `SECRETARY_TICKET_TTL_SECONDS ist ungültig („${roh}“): erlaubt sind ganze Sekunden von ` +
        `${TICKET_LEBENSDAUER_MIN} bis ${TICKET_LEBENSDAUER_MAX}.`,
    )
  }
  return wert
}

/** Felder eines Tickets, wie der Secretary sie prueft. */
export interface TicketFelder {
  v: 1
  lib: string
  auftrag: string
  pfad: TicketRoute
  max_bytes: number
  exp: number
  nonce: string
  kein_cache: boolean
  loeschen_nach_abholen: boolean
}

/** Unterschreibt die Felder; Node liefert base64url ohne Auffuellzeichen. */
export function unterschreibeTicket(schluessel: string, felder: TicketFelder): string {
  const payload = Buffer.from(JSON.stringify(felder), 'utf8').toString('base64url')
  const signatur = createHmac('sha256', schluessel).update(payload, 'ascii').digest('base64url')
  return `${payload}.${signatur}`
}

/** Adresse und Schluessel des Secretary, den die Web-Instanz fuer diese Library ruft. */
function secretaryDerLibrary(library: LibraryLikeForSecretaryConfig): { adresse: string; schluessel: string } {
  const { override } = resolveLibrarySecretaryConfig(library)
  const umgebung = getSecretaryConfig()
  const adresse = (override.overrideBaseUrl || umgebung.baseUrl).trim().replace(/\/+$/, '')
  const schluessel = (override.overrideApiKey || umgebung.apiKey || '').trim()
  if (adresse === '' || schluessel === '') {
    throw new FernArgumentFehler(
      'Für diese Library ist an der Web-Instanz kein Secretary eingerichtet (Adresse oder Schlüssel fehlt); ' +
        'darum gibt es kein Ticket. Bitte in der Web-Instanz unter Einstellungen → Erweitert → Verarbeitung nachsehen.',
    )
  }
  return { adresse, schluessel }
}

export interface TicketAnfrage {
  auftrag: string
  pfad: TicketRoute
  /** Groesse der Datei in Bytes (> 0, schon geprueft). */
  dateiGroesse: number
}

/** Stellt ein Ticket fuer die Library aus; `jetzt` nur fuer Tests. */
export function ticketFuerLibrary(
  library: LibraryLikeForSecretaryConfig & { id: string },
  anfrage: TicketAnfrage,
  geraet: string,
  jetzt: number = Date.now(),
): SecretaryTicket & { ok: true } {
  const { adresse, schluessel } = secretaryDerLibrary(library)
  const felder: TicketFelder = {
    v: 1,
    lib: library.id,
    auftrag: anfrage.auftrag,
    pfad: anfrage.pfad,
    max_bytes: anfrage.dateiGroesse + TICKET_FORMULAR_PUFFER,
    exp: Math.floor(jetzt / 1000) + ticketLebensdauer(),
    nonce: randomBytes(18).toString('base64url'),
    kein_cache: true,
    loeschen_nach_abholen: true,
  }
  const ticket = unterschreibeTicket(schluessel, felder)
  console.info('[Fern-Route] Secretary-Ticket ausgestellt', {
    geraet, libraryId: library.id, auftrag: felder.auftrag, pfad: felder.pfad, maxBytes: felder.max_bytes, exp: felder.exp,
  })
  return { ok: true, ticket, adresse, ablauf: felder.exp }
}
