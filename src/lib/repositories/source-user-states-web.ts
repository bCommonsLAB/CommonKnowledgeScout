/**
 * @fileoverview Dritte Umsetzung der Domaene Sterne: ueber die Web-Instanz (Wellen H2, H3).
 *
 * Eigene Sterne sind die der Person des Geraete-Schluessels; die Web-Instanz
 * kennzeichnet sie, das Geraet setzt seine Person ein (`fern-daten.ts`).
 * Setzen und entfernen (H3) prueft die Web-Instanz mit dem Recht
 * `library-mitgestalten`; ohne es kommt „kein-zugriff“ mit Klartext zurueck.
 *
 * Den Anzeigenamen schickt das Geraet nicht: Die Web-Instanz nimmt keinen
 * Namen vom Geraet (`fern-schreiben-sterne.ts`). `anzeigenameNachziehen`
 * tut darum hier bewusst nichts — der Name an der Web-Instanz bleibt, wie er
 * dort steht, und kein lokaler Name ueberschreibt ihn.
 */
import 'server-only'
import type { SourceUserStateValue } from '@/types/source-user-state'
import type { WebInstanzOrt } from '@/lib/db/umsetzung'
import { alsErledigt, alsListe, fernLesen, fernSchreiben, nurAnDerWebInstanz } from '@/lib/verbindung/fern-lesen'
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
    async zustandSetzen(libraryId, fileId, _userEmail, state) {
      gleicheLibrary(ort, libraryId)
      alsErledigt(await fernSchreiben(ort, 'sterne.setzen', { fileId, state }), 'sterne.setzen')
    },
    async zustandLoeschen(libraryId, fileId) {
      gleicheLibrary(ort, libraryId)
      alsErledigt(await fernSchreiben(ort, 'sterne.loeschen', { fileId }), 'sterne.loeschen')
    },
    async anzeigenameNachziehen(libraryId) {
      // Bewusst ohne Wirkung: siehe Kopf der Datei.
      gleicheLibrary(ort, libraryId)
    },
    async sterneJeQuelle(libraryId, fileIds) {
      gleicheLibrary(ort, libraryId)
      return alsListe<SternZeile>(await fernLesen(ort, 'sterne.jeQuelle', { fileIds }), 'sterne.jeQuelle')
    },
    async quellenMitMindestSternen(libraryId, k) {
      gleicheLibrary(ort, libraryId)
      return alsListe<string>(await fernLesen(ort, 'sterne.mitMindestens', { k }), 'sterne.mitMindestens')
    },
    anzahlZuQuellen: async () => nurAnDerWebInstanz('Sterne einer Quelle entfernen'),
    loescheZuQuellen: async () => nurAnDerWebInstanz('Sterne einer Quelle entfernen'),
  }
}
