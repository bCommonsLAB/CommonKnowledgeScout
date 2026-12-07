/**
 * @fileoverview Lesende Fern-Aufrufe des Index einer Library (Welle H2).
 *
 * Galerie (Liste, Gruppen, Facetten, Summen), Detail und Slug-Suche. Den
 * Index-Ort leitet die Web-Instanz aus IHRER Library ab (`indexOrtFuer`);
 * vom Geraet kommen nur die gepruefte Filter-Beschreibung und die Optionen, die hier
 * einzeln uebernommen werden. Sterne gelten fuer die Person des Schluessels,
 * ob ihre Zahl oeffentlich ist, sagt die Library der Web-Instanz (ADR 0012).
 */
import 'server-only'
import { indexOrtFuer } from '@/lib/repositories/index-ort'
import type { IndexAuswahl, IndexFilter } from '@/lib/repositories/index-filter'
import { countMetaDocs, findMetaDoc, findMetaDocBySlug, listMetaDocsForSlugScan } from '@/lib/repositories/index-meta-lesen'
import { aggregateFacets, distinctViewTypes, findDocs, findDocsGrouped, getByFileIds } from '@/lib/repositories/vector-repo'
import { aggregateDocFieldSums } from '@/lib/repositories/vector-repo-sums'
import { pruefeIndexFilter } from './fern-index-filter'
import { pruefeGalerieOptionen, pruefeGruppenOptionen } from './fern-index-optionen'
import { FELD_MUSTER, FernArgumentFehler, ganzzahl, liste, objekt, projektion, text, textListe } from './fern-argumente'
import { libraryAus, type FernEintrag, type FernKontext } from './fern-eintrag'
import type { IndexOrt } from '@/lib/repositories/index-ort'
import type { Library } from '@/types/library'

/** Filter-Beschreibung, Stueck fuer Stueck geprueft (Welle H3, `fern-index-filter.ts`). */
const filter = (a: Record<string, unknown>): IndexFilter => pruefeIndexFilter(a)

function feldname(wert: unknown, wo: string): string {
  if (typeof wert !== 'string' || !FELD_MUSTER.test(wert)) throw new FernArgumentFehler(`Unzulässiger Feldname in ${wo}: ${JSON.stringify(wert)}`)
  return wert
}

function facettenDefs(a: Record<string, unknown>): Array<{ metaKey: string; type: string; label?: string }> {
  return liste(a, 'defs').map((roh, i) => {
    const d = objekt({ d: roh }, 'd')
    return { metaKey: feldname(d.metaKey, `defs[${i}]`), type: text(d, 'type'), label: typeof d.label === 'string' ? d.label : undefined }
  })
}

function auswahl(a: Record<string, unknown>): IndexAuswahl {
  const roh = objekt(a, 'facetSelections')
  for (const feld of Object.keys(roh)) feldname(feld, 'facetSelections')
  return roh as IndexAuswahl
}

/** Lesen im Index der gepruefen Library. */
function lesen<T>(lauf: (ort: IndexOrt, k: FernKontext, library: Library) => Promise<T>): FernEintrag {
  return {
    recht: 'library-lesen',
    ausfuehren: async (k) => {
      const library = libraryAus(k)
      return lauf(indexOrtFuer(library), k, library)
    },
  }
}

export const FERN_LESEN_INDEX: Record<string, FernEintrag> = {
  'index.findDocs': lesen((ort, k, lib) => findDocs(ort, filter(k.argumente), pruefeGalerieOptionen(k.argumente, k.person, lib))),
  'index.findDocsGrouped': lesen((ort, k, lib) => findDocsGrouped(ort, filter(k.argumente), pruefeGruppenOptionen(k.argumente, k.person, lib))),
  'index.aggregateFacets': lesen((ort, k) => aggregateFacets(ort, filter(k.argumente), facettenDefs(k.argumente), auswahl(k.argumente))),
  'index.distinctViewTypes': lesen((ort) => distinctViewTypes(ort)),
  'index.feldSummen': lesen((ort, k) =>
    aggregateDocFieldSums(ort, filter(k.argumente), textListe(k.argumente, 'fields', 100).map((f, i) => feldname(f, `fields[${i}]`))),
  ),
  'index.countMetaDocs': lesen((ort) => countMetaDocs(ort)),
  'index.findMetaDoc': lesen((ort, k) => findMetaDoc(ort, text(k.argumente, 'fileId'), projektion(k.argumente, 'projection'))),
  'index.findMetaDocBySlug': lesen((ort, k) => findMetaDocBySlug(ort, text(k.argumente, 'slug'))),
  'index.listMetaDocsForSlugScan': lesen((ort, k) => listMetaDocsForSlugScan(ort, ganzzahl(k.argumente, 'limit', 1, 5000))),
  'index.getByFileIds': lesen(async (ort, k) => [...(await getByFileIds(ort, textListe(k.argumente, 'fileIds'))).entries()]),
}
