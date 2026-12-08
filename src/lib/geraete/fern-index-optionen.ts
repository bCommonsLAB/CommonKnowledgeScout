/**
 * @fileoverview Optionen der Galerie-Abfragen eines Geraets uebernehmen (Welle H2).
 *
 * Jede Option einzeln, mit Typ und Grenzen wie in der Galerie-Route; eine
 * unbekannte Option faellt nicht still weg, sondern ist ein Fehler. Person
 * und Sichtbarkeit der Sternzahl setzt die Web-Instanz selbst.
 */
import 'server-only'
import type { findDocs, findDocsGrouped } from '@/lib/repositories/vector-repo'
import type { Library } from '@/types/library'
import { FELD_MUSTER, FernArgumentFehler, ganzzahl, objekt } from './fern-argumente'
import type { FernPerson } from './fern-eintrag'

type GalerieOptionen = NonNullable<Parameters<typeof findDocs>[2]>
type GruppenOptionen = Parameters<typeof findDocsGrouped>[2]

const GALERIE = new Set(['locale', 'fallbackLocale', 'limit', 'skip', 'sort', 'columnSort'])
const GRUPPEN = new Set(['locale', 'fallbackLocale', 'groupBy', 'groupOffset', 'groupsLimit', 'sortWithinGroup'])
const QUELLEN = new Set(['top', 'meta', 'favorites'])

function nurBekannte(o: Record<string, unknown>, erlaubt: Set<string>): void {
  const fremd = Object.keys(o).filter((k) => !erlaubt.has(k) && o[k] !== undefined)
  if (fremd.length > 0) throw new FernArgumentFehler(`Unbekannte Optionen: ${fremd.join(', ')}`)
}

function sprache(o: Record<string, unknown>, name: string): string | undefined {
  const w = o[name]
  if (w === undefined) return undefined
  if (typeof w !== 'string' || !/^[a-z]{2,3}(-[A-Za-z]{2,4})?$/.test(w)) throw new FernArgumentFehler(`Option „${name}“ ist keine Sprache.`)
  return w
}

function sortierung(o: Record<string, unknown>, name: string): Record<string, 1 | -1> | undefined {
  if (o[name] === undefined) return undefined
  const roh = objekt(o, name)
  for (const [feld, r] of Object.entries(roh)) {
    if (!FELD_MUSTER.test(feld) || (r !== 1 && r !== -1)) throw new FernArgumentFehler(`Sortierung „${feld}“ ist unzulässig.`)
  }
  return roh as Record<string, 1 | -1>
}

function spaltenSortierung(o: Record<string, unknown>): GalerieOptionen['columnSort'] {
  if (o.columnSort === undefined) return undefined
  const s = objekt(o, 'columnSort')
  if (typeof s.field !== 'string' || !FELD_MUSTER.test(s.field) || (s.dir !== 1 && s.dir !== -1)
    || typeof s.numeric !== 'boolean' || typeof s.source !== 'string' || !QUELLEN.has(s.source)) {
    throw new FernArgumentFehler('Spalten-Sortierung ist unzulässig.')
  }
  return { field: s.field, dir: s.dir, numeric: s.numeric, source: s.source as 'top' | 'meta' | 'favorites' }
}

function sterne(person: FernPerson, library: Library) {
  return { userEmail: person.userEmail, starCountsPublic: library.config?.publicPublishing?.starCountsPublic === true }
}

export function pruefeGalerieOptionen(a: Record<string, unknown>, person: FernPerson, library: Library): GalerieOptionen {
  const o = objekt(a, 'options')
  nurBekannte(o, GALERIE)
  return {
    locale: sprache(o, 'locale'),
    fallbackLocale: sprache(o, 'fallbackLocale'),
    limit: o.limit === undefined ? undefined : ganzzahl(o, 'limit', 1, 500),
    skip: o.skip === undefined ? undefined : ganzzahl(o, 'skip', 0, 1_000_000),
    sort: sortierung(o, 'sort'),
    columnSort: spaltenSortierung(o),
    ...sterne(person, library),
  }
}

export function pruefeGruppenOptionen(a: Record<string, unknown>, person: FernPerson, library: Library): GruppenOptionen {
  const o = objekt(a, 'options')
  nurBekannte(o, GRUPPEN)
  if (typeof o.groupBy !== 'string' || !FELD_MUSTER.test(o.groupBy)) throw new FernArgumentFehler('Option „groupBy“ ist unzulässig.')
  return {
    locale: sprache(o, 'locale'),
    fallbackLocale: sprache(o, 'fallbackLocale'),
    groupBy: o.groupBy,
    groupOffset: ganzzahl(o, 'groupOffset', 0, 1_000_000),
    groupsLimit: ganzzahl(o, 'groupsLimit', 1, 50),
    sortWithinGroup: sortierung(o, 'sortWithinGroup'),
    ...sterne(person, library),
  }
}
