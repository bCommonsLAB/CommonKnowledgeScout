/**
 * @fileoverview Dritte Umsetzung der Domaene `queries`: ueber die Web-Instanz (Welle H2).
 *
 * Lesbar ist der Fragenverlauf der Person: einzelne Fragen (`fragen.lesen`,
 * mit der Themenuebersicht anderer, wie die Web-Instanz sie freigibt) und
 * die juengsten je Chat oder Library (`fragen.juengste`). Fragen stellen
 * (Log anlegen, Cache) kommt mit H3/H4; Verwaltung und Auswertung (Gruppen,
 * Verbrauch, Verwerfen) bleiben an der Web-Instanz.
 */
import 'server-only'
import type { QueryLog } from '@/types/query-log'
import type { WebInstanzOrt } from '@/lib/db/umsetzung'
import { alsListe, alsObjektOderNull, fernLesen, nurAnDerWebInstanz, schreibenKommtMitH3 } from '@/lib/verbindung/fern-lesen'
import type { FragenSpeicher } from './queries-speicher'

export function webFragen(ort: WebInstanzOrt): FragenSpeicher {
  return {
    anlegen: async () => schreibenKommtMitH3('Frage stellen'),
    schrittAnhaengen: async () => schreibenKommtMitH3('Frage stellen'),
    teilweiseAendern: async () => schreibenKommtMitH3('Frage ändern'),
    async lesen(libraryId, queryId) {
      if (libraryId !== ort.libraryId) throw new Error(`Frage der Library ${libraryId} über den Ort von ${ort.libraryId} gelesen.`)
      return alsObjektOderNull<QueryLog>(await fernLesen(ort, 'fragen.lesen', { queryId }), 'fragen.lesen')
    },
    async juengste(_besitz, wo, limit) {
      if ('libraryId' in wo && wo.libraryId !== ort.libraryId) {
        throw new Error(`Fragen der Library ${wo.libraryId} über den Ort von ${ort.libraryId} gelesen.`)
      }
      const chatId = 'chatId' in wo ? wo.chatId : undefined
      return alsListe<QueryLog>(await fernLesen(ort, 'fragen.juengste', { chatId, limit }), 'fragen.juengste')
    },
    loeschen: async () => schreibenKommtMitH3('Frage löschen'),
    cacheTreffer: async () => schreibenKommtMitH3('Frage stellen'),
    fragenSeit: async () => nurAnDerWebInstanz('Häufige Fragen'),
    verbrauchZeilen: async () => nurAnDerWebInstanz('Verbrauch'),
    gruppen: async () => nurAnDerWebInstanz('Fragen-Verwaltung'),
    gueltigeAntworten: async () => nurAnDerWebInstanz('Fragen-Verwaltung'),
    verwerfen: async () => schreibenKommtMitH3('Antworten verwerfen'),
    eintragOhneErsteller: async () => nurAnDerWebInstanz('Fragen-Verwaltung'),
  }
}
