/**
 * Erzeugte Webseiten sind keine Quelle (Owner-Entscheid 22.11.2026).
 *
 * Eine Seite mit `detailViewType: website` (Startseite, Unterseiten) fasst
 * die Dokumente der Library zusammen. Als Beleg einer Antwort zitiert sie
 * sich selbst statt der Dokumente dahinter. Sie wird deshalb schon bei der
 * Suche ausgeschlossen — fuer ALLE Fragenden, auch Owner und Moderation —,
 * damit die Antwort sie gar nicht erst zitiert.
 *
 * Chunks tragen den Typ nicht. Der Ausschluss laeuft deshalb ueber die
 * `fileId`s der Webseiten: eine Lese-Abfrage je Frage, die Liste bleibt
 * klein (eine Library hat eine Handvoll Seiten, anders als Entwuerfe).
 *
 * Gilt fuer die Frage-Wege (Stream, einfache Route, Bruecke, Golden-Set),
 * nicht fuer Galerie oder Dokument-Abruf.
 */

import { f, type IndexBedingung, type IndexFilter } from '@/lib/repositories/index-filter'
import type { IndexOrt } from '@/lib/repositories/index-ort'
import { findWebsiteFileIds } from '@/lib/repositories/website-file-ids'

function nurTexte(werte: unknown[], woher: string): string[] {
  if (!werte.every((w): w is string => typeof w === 'string')) {
    throw new Error(`Webseiten-Ausschluss: fileId.${woher} ist keine Liste von Texten`)
  }
  return werte
}

/**
 * Nimmt die Webseiten aus der `fileId`-Bedingung eines Filters (rein, ohne
 * Datenbank). Ein vorhandener Einschluss („einer", „gleich") wird um die
 * Webseiten gekuerzt, ein vorhandener Ausschluss („keiner") erweitert, ohne
 * Bedingung kommt ein Ausschluss dazu. Jede andere Form wirft — kein stilles
 * Ueberschreiben (no-silent-fallbacks). Liefert einen neuen Filter.
 */
export function filterOhneWebseiten(filter: IndexFilter, webseiten: string[]): IndexFilter {
  if (webseiten.length === 0) return filter
  const raus = new Set(webseiten)
  const stellen = filter.flatMap((b, i) => ('feld' in b && b.feld === 'fileId' ? [i] : []))
  if (stellen.length === 0) return [...filter, f.keiner('fileId', webseiten)]
  if (stellen.length > 1) throw new Error('Webseiten-Ausschluss: mehrere fileId-Bedingungen')
  const alt = filter[stellen[0]]
  let neu: IndexBedingung
  if (alt.art === 'gleich' && typeof alt.wert === 'string') {
    neu = raus.has(alt.wert) ? f.einer('fileId', []) : alt
  } else if (alt.art === 'einer') {
    neu = f.einer('fileId', nurTexte(alt.werte, '$in').filter((id) => !raus.has(id)))
  } else if (alt.art === 'keiner') {
    neu = f.keiner('fileId', [...new Set([...nurTexte(alt.werte, '$nin'), ...webseiten])])
  } else {
    throw new Error(`Webseiten-Ausschluss: unbekannte Form des fileId-Filters (${JSON.stringify(alt)})`)
  }
  return filter.map((b, i) => (i === stellen[0] ? neu : b))
}

/**
 * Schliesst die erzeugten Webseiten der Library aus einem Chunk-/Summary-Filter
 * aus. Der Filter wird IN-PLACE veraendert und zurueckgegeben (wie
 * `applyDraftExclusionToChunkFilter`).
 */
export async function applyWebsiteExclusionToChunkFilter(filter: IndexFilter, ort: IndexOrt): Promise<IndexFilter> {
  const webseiten = await findWebsiteFileIds(ort)
  if (webseiten.length === 0) return filter
  const neu = filterOhneWebseiten(filter, webseiten)
  filter.splice(0, filter.length, ...neu)
  return filter
}
