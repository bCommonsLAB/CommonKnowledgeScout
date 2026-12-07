/**
 * @fileoverview Schreibende Fern-Aufrufe der Domaene Sterne (Welle H3).
 *
 * Sterne setzen und entfernen gilt fuer die Person des Schluessels in der
 * gepruefen Library, nur mit dem Recht `library-mitgestalten` (Besitzerin und
 * Co-Creators; ADR 0012: bewerten bleibt Mitgliedern vorbehalten).
 *
 * Den Anzeigenamen nimmt die Web-Instanz NICHT vom Geraet: Auf dem Geraet
 * heisst die Person lokal anders, und ein Name vom Geraet koennte jeden
 * Namen tragen. Ohne Namen zeigt die Galerie wie bei alten Eintraegen den
 * Anfang der Adresse; mit dem naechsten Stern im Browser zieht die
 * Web-Instanz ihren Namen nach.
 */
import 'server-only'
import { normalizeEmail } from '@/lib/auth/user-email'
import { sterneSpeicher } from '@/lib/repositories/source-user-states-repo'
import type { SourceUserStateValue } from '@/types/source-user-state'
import { FernArgumentFehler, text } from './fern-argumente'
import { libraryAus, type FernEintrag } from './fern-eintrag'

const ZUSTAENDE: ReadonlySet<string> = new Set(['favorite', 'not_important'])

function zustand(a: Record<string, unknown>): SourceUserStateValue {
  const w = a.state
  if (typeof w !== 'string' || !ZUSTAENDE.has(w)) throw new FernArgumentFehler(`Unbekannter Zustand: ${JSON.stringify(w)}`)
  return w as SourceUserStateValue
}

export const FERN_SCHREIBEN_STERNE: Record<string, FernEintrag> = {
  'sterne.setzen': {
    recht: 'library-mitgestalten',
    ausfuehren: async (k) => {
      const id = libraryAus(k).id
      const fileId = text(k.argumente, 'fileId')
      await (await sterneSpeicher(id)).zustandSetzen(id, fileId, normalizeEmail(k.person.userEmail), zustand(k.argumente), new Date())
      return { ok: true }
    },
  },
  'sterne.loeschen': {
    recht: 'library-mitgestalten',
    ausfuehren: async (k) => {
      const id = libraryAus(k).id
      await (await sterneSpeicher(id)).zustandLoeschen(id, text(k.argumente, 'fileId'), normalizeEmail(k.person.userEmail))
      return { ok: true }
    },
  },
}
