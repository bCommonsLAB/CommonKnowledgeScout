/**
 * Ergaenzung der MongoDB-Attrappe fuer die Contract-Tests der Welle P3.
 *
 * Eingebunden mit einer Zeile in der Testdatei (`import '../db/mongo-attrappe-p3'`);
 * sie aendert dann die Sammlungen der Attrappe NUR in dieser Testdatei (vitest
 * laedt Module je Datei neu). Neu gegenueber `mongo-attrappe.ts`:
 * - Filter: `null` trifft fehlende Felder, `$and`, `$regex` als Text mit `$options`
 *   (`mongo-attrappe-p3-filter.ts`).
 * - `find`/`findOne` mit `sort`, `limit`, Projektion auf Punkt-Pfade; `updateMany`.
 * - `replaceOne`. Updates `$addToSet`, `$push` mit `$each`/`$position`.
 * - `insertOne` vergibt eine ObjectId wie der Treiber (`insertedId`).
 * - Aggregation mit `$sort`, `$group` (`$first`, `$sum`, `$ifNull`, `$size`),
 *   `$count`, auch als asynchroner Durchlauf (`for await`).
 * Was sie nicht kennt, wirft — wie die Basis.
 */
import { ObjectId } from 'mongodb'
import { AttrappenSammlung } from './mongo-attrappe'
import { aggregiereP3, passtP3, projiziereP3, vergleicheP3 } from './mongo-attrappe-p3-filter'

type Doc = Record<string, unknown>
type Filter = Record<string, unknown>
interface FindOptionen { projection?: Record<string, number>; sort?: Record<string, number>; limit?: number }

/** Private Teile der Basis, die hier mitbenutzt werden. */
interface Basis {
  docs: Doc[]
  anwenden(doc: Doc, update: Doc, eingefuegt: boolean, filter?: Filter): Doc
  einfuegen(doc: Doc): void
}

const HEX = /^[0-9a-f]{24}$/
/** Wie der Treiber: eine 24-stellige Hex-Kennung kommt als ObjectId heraus. */
function mitObjectId(doc: Doc): Doc {
  return typeof doc._id === 'string' && HEX.test(doc._id) ? { ...doc, _id: new ObjectId(doc._id) } : doc
}
function treffer(s: Basis, filter: Filter): Doc[] {
  return s.docs.filter((d) => passtP3(d, filter))
}

class CursorP3 {
  constructor(private docs: Doc[], private opt: FindOptionen = {}) {}
  project(p: Record<string, number>) { this.opt.projection = p; return this }
  sort(s: Record<string, number>) { this.opt.sort = s; return this }
  limit(n: number) { this.opt.limit = n; return this }
  async toArray(): Promise<Doc[]> {
    const sortiert = this.opt.sort ? [...this.docs].sort((a, b) => vergleicheP3(a, b, this.opt.sort!)) : this.docs
    const begrenzt = this.opt.limit ? sortiert.slice(0, this.opt.limit) : sortiert
    return begrenzt.map((d) => mitObjectId(projiziereP3(d, this.opt.projection)))
  }
}

const proto = AttrappenSammlung.prototype as unknown as Record<string, unknown>
const basisAnwenden = proto.anwenden as Basis['anwenden']
const basisUpdateOne = proto.updateOne as (this: Basis, f: Filter, u: Doc, o?: { upsert?: boolean }) => Promise<{ matchedCount: number }>
const basisFindOneAndUpdate = proto.findOneAndUpdate as (this: Basis, f: Filter, u: Doc) => Promise<Doc | null>

proto.anwenden = function (this: Basis, doc: Doc, update: Doc, eingefuegt: boolean, filter: Filter = {}): Doc {
  const { $addToSet, $push, ...rest } = update as { $addToSet?: Doc; $push?: Doc }
  const einfach: Doc = {}
  const neu = basisAnwenden.call(this, doc, rest, eingefuegt, filter)
  for (const [feld, wert] of Object.entries($push ?? {})) {
    const liste = [...((neu[feld] as unknown[]) ?? [])]
    if (wert && typeof wert === 'object' && '$each' in (wert as Doc)) {
      const { $each, $position } = wert as { $each: unknown[]; $position?: number }
      liste.splice($position ?? liste.length, 0, ...structuredClone($each))
      neu[feld] = liste
    } else einfach[feld] = wert
  }
  for (const [feld, wert] of Object.entries($addToSet ?? {})) {
    const liste = (neu[feld] as unknown[]) ?? []
    neu[feld] = liste.some((e) => JSON.stringify(e) === JSON.stringify(wert)) ? liste : [...liste, structuredClone(wert)]
  }
  return Object.keys(einfach).length > 0 ? basisAnwenden.call(this, neu, { $push: einfach }, false) : neu
}

proto.find = function (this: Basis, filter: Filter = {}, opt?: FindOptionen) {
  return new CursorP3(treffer(this, filter), { ...opt })
}
proto.findOne = async function (this: Basis, filter: Filter, opt?: FindOptionen) {
  const [doc] = await new CursorP3(treffer(this, filter), { ...opt, limit: 1 }).toArray()
  return doc ?? null
}
proto.countDocuments = async function (this: Basis, filter: Filter) {
  return treffer(this, filter).length
}
proto.insertOne = async function (this: Basis, doc: Doc) {
  const _id = doc._id ?? new ObjectId().toHexString()
  this.einfuegen({ ...doc, _id })
  return { acknowledged: true, insertedId: typeof _id === 'string' && HEX.test(_id) ? new ObjectId(_id) : _id }
}
proto.updateOne = async function (this: Basis, filter: Filter, update: Doc, opt?: { upsert?: boolean }) {
  const [doc] = treffer(this, filter)
  return basisUpdateOne.call(this, doc ? { _id: doc._id } : filter, update, doc ? undefined : opt)
}
proto.updateMany = async function (this: Basis, filter: Filter, update: Doc) {
  let modifiedCount = 0
  for (const doc of treffer(this, filter)) {
    const i = this.docs.indexOf(doc)
    const neu = this.anwenden(doc, update, false)
    if (JSON.stringify(neu) !== JSON.stringify(doc)) modifiedCount++
    this.docs[i] = neu
  }
  return { acknowledged: true, modifiedCount }
}
proto.findOneAndUpdate = async function (this: Basis, filter: Filter, update: Doc) {
  const [doc] = treffer(this, filter)
  if (!doc) return null
  const neu = await basisFindOneAndUpdate.call(this, { _id: doc._id }, update)
  return neu ? mitObjectId(neu) : null
}
proto.replaceOne = async function (this: Basis, filter: Filter, neu: Doc) {
  const [doc] = treffer(this, filter)
  if (doc) this.docs[this.docs.indexOf(doc)] = { ...structuredClone(neu), _id: doc._id }
  return { matchedCount: doc ? 1 : 0, modifiedCount: doc ? 1 : 0 }
}
proto.deleteOne = async function (this: Basis, filter: Filter) {
  const [doc] = treffer(this, filter)
  if (doc) this.docs.splice(this.docs.indexOf(doc), 1)
  return { deletedCount: doc ? 1 : 0 }
}
proto.deleteMany = async function (this: Basis, filter: Filter) {
  const weg = new Set(treffer(this, filter))
  this.docs = this.docs.filter((d) => !weg.has(d))
  return { deletedCount: weg.size }
}
proto.aggregate = function (this: Basis, pipeline: Doc[]) {
  const ergebnis = () => aggregiereP3(this.docs, pipeline)
  return {
    toArray: async () => ergebnis(),
    async *[Symbol.asyncIterator]() { yield* ergebnis() },
  }
}
