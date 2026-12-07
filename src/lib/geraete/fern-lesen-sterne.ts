/**
 * @fileoverview Lesende Fern-Aufrufe der Domaene Sterne (Welle H2).
 *
 * Eigene Sterne gelten fuer die Person des Schluessels, nie fuer eine
 * Adresse vom Geraet. Die Stimmen aller an einer Quelle sieht ein Geraet so,
 * wie die Web-Instanz sie ihren Mitgliedern zeigt (ADR 0012).
 */
import 'server-only'
import { sterneSpeicher } from '@/lib/repositories/source-user-states-repo'
import { ganzzahl, textListe } from './fern-argumente'
import { libraryAus, type FernEintrag } from './fern-eintrag'

export const FERN_LESEN_STERNE: Record<string, FernEintrag> = {
  'sterne.eigene': {
    recht: 'library-lesen',
    ausfuehren: async (k) => {
      const id = libraryAus(k).id
      return (await sterneSpeicher(id)).eigeneZustaende(id, k.person.userEmail)
    },
  },
  'sterne.jeQuelle': {
    recht: 'library-lesen',
    ausfuehren: async (k) => {
      const id = libraryAus(k).id
      return (await sterneSpeicher(id)).sterneJeQuelle(id, textListe(k.argumente, 'fileIds'))
    },
  },
  'sterne.mitMindestens': {
    recht: 'library-lesen',
    ausfuehren: async (k) => {
      const id = libraryAus(k).id
      return (await sterneSpeicher(id)).quellenMitMindestSternen(id, ganzzahl(k.argumente, 'k', 1, 1_000_000))
    },
  },
}
