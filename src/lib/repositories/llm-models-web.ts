/**
 * @fileoverview Dritte Umsetzung der Domaene `llm_models`: ueber die Web-Instanz (Welle H2).
 *
 * Fuer eine verbundene Library gelten die Sprachmodelle ihrer Web-Instanz.
 * Lesbar sind die aktiven; die Verwaltung (alle Eintraege, Aendern) bleibt
 * an der Web-Instanz und wirft hier.
 */
import 'server-only'
import type { LlmModel } from '@/lib/db/llm-models-repo'
import type { WebInstanzOrt } from '@/lib/db/umsetzung'
import { alsListe, alsObjektOderNull, fernLesen, nurAnDerWebInstanz, schreibenKommtMitH3 } from '@/lib/verbindung/fern-lesen'
import type { LlmModelleSpeicher } from './llm-models-speicher'

export function webLlmModelle(ort: WebInstanzOrt): LlmModelleSpeicher {
  return {
    listeAktive: async () => alsListe<LlmModel>(await fernLesen(ort, 'modelle.aktive'), 'modelle.aktive'),
    findeAktiv: async (id) => alsObjektOderNull<LlmModel>(await fernLesen(ort, 'modelle.aktiv', { id }), 'modelle.aktiv'),
    listeAlle: async () => nurAnDerWebInstanz('Verwaltung der Sprachmodelle'),
    finde: async () => nurAnDerWebInstanz('Verwaltung der Sprachmodelle'),
    legeAn: async () => schreibenKommtMitH3('Sprachmodell anlegen'),
    aendere: async () => schreibenKommtMitH3('Sprachmodell ändern'),
    setzeReihenfolge: async () => schreibenKommtMitH3('Reihenfolge der Sprachmodelle'),
    loesche: async () => schreibenKommtMitH3('Sprachmodell löschen'),
  }
}
