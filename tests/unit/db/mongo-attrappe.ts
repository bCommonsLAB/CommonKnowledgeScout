/**
 * MongoDB-Attrappe fuer die Contract-Tests der Repos (Welle P1).
 *
 * Bildet genau die Teile der Treiber-API nach, die die Mongo-Umsetzungen der
 * P1/P2-Domaenen nutzen: Filter mit Gleichheit (auch in Listen ueber Punkt-Pfade),
 * `$or`, `$exists`, `$ne`, `$in`, `$nin`, `$gte`, `$lt`, `$regex`; Updates mit
 * `$set` (auch Punkt-Pfade mit `$`), `$push`, `$pull`, `$setOnInsert` und Upsert;
 * eindeutige Indizes (Fehler mit `code: 11000`); Projektion, Sortierung, Limit;
 * Aggregation (`mongo-attrappe-stufen.ts`). Was sie nicht kennt, wirft — so
 * faellt eine neue Abfrage im Repo auf, statt still falsch zu laufen.
 */
import { aggregiere, setzePfad } from './mongo-attrappe-stufen'

type Doc = Record<string, unknown>
type Filter = Record<string, unknown>

function werte(doc: unknown, pfad: string[]): unknown[] {
  if (pfad.length === 0) return [doc]
  if (Array.isArray(doc)) return doc.flatMap((e) => werte(e, pfad))
  if (doc === null || typeof doc !== 'object') return []
  const [kopf, ...rest] = pfad
  const wert = (doc as Doc)[kopf]
  if (wert === undefined) return []
  if (rest.length === 0) return Array.isArray(wert) ? [wert, ...wert] : [wert]
  return werte(wert, rest)
}

const gleich = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
const vergleich = (a: unknown, b: unknown): number => (a instanceof Date && b instanceof Date ? a.getTime() - b.getTime() : a! < b! ? -1 : a! > b! ? 1 : 0)

function bedingung(vorhanden: unknown[], soll: unknown): boolean {
  if (soll === null || typeof soll !== 'object' || soll instanceof Date || Array.isArray(soll)) return vorhanden.some((v) => gleich(v, soll))
  return Object.entries(soll as Doc).every(([op, arg]) => {
    switch (op) {
      case '$exists': return (vorhanden.length > 0) === arg
      case '$ne': return !vorhanden.some((v) => gleich(v, arg))
      case '$in': return vorhanden.some((v) => (arg as unknown[]).some((a) => gleich(v, a)))
      // Wie MongoDB: `$nin` mit null schliesst auch fehlende Felder aus.
      case '$nin': return vorhanden.length === 0 ? !(arg as unknown[]).includes(null) : !vorhanden.some((v) => (arg as unknown[]).some((a) => gleich(v, a)))
      case '$regex': return vorhanden.some((v) => typeof v === 'string' && (arg as RegExp).test(v))
      case '$gte': return vorhanden.some((v) => vergleich(v, arg) >= 0)
      case '$gt': return vorhanden.some((v) => vergleich(v, arg) > 0)
      case '$lt': return vorhanden.some((v) => vergleich(v, arg) < 0)
      case '$elemMatch': return vorhanden.some((v) => v !== null && typeof v === 'object' && passt(v as Doc, arg as Filter))
      default: throw new Error(`Attrappe kennt den Operator ${op} nicht`)
    }
  })
}

export function passt(doc: Doc, filter: Filter): boolean {
  return Object.entries(filter).every(([feld, soll]) =>
    feld === '$or' ? (soll as Filter[]).some((f) => passt(doc, f)) : bedingung(werte(doc, feld.split('.')), soll),
  )
}

function projiziere(doc: Doc, projektion?: Record<string, 0 | 1>): Doc {
  if (!projektion) return structuredClone(doc)
  const einschluss = Object.entries(projektion).some(([f, v]) => f !== '_id' && v === 1)
  const kopie: Doc = {}
  for (const [feld, wert] of Object.entries(doc)) {
    const p = projektion[feld]
    const behalten = feld === '_id' ? p !== 0 : einschluss ? p === 1 : p !== 0
    if (behalten) kopie[feld] = structuredClone(wert)
  }
  return kopie
}

