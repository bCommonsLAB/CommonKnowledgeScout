/**
 * Ergaenzung der MongoDB-Attrappe fuer den Twin-Index (Welle P5). Wird nur
 * importiert (`import '../db/mongo-attrappe-p5'`) und haengt sich an
 * `AttrappenSammlung` an, ohne `mongo-attrappe.ts` zu aendern:
 *
 * - Updates `$unset` (Punkt-Pfade) und `$pull` (Bedingung je Element),
 * - `updateMany`,
 * - Filter `$gt` (in `find`),
 * - Projektion mit Punkt-Pfaden in `findOne` (nur Einschluss),
 * - Aggregation: regulaere Ausdruecke als Wert in `$match`, Einschluss
 *   `feld: 1` in `$project`, Stufe `$sort` und `.next()`.
 *
 * Was die Attrappe sonst nicht kennt, wirft weiter (siehe `mongo-attrappe.ts`).
 */
import { AttrappenSammlung, passt } from './mongo-attrappe'

type Doc = Record<string, unknown>
type Treffer = { acknowledged: boolean; matchedCount: number; modifiedCount: number; upsertedCount: number }

function entfernePfad(doc: Doc, pfad: string): void {
  const teile = pfad.split('.')
  let ziel: unknown = doc
  for (const teil of teile.slice(0, -1)) {
    if (ziel === null || typeof ziel !== 'object') return
    ziel = (ziel as Doc)[teil]
  }
  if (ziel !== null && typeof ziel === 'object') delete (ziel as Doc)[teile[teile.length - 1]]
}

const updateOne = AttrappenSammlung.prototype.updateOne
AttrappenSammlung.prototype.updateOne = async function (this: AttrappenSammlung, filter: Doc, update: Doc, optionen?: { upsert?: boolean }): Promise<Treffer> {
  const { $unset, $pull, ...rest } = update as { $unset?: Doc; $pull?: Doc }
  if (!$unset && !$pull) return updateOne.call(this, filter, update, optionen)
  const index = this.docs.findIndex((d) => passt(d, filter))
  if (index < 0) return { acknowledged: true, matchedCount: 0, modifiedCount: 0, upsertedCount: 0 }
  const doc = structuredClone(this.docs[index])
  for (const pfad of Object.keys($unset ?? {})) entfernePfad(doc, pfad)
  for (const [feld, bedingung] of Object.entries($pull ?? {})) {
    const liste = doc[feld]
    if (Array.isArray(liste)) doc[feld] = liste.filter((e) => !passt(e as Doc, bedingung as Doc))
  }
  this.docs[index] = doc
  if (Object.keys(rest).length > 0) await updateOne.call(this, { _id: doc._id }, rest)
  return { acknowledged: true, matchedCount: 1, modifiedCount: 1, upsertedCount: 0 }
}

Object.assign(AttrappenSammlung.prototype, {
  async updateMany(this: AttrappenSammlung, filter: Doc, update: Doc) {
    const ids = this.docs.filter((d) => passt(d, filter)).map((d) => d._id)
    let modifiedCount = 0
    for (const id of ids) modifiedCount += (await this.updateOne({ _id: id }, update)).modifiedCount
    return { acknowledged: true, matchedCount: ids.length, modifiedCount }
  },
})

/** Teilt `$gt` aus dem Filter ab; der Rest geht an die Attrappe. */
function ohneGt(filter: Doc): { rest: Doc; gt: Array<[string, unknown]> } {
  const rest: Doc = {}
  const gt: Array<[string, unknown]> = []
  for (const [feld, soll] of Object.entries(filter)) {
    if (soll !== null && typeof soll === 'object' && !Array.isArray(soll) && '$gt' in (soll as Doc)) {
      const { $gt, ...uebrig } = soll as Doc
      gt.push([feld, $gt])
      if (Object.keys(uebrig).length > 0) rest[feld] = uebrig
    } else rest[feld] = soll
  }
  return { rest, gt }
}

const find = AttrappenSammlung.prototype.find
AttrappenSammlung.prototype.find = function (this: AttrappenSammlung, filter: Doc = {}, optionen?: { projection?: Record<string, 0 | 1> }) {
  const { rest, gt } = ohneGt(filter)
  if (gt.length === 0) return find.call(this, filter, optionen)
  const docs = this.docs.filter((d) => gt.every(([feld, wert]) => (d[feld] as string) > (wert as string)))
  return find.call({ docs } as AttrappenSammlung, rest, optionen)
}

const findOne = AttrappenSammlung.prototype.findOne
AttrappenSammlung.prototype.findOne = async function (this: AttrappenSammlung, filter: Doc, optionen?: { projection?: Record<string, 0 | 1> }) {
  const projektion = optionen?.projection
  const pfade = Object.keys(projektion ?? {}).filter((p) => p.includes('.'))
  if (pfade.length === 0) return findOne.call(this, filter, optionen)
  const doc = await findOne.call(this, filter)
  if (!doc) return null
  const kopie: Doc = {}
  for (const pfad of pfade) {
    const teile = pfad.split('.')
    let quelle: unknown = doc
    for (const teil of teile) quelle = quelle !== null && typeof quelle === 'object' ? (quelle as Doc)[teil] : undefined
    if (quelle === undefined) continue
    let ziel = kopie
    for (const teil of teile.slice(0, -1)) ziel = (ziel[teil] ??= {}) as Doc
    ziel[teile[teile.length - 1]] = quelle
  }
  return kopie
}

/** Regulaere Ausdruecke als Wert werden zu `{ $regex }`, das die Attrappe kennt. */
function mitRegex(filter: unknown): unknown {
  if (filter instanceof RegExp) return { $regex: filter }
  if (Array.isArray(filter)) return filter.map(mitRegex)
  if (filter === null || typeof filter !== 'object') return filter
  return Object.fromEntries(Object.entries(filter as Doc).map(([k, v]) => [k, mitRegex(v)]))
}

/** `$match` mit regulaeren Ausdruecken; `$project` mit Einschluss `feld: 1` (wird `'$feld'`). */
function umschreiben(stufe: Doc): Doc {
  if ('$match' in stufe) return { $match: mitRegex(stufe.$match) }
  if (!('$project' in stufe)) return stufe
  const felder = Object.entries(stufe.$project as Doc).map(([f, w]) => [f, f !== '_id' && w === 1 ? `$${f}` : w])
  return { $project: Object.fromEntries(felder) }
}

/** `$sort` wie MongoDB: fehlende Werte zuerst. */
function sortiere(docs: Doc[], nach: Record<string, number>): Doc[] {
  return [...docs].sort((a, b) => {
    for (const [feld, richtung] of Object.entries(nach)) {
      const x = a[feld] as string | undefined
      const y = b[feld] as string | undefined
      if (x !== y) return (x === undefined ? -1 : y === undefined ? 1 : x < y ? -1 : 1) * richtung
    }
    return 0
  })
}

const aggregate = AttrappenSammlung.prototype.aggregate
AttrappenSammlung.prototype.aggregate = function (this: AttrappenSammlung, pipeline: Doc[]) {
  const stufen = pipeline.map(umschreiben)
  const toArray = async () => {
    let docs = this.docs
    let block: Doc[] = []
    for (const stufe of stufen) {
      if (!('$sort' in stufe)) { block.push(stufe); continue }
      docs = sortiere(await aggregate.call({ docs } as AttrappenSammlung, block).toArray(), stufe.$sort as Record<string, number>)
      block = []
    }
    return aggregate.call({ docs } as AttrappenSammlung, block).toArray()
  }
  return { toArray, next: async () => (await toArray())[0] ?? null }
}
