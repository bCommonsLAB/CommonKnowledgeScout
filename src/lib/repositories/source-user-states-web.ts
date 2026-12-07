/**
 * @fileoverview Dritte Umsetzung der Domaene Sterne: ueber die Web-Instanz (Welle H2).
 *
 * Eigene Sterne sind die der Person des Geraete-Schluessels; die Web-Instanz
 * kennzeichnet sie, das Geraet setzt seine Person ein (`fern-daten.ts`).
 * Sterne setzen und loeschen kommt mit Welle H3.
 */
import 'server-only'
import type { SourceUserStateValue } from '@/types/source-user-state'
import type { WebInstanzOrt } from '@/lib/db/umsetzung'
import { alsListe, fernLesen, schreibenKommtMitH3 } from '@/lib/verbindung/fern-lesen'
import type { SternZeile, SterneSpeicher } from './source-user-states-speicher'

function gleicheLibrary(ort: WebInstanzOrt, libraryId: string): void {
  if (libraryId !== ort.libraryId) throw new Error(`Sterne der Library ${libraryId} über den Ort von ${ort.libraryId} gelesen.`)
}

export function webSterne(ort: WebInstanzOrt): SterneSpeicher {
  return {
    async eigeneZustaende(libraryId) {
      gleicheLibrary(ort, libraryId)
      return alsListe<{ fileId: string; state: SourceUserStateValue }>(await fernLesen(ort, 'sterne.eigene'), 'sterne.eigene')
    },
    zustandSetzen: async () => schreibenKommtMitH3('Stern setzen'),
    zustandLoeschen: async () => schreibenKommtMitH3('Stern entfernen'),
    anzeigenameNachziehen: async () => schreibenKommtMitH3('Anzeigename nachziehen'),
    async sterneJeQuelle(libraryId, fileIds) {
      gleicheLibrary(ort, libraryId)
      return alsListe<SternZeile>(await fernLesen(ort, 'sterne.jeQuelle', { fileIds }), 'sterne.jeQuelle')
    },
    async quellenMitMindestSternen(libraryId, k) {
      gleicheLibrary(ort, libraryId)
      return alsListe<string>(await fernLesen(ort, 'sterne.mitMindestens', { k }), 'sterne.mitMindestens')
    },
  }
}
