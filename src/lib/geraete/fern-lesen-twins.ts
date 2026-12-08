/**
 * @fileoverview Lesende Fern-Aufrufe des Twin-Index (Welle H2).
 *
 * Twins (Transkript, Transformationen, Bild-Fragmente) einer Library, immer
 * die der gepruefen Library: Die Kennung der Library kommt aus der Pruefung,
 * nicht aus den Argumenten. Schreiben steht in `fern-schreiben-twins.ts` (H3).
 */
import 'server-only'
import type { ArtifactKey } from '@/lib/shadow-twin/artifact-types'
import { shadowTwinSpeicher } from '@/lib/repositories/shadow-twin-repo'
import { FernArgumentFehler, objekt, text, textListe, textOderLeer } from './fern-argumente'
import { libraryAus, type FernEintrag, type FernKontext } from './fern-eintrag'

const ARTEN: ReadonlySet<string> = new Set(['transcript', 'transformation', 'canonical', 'raw'])

/** Artefakt-Schluessel mit bekannter Art (auch fuer die schreibenden Aufrufe, H3). */
export function artefaktSchluessel(roh: Record<string, unknown>): ArtifactKey {
  const kind = text(roh, 'kind')
  if (!ARTEN.has(kind)) throw new FernArgumentFehler(`Unbekannte Art eines Artefakts: ${JSON.stringify(kind)}`)
  return {
    sourceId: text(roh, 'sourceId'),
    kind: kind as ArtifactKey['kind'],
    targetLanguage: text(roh, 'targetLanguage'),
    templateName: textOderLeer(roh, 'templateName'),
  }
}

/** Lesen mit dem Speicher der Library; die Kennung kommt aus der Pruefung. */
function lesen<T>(lauf: (id: string, k: FernKontext) => Promise<T>): FernEintrag {
  return {
    recht: 'library-lesen',
    ausfuehren: async (k) => {
      const id = libraryAus(k).id
      return lauf(id, k)
    },
  }
}

export const FERN_LESEN_TWINS: Record<string, FernEintrag> = {
  'twins.lies': lesen(async (id, k) => (await shadowTwinSpeicher(id)).lies(id, text(k.argumente, 'sourceId'))),
  'twins.liesViele': lesen(async (id, k) => (await shadowTwinSpeicher(id)).liesViele(id, textListe(k.argumente, 'sourceIds'))),
  'twins.liesAlle': lesen(async (id) => (await shadowTwinSpeicher(id)).liesAlle(id)),
  'twins.liesMitTransformationen': lesen(async (id) => (await shadowTwinSpeicher(id)).liesMitTransformationen(id)),
  'twins.liesArtefaktMarkdown': lesen(async (id, k) => {
    const key = artefaktSchluessel(objekt(k.argumente, 'key'))
    return { markdown: await (await shadowTwinSpeicher(id)).liesArtefaktMarkdown(id, text(k.argumente, 'sourceId'), key) }
  }),
  'twins.findeFragment': lesen(async (id, k) => {
    const suche = objekt(k.argumente, 'suche')
    return (await shadowTwinSpeicher(id)).findeFragment(id, { name: text(suche, 'name'), hash: textOderLeer(suche, 'hash') })
  }),
  'twins.korrekturKandidaten': lesen(async (id) => (await shadowTwinSpeicher(id)).korrekturKandidaten(id)),
}
