/**
 * @fileoverview Text-Routen des Secretary vom Geraet aus rufen (Welle H4b-3).
 *
 * Seit Secretary-Welle T1b nehmen `/api/transformer/template`, `/chat` und
 * `/text` ein Ticket an und antworten sofort (`docs/tickets-web-instanz.md`
 * §3). Fuer einen Auftrag einer verbundenen Library, den dieses Geraet
 * ausfuehrt, geht die Transformation (Vorlage) darum wie die Extraktion
 * (`secretary-vom-geraet.ts`) an den Secretary:
 *
 * 1. Weg (`secretaryWegFuer`): eigener Secretary von Hand oder Ticket der
 *    Web-Instanz; kein Wechsel, wenn der gewaehlte scheitert.
 * 2. Beim Ticket: `secretary.ticket` mit Auftrag, Route und der Laenge des
 *    JSON-Koerpers (die Web-Instanz prueft Mitgestalten und gibt
 *    `max_bytes` = Laenge + Puffer).
 * 3. Senden als ein Block mit fester `Content-Length` (der Secretary lehnt
 *    Anfragen ohne sie mit 411 ab).
 *
 * Der Koerper darf keine gesperrte Option tragen (`GESPERRTE_OPTIONEN`);
 * steht eine darin, wirft das vor dem Ticket. Die Antwort kommt unveraendert
 * zurueck: Fehlerstatus, Verbrauch und Auswertung macht der Aufrufer wie im
 * direkten Weg (`callTemplateTransform`).
 */
import 'server-only'
import type { WebInstanzOrt } from '@/lib/db/umsetzung'
import { GESPERRTE_OPTIONEN, TICKET_KOPF, TICKET_MAX_DATEI_BYTES, type TextRoute } from '@/lib/geraete/secretary-ticket-format'
import { secretaryWegFuer, ticketUeberLeitung } from '@/lib/verbindung/secretary-weg'
import { secretaryAdresse } from './secretary-geraet-anfrage'
import { getSecretaryAuthHeaders } from './secretary-url'
import type { WegVermerk } from './secretary-vom-geraet'

export interface TransformerVomGeraetEingaben {
  ort: WebInstanzOrt
  /** Kennung des Auftrags in KnowledgeScout (steht im Ticket). */
  auftrag: string
  pfad: TextRoute
  /** Welcher Secretary lief; fuer den Trace des Aufrufers. */
  beiWeg?: (weg: WegVermerk) => Promise<void> | void
  timeoutMs?: number
  /** Nur fuer Tests ersetzbar. */
  dienste?: Partial<TransformerDienste>
}

export interface TransformerDienste {
  wegFuer: typeof secretaryWegFuer
  ticketHolen: typeof ticketUeberLeitung
}

const DIENSTE: TransformerDienste = { wegFuer: secretaryWegFuer, ticketHolen: ticketUeberLeitung }

/** Wirft, wenn der JSON-Koerper eine gesperrte Option traegt (auch als `null`). */
export function pruefeOhneGesperrteOptionen(koerper: string, pfad: TextRoute): void {
  let wert: unknown
  try {
    wert = JSON.parse(koerper)
  } catch {
    throw new Error(`Der Körper für ${pfad} ist kein JSON; das Gerät sendet ihn nicht.`)
  }
  if (wert === null || typeof wert !== 'object' || Array.isArray(wert)) {
    throw new Error(`Der Körper für ${pfad} ist kein JSON-Objekt; das Gerät sendet ihn nicht.`)
  }
  const da = GESPERRTE_OPTIONEN.filter((name) => Object.prototype.hasOwnProperty.call(wert, name))
  if (da.length > 0) {
    throw new Error(`Mit Ticket gehen ${da.join(', ')} nicht an den Secretary (${pfad}); das Gerät sendet die Anfrage nicht.`)
  }
}

/**
 * Sendefunktion fuer `callTemplateTransform` (`geraetSenden`): holt Weg und
 * Ticket erst beim Senden, damit das Ticket nicht vor dem Aufruf verfaellt.
 */
export function transformerSenderVomGeraet(
  e: TransformerVomGeraetEingaben,
): (koerper: string, kopf: Record<string, string>) => Promise<Response> {
  const d: TransformerDienste = { ...DIENSTE, ...e.dienste }
  return async (koerper, kopf) => {
    pruefeOhneGesperrteOptionen(koerper, e.pfad)
    const bytes = Buffer.from(koerper, 'utf8')
    if (bytes.length > TICKET_MAX_DATEI_BYTES) throw new Error(`Der Körper für ${e.pfad} ist größer als 2 GiB.`)
    const weg = await d.wegFuer(e.ort)
    let adresse: string
    let zugang: Record<string, string>
    if (weg.art === 'eigener-secretary') {
      adresse = weg.adresse
      zugang = getSecretaryAuthHeaders({ overrideApiKey: weg.schluessel })
    } else {
      const ticket = await d.ticketHolen(weg.ort, { auftrag: e.auftrag, pfad: e.pfad, dateiGroesse: bytes.length })
      adresse = ticket.adresse
      zugang = { [TICKET_KOPF]: ticket.ticket }
    }
    await e.beiWeg?.({ art: weg.art, adresse })
    // Zugang zuletzt: Der Aufrufer kann ihn nicht ueberschreiben.
    return fetch(secretaryAdresse(adresse, e.pfad), {
      method: 'POST',
      headers: { ...kopf, ...zugang, 'Content-Length': String(bytes.length) },
      body: bytes,
      ...(e.timeoutMs ? { signal: AbortSignal.timeout(e.timeoutMs) } : {}),
    })
  }
}
