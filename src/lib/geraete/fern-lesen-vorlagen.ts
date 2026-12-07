/**
 * @fileoverview Lesende Fern-Aufrufe fuer Vorlagen und Sprachmodelle (Welle H2).
 *
 * Vorlagen nur der gepruefen Library: Die Grenze setzt die Web-Instanz, nicht
 * das Geraet. Sprachmodelle sind an der Web-Instanz fuer alle gleich; das
 * Geraet fragt sie im Rahmen einer Library, deren Leserecht geprueft wird,
 * und sieht nur die aktiven (die Verwaltung bleibt an der Web-Instanz).
 */
import 'server-only'
import { llmModelleSpeicher } from '@/lib/db/llm-models-repo'
import { templateSpeicher } from '@/lib/repositories/template-repo'
import type { TemplateDocKind } from '@/lib/templates/template-types'
import { FernArgumentFehler, text, textOderLeer } from './fern-argumente'
import { libraryAus, type FernEintrag } from './fern-eintrag'

const ARTEN: ReadonlySet<string> = new Set<TemplateDocKind>(['schema', 'wizard'])

function art(roh: string | undefined): TemplateDocKind | undefined {
  if (roh === undefined) return undefined
  if (!ARTEN.has(roh)) throw new FernArgumentFehler(`Unbekannte Art einer Vorlage: ${JSON.stringify(roh)}`)
  return roh as TemplateDocKind
}

export const FERN_LESEN_VORLAGEN: Record<string, FernEintrag> = {
  'vorlagen.liste': {
    recht: 'library-lesen',
    ausfuehren: async (k) => {
      const id = libraryAus(k).id
      return (await templateSpeicher(id)).liste({ libraryId: id, kind: art(textOderLeer(k.argumente, 'kind')) })
    },
  },
  'vorlagen.finde': {
    recht: 'library-lesen',
    ausfuehren: async (k) => {
      const id = libraryAus(k).id
      return (await templateSpeicher(id)).finde(text(k.argumente, 'id'), id)
    },
  },
  'modelle.aktive': {
    recht: 'library-lesen',
    ausfuehren: async () => (await llmModelleSpeicher()).listeAktive(),
  },
  'modelle.aktiv': {
    recht: 'library-lesen',
    ausfuehren: async (k) => (await llmModelleSpeicher()).findeAktiv(text(k.argumente, 'id')),
  },
}
