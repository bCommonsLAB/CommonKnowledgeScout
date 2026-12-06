/**
 * MongoDB-Attrappe fuer die Contract-Tests der Welle P4 (`external_jobs`,
 * `worker_heartbeats`). Regeln in `mongo-attrappe-p4-regeln.ts`.
 *
 * Einbinden in der Testdatei mit einer Zeile:
 *
 *   vi.mock('@/lib/mongodb-service', async () => (await import('../db/mongo-attrappe-p4')).mongoServiceAttrappeP4())
 *
 * `p4Attrappe.leeren()` loescht alle Dokumente; der Treiber der Contract-Tests
 * ruft es ueber `tests/unit/repositories/external-jobs-fixtures.ts`.
 */
import { anwenden, gleich, passt, projiziere, sortiere, wertAn, wieGespeichert, type Doc } from './mongo-attrappe-p4-regeln'

type Projektion = Record<string, 0 | 1>

class P4Cursor {
  private sortierung: Record<string, number> = {}
  private auslassen = 0
  private grenze = 0
  constructor(private docs: Doc[], private projektion?: Projektion) {}
  sort(s: Record<string, number>) { this.sortierung = s; return this }
  skip(n: number) { this.auslassen = n; return this }
  limit(n: number) { this.grenze = n; return this }
  project(p: Projektion) { this.projektion = p; return this }
  async toArray(): Promise<Doc[]> {
    const sortiert = sortiere(this.docs, this.sortierung).slice(this.auslassen)
    return (this.grenze > 0 ? sortiert.slice(0, this.grenze) : sortiert).map((d) => projiziere(d, this.projektion))
  }
  async next(): Promise<Doc | null> {
    return (await this.limit(1).toArray())[0] ?? null
  }
}

function gruppiere(docs: Doc[], spec: Doc): Doc[] {
  const gruppen = new Map<string, Doc>()
  for (const doc of docs) {
    const id = wertAn(doc, String(spec._id)) ?? null
    const schluessel = JSON.stringify(id)
    const gruppe = gruppen.get(schluessel) ?? { _id: id }
    const neu = !gruppen.has(schluessel)
    for (const [feld, akk] of Object.entries(spec)) {
      if (feld === '_id') continue
      const [[op, arg]] = Object.entries(akk as Doc)
      if (op === '$first') { if (neu) gruppe[feld] = wertAn(doc, String(arg)) }
      else if (op === '$sum' && arg === 1) gruppe[feld] = ((gruppe[feld] as number | undefined) ?? 0) + 1
      else throw new Error(`Attrappe P4 kennt den Akkumulator ${op} nicht`)
    }
    gruppen.set(schluessel, gruppe)
  }
  return [...gruppen.values()]
}

export class P4Sammlung {
  docs: Doc[] = []
  private eindeutig: string[][] = [['_id']]

  async createIndex(spec: Record<string, number>, optionen?: { unique?: boolean }) {
    if (optionen?.unique) this.eindeutig.push(Object.keys(spec))
    return 'index'
  }
  private pruefeEindeutig(neu: Doc, ohne?: Doc) {
    for (const felder of this.eindeutig) {
      if (this.docs.some((d) => d !== ohne && felder.every((f) => gleich(d[f], neu[f])))) {
        throw Object.assign(new Error(`E11000 duplicate key (${felder.join(', ')})`), { code: 11000 })
      }
    }
  }
  private einfuegen(doc: Doc) {
    const neu = wieGespeichert(doc) as Doc
    if (neu._id === undefined) neu._id = `attrappe-${Math.random().toString(36).slice(2)}`
    this.pruefeEindeutig(neu)
    this.docs.push(neu)
  }
  find(filter: Doc = {}, optionen?: { projection?: Projektion }) {
    return new P4Cursor(this.docs.filter((d) => passt(d, filter)), optionen?.projection)
  }
  async findOne(filter: Doc, optionen?: { projection?: Projektion }) {
    const doc = this.docs.find((d) => passt(d, filter))
    return doc ? projiziere(doc, optionen?.projection) : null
  }
  async insertOne(doc: Doc) { this.einfuegen(doc); return { acknowledged: true } }
  async countDocuments(filter: Doc) { return this.docs.filter((d) => passt(d, filter)).length }
  async updateOne(filter: Doc, update: Doc | Doc[], optionen?: { upsert?: boolean; arrayFilters?: Doc[] }) {
    const index = this.docs.findIndex((d) => passt(d, filter))
    if (index >= 0) {
      const neu = anwenden(this.docs[index], update, filter, { arrayFilters: optionen?.arrayFilters })
      this.pruefeEindeutig(neu, this.docs[index])
      const modifiedCount = gleich(neu, this.docs[index]) ? 0 : 1
      this.docs[index] = neu
      return { acknowledged: true, matchedCount: 1, modifiedCount, upsertedCount: 0 }
    }
    if (!optionen?.upsert) return { acknowledged: true, matchedCount: 0, modifiedCount: 0, upsertedCount: 0 }
    const basis = Object.fromEntries(Object.entries(filter).filter(([f, w]) => !f.startsWith('$') && !f.includes('.') && (w === null || typeof w !== 'object')))
    this.einfuegen(anwenden(basis, update, filter, { eingefuegt: true }))
    return { acknowledged: true, matchedCount: 0, modifiedCount: 0, upsertedCount: 1 }
  }
  async findOneAndUpdate(filter: Doc, update: Doc, optionen?: { returnDocument?: 'after' | 'before' }) {
    if (optionen?.returnDocument !== 'after') throw new Error('Attrappe P4: findOneAndUpdate nur mit returnDocument "after"')
    const index = this.docs.findIndex((d) => passt(d, filter))
    if (index < 0) return null
    this.docs[index] = anwenden(this.docs[index], update, filter)
    return structuredClone(this.docs[index])
  }
  aggregate(pipeline: Doc[]) {
    return {
      toArray: async () => {
        let aktuell = this.docs.map((d) => structuredClone(d))
        for (const stufe of pipeline) {
          const [[op, arg]] = Object.entries(stufe)
          if (op === '$match') aktuell = aktuell.filter((d) => passt(d, arg as Doc))
          else if (op === '$sort') aktuell = sortiere(aktuell, arg as Record<string, number>)
          else if (op === '$group') aktuell = gruppiere(aktuell, arg as Doc)
          else throw new Error(`Attrappe P4 kennt die Stufe ${op} nicht`)
        }
        return aktuell
      },
    }
  }
  async deleteOne(filter: Doc) {
    const index = this.docs.findIndex((d) => passt(d, filter))
    if (index >= 0) this.docs.splice(index, 1)
    return { deletedCount: index >= 0 ? 1 : 0 }
  }
}

class P4Attrappe {
  private sammlungen = new Map<string, P4Sammlung>()
  sammlung(name: string): P4Sammlung {
    let s = this.sammlungen.get(name)
    if (!s) { s = new P4Sammlung(); this.sammlungen.set(name, s) }
    return s
  }
  leeren() { for (const s of this.sammlungen.values()) s.docs = [] }
}

/** Eine Attrappe je Testdatei (Modul-Zwischenspeicher von vitest). */
export const p4Attrappe = new P4Attrappe()

/** Ersatz fuer `@/lib/mongodb-service` in `vi.mock`. */
export function mongoServiceAttrappeP4() {
  return { getCollection: async (name: string) => p4Attrappe.sammlung(name) }
}
