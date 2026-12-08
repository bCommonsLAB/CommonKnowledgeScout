/**
 * @fileoverview Filter-Beschreibung → MongoDB-Filterobjekt (Welle P6).
 *
 * Ergibt dasselbe Objekt, das Routen, Retriever und Repos bis P6 selbst
 * gebaut haben (Belege: `tests/unit/repositories/index-filter-mongo.test.ts`):
 * „gleich" ist ein direkter Wert, die uebrigen Arten sind Operatoren, `oder`
 * wird `$or`, `und` haengt an `$and` an. Zwei Bedingungen an einem Feld
 * werden zu einem Operator-Objekt zusammengefuehrt (`{ $in, $gt }`); was sich
 * nicht zusammenfuehren laesst, ist ein Fehler statt eines stillen
 * Ueberschreibens.
 */

import 'server-only'
import type { IndexBedingung, IndexFilter } from './index-filter'

type MongoFilter = Record<string, unknown>

function istOperatorObjekt(wert: unknown): wert is Record<string, unknown> {
  return (
    typeof wert === 'object' && wert !== null && !Array.isArray(wert) &&
    Object.keys(wert).length > 0 && Object.keys(wert).every((k) => k.startsWith('$'))
  )
}

function eintrag(b: IndexBedingung): [string, unknown] {
  switch (b.art) {
    case 'gleich': return [b.feld, b.wert]
    case 'ungleich': return [b.feld, { $ne: b.wert }]
    case 'einer': return [b.feld, { $in: b.werte }]
    case 'keiner': return [b.feld, { $nin: b.werte }]
    case 'vorhanden': return [b.feld, { $exists: b.ja }]
    case 'groesser': return [b.feld, { $gt: b.wert }]
    case 'istListe': return [b.feld, { $type: 'array' }]
    case 'muster': return [b.feld, b.ohneGross ? { $regex: b.muster, $options: 'i' } : { $regex: b.muster }]
    case 'musterAlsText':
      return ['$expr', {
        $regexMatch: { input: { $toString: { $ifNull: [`$${b.feld}`, ''] } }, regex: b.muster, options: 'i' },
      }]
    case 'oder': return ['$or', b.zweige.map(inMongoFilter)]
    case 'und': return ['$and', b.teile.map(inMongoFilter)]
    default: {
      const unbekannt: never = b
      throw new Error(`Unbekannte Filter-Bedingung: ${JSON.stringify(unbekannt)}`)
    }
  }
}

/** Uebersetzt die Beschreibung in das MongoDB-Filterobjekt; leer = `{}`. */
export function inMongoFilter(filter: IndexFilter): MongoFilter {
  const ziel: MongoFilter = {}
  for (const b of filter) {
    const [schluessel, wert] = eintrag(b)
    if (!(schluessel in ziel)) {
      ziel[schluessel] = wert
      continue
    }
    const vorhanden = ziel[schluessel]
    if (schluessel === '$and' && Array.isArray(vorhanden) && Array.isArray(wert)) {
      ziel.$and = [...vorhanden, ...wert]
    } else if (istOperatorObjekt(vorhanden) && istOperatorObjekt(wert) && !Object.keys(wert).some((k) => k in vorhanden)) {
      ziel[schluessel] = { ...vorhanden, ...wert }
    } else {
      throw new Error(`Filter: "${schluessel}" ist doppelt bedingt und laesst sich nicht zusammenfuehren`)
    }
  }
  return ziel
}

/** Je Feld der Auswahl `{ $in: werte }` (Facetten-Auswahl der Galerie). */
export function auswahlInMongo(auswahl: Record<string, unknown[]>): MongoFilter {
  return Object.fromEntries(Object.entries(auswahl).map(([feld, werte]) => [feld, { $in: werte }]))
}
