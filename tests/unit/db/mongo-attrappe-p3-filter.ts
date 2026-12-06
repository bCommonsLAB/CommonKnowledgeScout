/**
 * Filter, Projektion, Sortierung und Aggregation der Attrappe fuer Welle P3
 * (eingebunden ueber `mongo-attrappe-p3.ts`). Einzelne Feld-Bedingungen gehen
 * an `passt` der Basis; neu ist, was MongoDB anders macht als die Basis:
 * `null` trifft auch fehlende Felder, `$and`, `$regex` als Text mit `$options`,
 * eine ObjectId trifft die gespeicherte Hex-Kennung.
 */
import { ObjectId } from 'mongodb'
import { passt } from './mongo-attrappe'
import { wertAn } from './mongo-attrappe-stufen'

type Doc = Record<string, unknown>
type Filter = Record<string, unknown>

const istObjekt = (w: unknown): w is Doc => w !== null && typeof w === 'object' && !Array.isArray(w) && !(w instanceof Date)

function feldPasst(doc: Doc, feld: string, soll: unknown): boolean {
  if (soll instanceof ObjectId) return passt(doc, { [feld]: soll.toHexString() })
  if (soll === null) return wertAn(doc, feld) === undefined || passt(doc, { [feld]: null })
  if (istObjekt(soll) && typeof soll.$regex === 'string') {
    const { $regex, $options, ...rest } = soll as { $regex: string; $options?: string }
    return passt(doc, { [feld]: { ...rest, $regex: new RegExp($regex, $options ?? '') } })
  }
  return passt(doc, { [feld]: soll })
}

export function passtP3(doc: Doc, filter: Filter): boolean {
  return Object.entries(filter).every(([feld, soll]) => {
    if (feld === '$or') return (soll as Filter[]).some((f) => passtP3(doc, f))
    if (feld === '$and') return (soll as Filter[]).every((f) => passtP3(doc, f))
    return feldPasst(doc, feld, soll)
  })
}

function setze(ziel: Doc, teile: string[], quelle: unknown): void {
  const [kopf, ...rest] = teile
  if (quelle === null || typeof quelle !== 'object' || !(kopf in (quelle as Doc))) return
  const wert = (quelle as Doc)[kopf]
  if (rest.length === 0) { ziel[kopf] = structuredClone(wert); return }
  if (Array.isArray(wert)) {
    const alt = (ziel[kopf] as Doc[] | undefined) ?? wert.map(() => ({}))
    wert.forEach((e, i) => setze(alt[i], rest, e))
    ziel[kopf] = alt
    return
  }
  if (!istObjekt(wert)) return
  ziel[kopf] = (ziel[kopf] as Doc | undefined) ?? {}
  setze(ziel[kopf] as Doc, rest, wert)
}

/** Projektion wie MongoDB: Einschluss (auch Punkt-Pfade, auch in Listen) oder Ausschluss. */
export function projiziereP3(doc: Doc, projektion?: Record<string, number>): Doc {
  if (!projektion) return structuredClone(doc)
  const einschluss = Object.entries(projektion).some(([f, v]) => f !== '_id' && v === 1)
  if (!einschluss) {
    const kopie = structuredClone(doc)
    for (const [f, v] of Object.entries(projektion)) if (v === 0) delete kopie[f]
    return kopie
  }
  const kopie: Doc = projektion._id === 0 || !('_id' in doc) ? {} : { _id: structuredClone(doc._id) }
  for (const [f, v] of Object.entries(projektion)) if (f !== '_id' && v === 1) setze(kopie, f.split('.'), doc)
  return kopie
}

function vergleich(a: unknown, b: unknown): number {
  if (a === b) return 0
  if (a === undefined || a === null) return -1
  if (b === undefined || b === null) return 1
  if (a instanceof Date && b instanceof Date) return a.getTime() - b.getTime()
  return (a as string) < (b as string) ? -1 : 1
}

export function vergleicheP3(a: Doc, b: Doc, sortierung: Record<string, number>): number {
  for (const [feld, richtung] of Object.entries(sortierung)) {
    const v = vergleich(wertAn(a, feld), wertAn(b, feld))
    if (v !== 0) return v * richtung
  }
  return 0
}

function ausdruck(doc: Doc, wert: unknown): unknown {
  if (typeof wert === 'string' && wert.startsWith('$')) return wertAn(doc, wert)
  if (Array.isArray(wert)) return wert
  if (istObjekt(wert) && Array.isArray(wert.$ifNull)) {
    const [w, ersatz] = wert.$ifNull as unknown[]
    const v = ausdruck(doc, w)
    return v === undefined || v === null ? ausdruck(doc, ersatz) : v
  }
  if (istObjekt(wert) && '$size' in wert) return (ausdruck(doc, wert.$size) as unknown[]).length
  if (typeof wert === 'number') return wert
  throw new Error(`Attrappe P3 kennt den Ausdruck ${JSON.stringify(wert)} nicht`)
}

function gruppiere(docs: Doc[], spec: Doc): Doc[] {
  const gruppen = new Map<string, Doc>()
  for (const doc of docs) {
    const id = ausdruck(doc, spec._id)
    const schluessel = JSON.stringify(id)
    const gruppe = gruppen.get(schluessel) ?? { _id: id }
    const neu = !gruppen.has(schluessel)
    for (const [feld, akk] of Object.entries(spec)) {
      if (feld === '_id') continue
      const [[op, arg]] = Object.entries(akk as Doc)
      if (op === '$first') { if (neu) gruppe[feld] = ausdruck(doc, arg) }
      else if (op === '$sum') gruppe[feld] = ((gruppe[feld] as number) ?? 0) + (ausdruck(doc, arg) as number)
      else throw new Error(`Attrappe P3 kennt den Akkumulator ${op} nicht`)
    }
    gruppen.set(schluessel, gruppe)
  }
  return [...gruppen.values()]
}

/** Aggregation auf Kopien der Dokumente. */
export function aggregiereP3(docs: Doc[], pipeline: Doc[]): Doc[] {
  let aktuell = docs.map((d) => structuredClone(d))
  for (const stufe of pipeline) {
    const [[op, arg]] = Object.entries(stufe)
    switch (op) {
      case '$match': aktuell = aktuell.filter((d) => passtP3(d, arg as Filter)); break
      case '$sort': aktuell = [...aktuell].sort((a, b) => vergleicheP3(a, b, arg as Record<string, number>)); break
      case '$group': aktuell = gruppiere(aktuell, arg as Doc); break
      case '$limit': aktuell = aktuell.slice(0, Number(arg)); break
      case '$count': aktuell = aktuell.length > 0 ? [{ [String(arg)]: aktuell.length }] : []; break
      case '$project': aktuell = aktuell.map((d) => projiziereP3(d, arg as Record<string, number>)); break
      default: throw new Error(`Attrappe P3 kennt die Stufe ${op} nicht`)
    }
  }
  return aktuell
}
