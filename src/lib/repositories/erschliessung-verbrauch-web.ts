/**
 * @fileoverview Dritte Umsetzung des Erschliessungs-Verbrauchs: ueber die Web-Instanz (Welle H3).
 *
 * Ein Helfer, der fuer eine verbundene Library arbeitet, haengt gemessene
 * Aufrufe an den Verbrauch ihrer Web-Instanz (`verbrauch.haengeAufrufAn`,
 * Recht `library-mitgestalten`). Lesen, Auswerten und Hochrechnen bleiben an
 * der Web-Instanz: Dort liegt der Verbrauch aller Helfer zusammen.
 */
import 'server-only'
import type { WebInstanzOrt } from '@/lib/db/umsetzung'
import { alsErledigt, fernSchreiben, nurAnDerWebInstanz, WebInstanzFehler } from '@/lib/verbindung/fern-lesen'
import type { ErschliessungVerbrauchSpeicher } from './erschliessung-verbrauch-speicher'

export function webErschliessungVerbrauch(ort: WebInstanzOrt): ErschliessungVerbrauchSpeicher {
  return {
    async haengeAufrufAn(schluessel, aufruf) {
      if (schluessel.libraryId !== ort.libraryId) {
        throw new Error(`Verbrauch der Library ${schluessel.libraryId} über den Ort von ${ort.libraryId} geschrieben.`)
      }
      const { jobId, schritt, sourceItemId } = schluessel
      const roh = await fernSchreiben(ort, 'verbrauch.haengeAufrufAn', { jobId, schritt, sourceItemId, aufruf })
      alsErledigt(roh, 'verbrauch.haengeAufrufAn')
      const ergebnis = (roh as { ergebnis?: unknown }).ergebnis
      if (ergebnis !== 'gespeichert' && ergebnis !== 'schon_vorhanden') {
        throw new WebInstanzFehler('fehler', 'Antwort der Web-Instanz auf „verbrauch.haengeAufrufAn“ nennt kein Ergebnis.')
      }
      return ergebnis
    },
    ersetzeAufrufe: async () => nurAnDerWebInstanz('Verbrauch korrigieren'),
    lese: async () => nurAnDerWebInstanz('Verbrauch lesen'),
    leseFuerAuswertung: async () => nurAnDerWebInstanz('Verbrauch auswerten'),
    leseProzessIds: async () => nurAnDerWebInstanz('Verbrauch hochrechnen'),
    leseGemessene: async () => nurAnDerWebInstanz('Verbrauch hochrechnen'),
    leseHochrechnungen: async () => nurAnDerWebInstanz('Verbrauch hochrechnen'),
    ersetzeHochrechnung: async () => nurAnDerWebInstanz('Verbrauch hochrechnen'),
  }
}