class Cursor {
  private sortierung: Array<[string, number]> = []
  private grenze = 0
  constructor(private docs: Doc[], private projektion?: Record<string, 0 | 1>) {}
  project(p: Record<string, 0 | 1>) { this.projektion = p; return this }
  sort(s: Record<string, number>) { this.sortierung = Object.entries(s); return this }
  limit(n: number) { this.grenze = n; return this }
  async toArray(): Promise<Doc[]> {
    const sortiert = [...this.docs].sort((a, b) => {
      for (const [feld, richtung] of this.sortierung) {
        const v = vergleich(a[feld], b[feld])
        if (v !== 0) return v * richtung
      }
      return 0
    })
    return (this.grenze > 0 ? sortiert.slice(0, this.grenze) : sortiert).map((d) => projiziere(d, this.projektion))
  }
}

export class AttrappenSammlung {
  docs: Doc[] = []
  private eindeutig: Array<{ felder: string[]; sparse: boolean }> = [{ felder: ['_id'], sparse: false }]

  async createIndex(spec: Record<string, number>, optionen?: { unique?: boolean; sparse?: boolean }) {
    if (optionen?.unique) this.eindeutig.push({ felder: Object.keys(spec), sparse: optionen.sparse === true })
    return 'index'
  }
  /** Wie MongoDB: Ein `sparse`-Index erfasst nur Dokumente, die alle seine Felder haben. */
  private pruefeEindeutig(neu: Doc, ohne?: Doc) {
    for (const { felder, sparse } of this.eindeutig) {
      if (sparse && felder.some((f) => neu[f] === undefined)) continue
      const konflikt = this.docs.some((d) => d !== ohne && felder.every((f) => gleich(d[f], neu[f])))
      if (konflikt) throw Object.assign(new Error(`E11000 duplicate key (${felder.join(', ')})`), { code: 11000 })
    }
  }
  private einfuegen(doc: Doc) {
    const neu = structuredClone(doc)
    if (neu._id === undefined) neu._id = `attrappe-${Math.random().toString(36).slice(2)}`
    this.pruefeEindeutig(neu)
    this.docs.push(neu)
  }
  find(filter: Filter = {}, optionen?: { projection?: Record<string, 0 | 1> }) {
    return new Cursor(this.docs.filter((d) => passt(d, filter)), optionen?.projection)
  }
  async findOne(filter: Filter, optionen?: { projection?: Record<string, 0 | 1> }) {
    const doc = this.docs.find((d) => passt(d, filter))
    return doc ? projiziere(doc, optionen?.projection) : null
  }
  async insertOne(doc: Doc) { this.einfuegen(doc); return { acknowledged: true } }
  async insertMany(docs: Doc[]) { for (const d of docs) this.einfuegen(d); return { insertedCount: docs.length } }
  async countDocuments(filter: Filter, optionen?: { limit?: number }) {
    const n = this.docs.filter((d) => passt(d, filter)).length
    return optionen?.limit ? Math.min(n, optionen.limit) : n
  }
  async distinct(feld: string, filter: Filter) {
    const alle = this.docs.filter((d) => passt(d, filter)).flatMap((d) => werte(d, feld.split('.')).filter((w) => !Array.isArray(w)))
    return alle.filter((w, i) => alle.findIndex((x) => gleich(x, w)) === i)
  }
  private anwenden(doc: Doc, update: Doc, eingefuegt: boolean, filter: Filter = {}): Doc {
    const neu = structuredClone(doc)
    for (const [op, felder] of Object.entries(update)) {
      for (const [feld, wert] of Object.entries(felder as Doc)) {
        if (op === '$set' && feld.includes('.')) setzePfad(neu, feld, wert, filter, passt)
        else if (op === '$set' || (op === '$setOnInsert' && eingefuegt)) neu[feld] = structuredClone(wert)
        else if (op === '$unset' && !feld.includes('.')) delete neu[feld]
        else if (op === '$push' && feld.includes('.')) {
          const alt = feld.split('.').reduce<unknown>((o, k) => (o as Doc | undefined)?.[k], neu)
          setzePfad(neu, feld, [...((alt as unknown[]) ?? []), structuredClone(wert)], filter, passt)
        } else if (op === '$push') neu[feld] = [...((neu[feld] as unknown[]) ?? []), ...(wert !== null && typeof wert === 'object' && '$each' in wert ? structuredClone(wert.$each as unknown[]) : [structuredClone(wert)])]
        else if (op === '$pull') neu[feld] = ((neu[feld] as Doc[] | undefined) ?? []).filter((e) => !passt(e, wert as Filter))
        else if (op !== '$setOnInsert') throw new Error(`Attrappe kennt das Update ${op} nicht`)
      }
    }
    return neu
  }
  async updateOne(filter: Filter, update: Doc, optionen?: { upsert?: boolean }) {
    const index = this.docs.findIndex((d) => passt(d, filter))
    if (index >= 0) {
      const neu = this.anwenden(this.docs[index], update, false, filter)
      this.pruefeEindeutig(neu, this.docs[index])
      const modifiedCount = gleich(neu, this.docs[index]) ? 0 : 1
      this.docs[index] = neu
      return { acknowledged: true, matchedCount: 1, modifiedCount, upsertedCount: 0 }
    }
    if (!optionen?.upsert) return { acknowledged: true, matchedCount: 0, modifiedCount: 0, upsertedCount: 0 }
    const basis = Object.fromEntries(Object.entries(filter).filter(([f, w]) => !f.startsWith('$') && !f.includes('.') && (w === null || typeof w !== 'object')))
    this.einfuegen(this.anwenden(basis, update, true))
    return { acknowledged: true, matchedCount: 0, modifiedCount: 0, upsertedCount: 1 }
  }
  async updateMany(filter: Filter, update: Doc) {
    let modifiedCount = 0
    this.docs = this.docs.map((doc) => {
      if (!passt(doc, filter)) return doc
      const neu = this.anwenden(doc, update, false, filter)
      if (!gleich(neu, doc)) modifiedCount += 1
      return neu
    })
    return { acknowledged: true, modifiedCount }
  }
  async findOneAndUpdate(filter: Filter, update: Doc) {
    const index = this.docs.findIndex((d) => passt(d, filter))
    if (index < 0) return null
    this.docs[index] = this.anwenden(this.docs[index], update, false)
    return structuredClone(this.docs[index])
  }
  async findOneAndDelete(filter: Filter) {
    const index = this.docs.findIndex((d) => passt(d, filter))
    return index < 0 ? null : this.docs.splice(index, 1)[0]
  }
  async bulkWrite(schritte: Array<{ updateOne: { filter: Filter; update: Doc } }>) {
    let matchedCount = 0
    for (const { updateOne } of schritte) matchedCount += (await this.updateOne(updateOne.filter, updateOne.update)).matchedCount
    return { matchedCount }
  }
  aggregate(pipeline: Doc[]) {
    return { toArray: async () => aggregiere(this.docs, pipeline, passt) }
  }
  async deleteOne(filter: Filter) {
    const index = this.docs.findIndex((d) => passt(d, filter))
    if (index >= 0) this.docs.splice(index, 1)
    return { deletedCount: index >= 0 ? 1 : 0 }
  }
  async deleteMany(filter: Filter) {
    const vorher = this.docs.length
    this.docs = this.docs.filter((d) => !passt(d, filter))
    return { deletedCount: vorher - this.docs.length }
  }
}

/** Alle Sammlungen einer Attrappe; `leeren()` loescht Dokumente, behaelt Indizes. */
export class MongoAttrappe {
  private sammlungen = new Map<string, AttrappenSammlung>()
  sammlung(name: string): AttrappenSammlung {
    let s = this.sammlungen.get(name)
    if (!s) { s = new AttrappenSammlung(); this.sammlungen.set(name, s) }
    return s
  }
  leeren() { for (const s of this.sammlungen.values()) s.docs = [] }
}

/** Eine Attrappe je Testdatei (Modul-Zwischenspeicher von vitest). */
export const attrappe = new MongoAttrappe()

/** Ersatz fuer `@/lib/mongodb-service` in `vi.mock`. */
export function mongoServiceAttrappe() {
  return { getCollection: async (name: string) => attrappe.sammlung(name) }
}
