/**
 * @fileoverview Dritte Umsetzung der Domaene `queries`: ueber die Web-Instanz (Wellen H2, H3).
 *
 * Lesbar ist der Fragenverlauf der Person: einzelne Fragen (`fragen.lesen`,
 * mit der Themenuebersicht anderer, wie die Web-Instanz sie freigibt) und
 * die juengsten je Chat oder Library (`fragen.juengste`).
 *
 * Welle H3: Eine Frage ablegen, Schritte anhaengen, Felder aendern, loeschen
 * und den Cache fragen geht an `fragen.*` mit dem Recht `library-eigenes`;
 * die Web-Instanz aendert nur Fragen der Person. Die Kennung der Person und
 * eine Sitzung gehen nicht ueber die Leitung. Ein Feld mit MongoDB-Form
 * (Schluessel mit `$`) lehnt die Web-Instanz ab, statt es zu speichern.
 *
 * Verwaltung und Auswertung (Gruppen, Verbrauch, Verwerfen, beliebte Fragen)
 * bleiben an der Web-Instanz.
 */
import 'server-only'
import type { QueryLog } from '@/types/query-log'
import type { WebInstanzOrt } from '@/lib/db/umsetzung'
import { alsErledigt, alsListe, alsObjektOderNull, fernLesen, fernSchreiben, nurAnDerWebInstanz } from '@/lib/verbindung/fern-lesen'
import type { FragenSpeicher } from './queries-speicher'

function gleicheLibrary(ort: WebInstanzOrt, libraryId: string): void {
  if (libraryId !== ort.libraryId) throw new Error(`Frage der Library ${libraryId} über den Ort von ${ort.libraryId} gelesen.`)
}

export function webFragen(ort: WebInstanzOrt): FragenSpeicher {
  return {
    async anlegen(log) {
      gleicheLibrary(ort, log.libraryId)
      const ohnePerson: Partial<QueryLog> = { ...log }
      delete ohnePerson.userEmail
      delete ohnePerson.sessionId
      alsErledigt(await fernSchreiben(ort, 'fragen.anlegen', { log: ohnePerson }), 'fragen.anlegen')
    },
    async schrittAnhaengen(queryId, schritt) {
      alsErledigt(await fernSchreiben(ort, 'fragen.schrittAnhaengen', { queryId, schritt }), 'fragen.schrittAnhaengen')
    },
    async teilweiseAendern(queryId, felder) {
      alsErledigt(await fernSchreiben(ort, 'fragen.teilweiseAendern', { queryId, felder }), 'fragen.teilweiseAendern')
    },
    async lesen(libraryId, queryId) {
      gleicheLibrary(ort, libraryId)
      return alsObjektOderNull<QueryLog>(await fernLesen(ort, 'fragen.lesen', { queryId }), 'fragen.lesen')
    },
    async juengste(_besitz, wo, limit) {
      if ('libraryId' in wo) gleicheLibrary(ort, wo.libraryId)
      const chatId = 'chatId' in wo ? wo.chatId : undefined
      return alsListe<QueryLog>(await fernLesen(ort, 'fragen.juengste', { chatId, limit }), 'fragen.juengste')
    },
    async loeschen(queryId, bedingung) {
      if ('libraryId' in bedingung) gleicheLibrary(ort, bedingung.libraryId)
      const roh = await fernSchreiben(ort, 'fragen.loeschen', { queryId })
      alsErledigt(roh, 'fragen.loeschen')
      return (roh as { geloescht?: unknown }).geloescht === true
    },
    async cacheTreffer(cacheHash, libraryId) {
      gleicheLibrary(ort, libraryId)
      return alsObjektOderNull<QueryLog>(await fernLesen(ort, 'fragen.cacheTreffer', { cacheHash }), 'fragen.cacheTreffer')
    },
    fragenSeit: async () => nurAnDerWebInstanz('Häufige Fragen'),
    verbrauchZeilen: async () => nurAnDerWebInstanz('Verbrauch'),
    gruppen: async () => nurAnDerWebInstanz('Fragen-Verwaltung'),
    gueltigeAntworten: async () => nurAnDerWebInstanz('Fragen-Verwaltung'),
    verwerfen: async () => nurAnDerWebInstanz('Antworten verwerfen'),
    eintragOhneErsteller: async () => nurAnDerWebInstanz('Fragen-Verwaltung'),
    bezuege: async () => nurAnDerWebInstanz('Antworten zu einer Quelle suchen'),
    entfernenBisAufVerbrauch: async () => nurAnDerWebInstanz('Antworten löschen'),
  }
}
