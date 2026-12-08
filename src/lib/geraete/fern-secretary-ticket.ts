/**
 * @fileoverview Fern-Aufruf `secretary.ticket`: Ticket fuer den Secretary ausstellen (Welle T2).
 *
 * Recht `library-mitgestalten`: Ein Auftrag mit dem Secretary kostet die
 * Library Geld und schreibt spaeter Gemeinsames (Twins, Index). Wer im
 * Browser keinen Auftrag starten darf, bekommt auch ueber die Leitung kein
 * Ticket.
 *
 * Argumente (ohne `libraryId`, die prueft die Fern-Route):
 * - `auftrag`: Kennung des Auftrags in KnowledgeScout, `[A-Za-z0-9._:-]{1,200}`;
 * - `pfad`: eine Route aus `TICKET_ROUTEN`, sonst 400;
 * - `dateiGroesse`: ganze Bytes, 1 bis `TICKET_MAX_DATEI_BYTES`, sonst 400.
 *
 * Antwort: `{ ok, ticket, adresse, ablauf }` — nie der Schluessel. Hat die
 * Library keinen Secretary, antwortet die Route 400 mit Klartext.
 */
import 'server-only'
import { FernArgumentFehler, ganzzahl, text } from './fern-argumente'
import { libraryAus, type FernEintrag } from './fern-eintrag'
import { ticketFuerLibrary } from './secretary-ticket-ausstellen'
import { istTicketRoute, TICKET_AUFTRAG_MUSTER, TICKET_MAX_DATEI_BYTES, TICKET_ROUTEN } from './secretary-ticket-format'

const ERLAUBTE_ARGUMENTE = new Set(['auftrag', 'pfad', 'dateiGroesse'])

export const FERN_SECRETARY_TICKET: Record<string, FernEintrag> = {
  'secretary.ticket': {
    recht: 'library-mitgestalten',
    ausfuehren: async (k) => {
      const fremd = Object.keys(k.argumente).filter((name) => !ERLAUBTE_ARGUMENTE.has(name))
      if (fremd.length > 0) throw new FernArgumentFehler(`Unbekannte Argumente für „secretary.ticket“: ${fremd.join(', ')}`)
      const auftrag = text(k.argumente, 'auftrag')
      if (!TICKET_AUFTRAG_MUSTER.test(auftrag)) {
        throw new FernArgumentFehler('Argument „auftrag“ hat keine gültige Form ([A-Za-z0-9._:-], höchstens 200 Zeichen).')
      }
      const pfad = text(k.argumente, 'pfad')
      if (!istTicketRoute(pfad)) {
        throw new FernArgumentFehler(
          `Für die Route ${JSON.stringify(pfad)} gibt es kein Ticket. Erlaubt: ${Object.keys(TICKET_ROUTEN).join(', ')}.`,
        )
      }
      const dateiGroesse = ganzzahl(k.argumente, 'dateiGroesse', 1, TICKET_MAX_DATEI_BYTES)
      return ticketFuerLibrary(libraryAus(k), { auftrag, pfad, dateiGroesse }, k.person.kennung)
    },
  },
}
