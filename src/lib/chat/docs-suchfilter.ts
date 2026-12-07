/**
 * @fileoverview Freitextsuche ueber Titel und Facetten eines Meta-Dokuments.
 *
 * @description
 * Die Galerie-Route (`api/chat/[libraryId]/docs`) und die Bruecke
 * (`dokumente_auflisten`) suchen mit DEMSELBEN Filter — sonst findet der
 * Agent andere Dokumente als der Mensch im Browser (ADR 0007: ein Weg, keine
 * zweite Logik). Zahl-Facetten werden per `$toString` durchsuchbar, weil ein
 * Regex auf einem Number-Feld nie greift (Befund Massnahmen-Nummer).
 *
 * @module chat
 */

import { f, type IndexBedingung, type IndexFilter } from '@/lib/repositories/index-filter'
import type { FacetDef } from './dynamic-facets'

/**
 * Zweige fuer eine Teilstring-Suche (case-insensitiv), als Filter-Beschreibung
 * (Welle P6). MongoDB bekommt daraus `$or: [{ title: { $regex, $options: 'i' } }, …]`
 * und fuer Zahl-Facetten `$expr`/`$regexMatch` wie bisher.
 */
export function baueSuchFilter(
  defs: ReadonlyArray<Pick<FacetDef, 'metaKey' | 'type'>>,
  suche: string,
): IndexFilter[] {
  const muster = (feld: string): IndexBedingung => f.muster(feld, suche, true)
  const felder: IndexFilter[] = [
    [muster('title')],
    [muster('shortTitle')],
    [muster('docMetaJson.title')],
    [muster('docMetaJson.shortTitle')],
  ]
  for (const def of defs) {
    if (def.type === 'string' || def.type === 'string[]') {
      felder.push([muster(def.metaKey)])
      felder.push([muster(`docMetaJson.${def.metaKey}`)])
    } else if (def.type === 'number' || def.type === 'integer-range') {
      felder.push([f.musterAlsText(`docMetaJson.${def.metaKey}`, suche)])
    }
  }
  return felder
}
