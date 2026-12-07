/**
 * Ergaenzung der MongoDB-Attrappe fuer den Index je Library (Welle P6).
 *
 * Einbinden NACH `mongo-attrappe-p3` und `mongo-attrappe-p5`:
 *
 *   import '../db/mongo-attrappe-p3'
 *   import '../db/mongo-attrappe-p5'
 *   import '../db/mongo-attrappe-p6'
 *
 * Neu gegenueber den frueheren Ergaenzungen:
 * - `bulkWrite` reicht `upsert: true` an `updateOne` weiter (Ingest der Abschnitte).
 * - Was `getVectorCollection` vor dem Schreiben prueft: `collectionName`, `db`
 *   und `listSearchIndexes()`, das einen fertigen Suchindex meldet. Die
 *   Attrappe legt keinen Atlas-Suchindex an; `$vectorSearch` kennt sie NICHT
 *   (die Aggregation wirft), Vektorsuche wird darum nur auf der SQL-Seite gegen
 *   feste Erwartungswerte geprueft.
 * - `find` mit Projektion auf Punkt-Pfade (Einschluss), wie es
 *   `listeIndexDokumente` nutzt.
 * - Filter (in `find` und `countDocuments`, auch innerhalb von `$or`/`$and`):
 *   `$type: 'array'`, `$gt` und `$expr` mit `$regexMatch` ueber
 *   `$toString`/`$ifNull` — die Formen, die `inMongoFilter` erzeugt.
 */
import { AttrappenSammlung } from './mongo-attrappe'
import { passtP3 } from './mongo-attrappe-p3-filter'

type Doc = Record<string, unknown>
type Filter = Record<string, unknown>
interface Schritt { updateOne: { filter: Filter; update: Doc; upsert?: boolean } }

Object.defineProperty(AttrappenSammlung.prototype, 'collectionName', { get: () => 'attrappe_index', configurable: true })
Object.defineProperty(AttrappenSammlung.prototype, 'db', { get: () => ({ databaseName: 'attrappe' }), configurable: true })

Object.assign(AttrappenSammlung.prototype, {
  listSearchIndexes() {
    return { toArray: async () => [{ name: 'vector_search_idx', status: 'READY', queryable: true }] }
  },
  async bulkWrite(this: AttrappenSammlung, schritte: Schritt[]) {
    let matchedCount = 0
    let upsertedCount = 0
    for (const { updateOne } of schritte) {
      const r = await this.updateOne(updateOne.filter, updateOne.update, { upsert: updateOne.upsert })
      matchedCount += r.matchedCount
      upsertedCount += r.upsertedCount
    }
    return { matchedCount, upsertedCount }
  },
})

/** Liest einen Punkt-Pfad; `undefined`, wenn er fehlt. */
function wertAm(doc: Doc, pfad: string): unknown {
  let wert: unknown = doc
  for (const teil of pfad.split('.')) wert = wert !== null && typeof wert === 'object' ? (wert as Doc)[teil] : undefined
  return wert
}

function setze(ziel: Doc, pfad: string, wert: unknown): void {
  const teile = pfad.split('.')
  let knoten = ziel
  for (const teil of teile.slice(0, -1)) knoten = (knoten[teil] ??= {}) as Doc
  knoten[teile[teile.length - 1]] = structuredClone(wert)
}

/** Einschluss mit Punkt-Pfaden: nur die genannten Pfade, `_id` ausser bei `_id: 0`. */
function projiziereMitPfaden(doc: Doc, projektion: Record<string, number>): Doc {
  const kopie: Doc = {}
  if (projektion._id !== 0 && doc._id !== undefined) kopie._id = doc._id
  for (const [pfad, an] of Object.entries(projektion)) {
    if (pfad === '_id' || an !== 1) continue
    const wert = wertAm(doc, pfad)
    if (wert !== undefined) setze(kopie, pfad, wert)
  }
  return kopie
}

/** Teilt `$type`/`$gt` vom Operator-Objekt ab; der Rest geht an die P3-Regeln. */
function feldPasstP6(doc: Doc, feld: string, soll: unknown): boolean {
  if (soll === null || typeof soll !== 'object' || Array.isArray(soll) || soll instanceof RegExp) return passtP3(doc, { [feld]: soll })
  const { $type, $gt, ...rest } = soll as { $type?: string; $gt?: string | number }
  const wert = wertAm(doc, feld)
  if ($type !== undefined && ($type !== 'array' || !Array.isArray(wert))) return false
  if ($gt !== undefined && !(wert !== undefined && wert !== null && (wert as string | number) > $gt)) return false
  return Object.keys(rest).length === 0 || passtP3(doc, { [feld]: rest })
}

interface RegexAusdruck { $regexMatch: { input: { $toString: { $ifNull: [string, string] } }; regex: string; options?: string } }

export function passtP6(doc: Doc, filter: Filter): boolean {
  return Object.entries(filter).every(([feld, soll]) => {
    if (feld === '$or') return (soll as Filter[]).some((f) => passtP6(doc, f))
    if (feld === '$and') return (soll as Filter[]).every((f) => passtP6(doc, f))
    if (feld === '$expr') {
      const { input, regex, options } = (soll as RegexAusdruck).$regexMatch
      const wert = wertAm(doc, input.$toString.$ifNull[0].slice(1)) ?? input.$toString.$ifNull[1]
      return new RegExp(regex, options ?? '').test(String(wert))
    }
    return feldPasstP6(doc, feld, soll)
  })
}

const find = AttrappenSammlung.prototype.find
AttrappenSammlung.prototype.find = function (this: AttrappenSammlung, filter: Filter = {}, optionen?: { projection?: Record<string, 0 | 1> }) {
  const projektion = optionen?.projection
  const mitPfaden = projektion && Object.entries(projektion).some(([p, an]) => p.includes('.') && an === 1)
  const docs = this.docs.filter((d) => passtP6(d, filter))
  const cursor = find.call({ docs } as AttrappenSammlung, {}, mitPfaden ? undefined : optionen)
  if (!mitPfaden) return cursor
  const toArray = cursor.toArray.bind(cursor)
  return Object.assign(cursor, {
    toArray: async () => (await toArray()).map((d: Doc) => projiziereMitPfaden(d, projektion)),
  })
}

AttrappenSammlung.prototype.countDocuments = async function (this: AttrappenSammlung, filter: Filter, optionen?: { limit?: number }) {
  const n = this.docs.filter((d) => passtP6(d, filter)).length
  return optionen?.limit ? Math.min(n, optionen.limit) : n
}
