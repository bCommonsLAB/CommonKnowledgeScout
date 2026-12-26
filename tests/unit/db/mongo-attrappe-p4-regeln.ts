/**
 * Regeln der MongoDB-Attrappe fuer Welle P4 (`external_jobs`, `worker_heartbeats`):
 * Filter, Updates, Projektion, Aggregation — so viel, wie die Mongo-Umsetzung
 * der Auftraege braucht. Eigene Datei statt Erweiterung von `mongo-attrappe.ts`,
 * damit parallele Wellen die gemeinsame Attrappe nicht gleichzeitig aendern.
 *
 * Filter: Gleichheit (auch Punkt-Pfade und Listen), RegExp-Werte, `$or`,
 * `$and`, `$exists`, `$ne`, `$in`, `$lt`, `$gte`, `$type: 'string'`,
 * `$elemMatch`, `$not`. Updates: `$set` (Punkt-Pfade, positionales `$` zu
 * `$elemMatch`, `$[x]` mit arrayFilters), `$unset`, `$inc`, `$push`,
 * `$setOnInsert`, Pipeline-`$set` mit `$mergeObjects`. Wie der Treiber wird
 * `undefined` als `null` geschrieben. Unbekanntes wirft.
 */
export type Doc = Record<string, unknown>

const istObjekt = (w: unknown): w is Doc => w !== null && typeof w === 'object' && !Array.isArray(w) && !(w instanceof Date) && !(w instanceof RegExp)
export const gleich = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
const vergleich = (a: unknown, b: unknown): number =>
  a instanceof Date && b instanceof Date ? a.getTime() - b.getTime() : a! < b! ? -1 : a! > b! ? 1 : 0

/** Wie der Treiber (`ignoreUndefined: false`): undefined wird null. */
export function wieGespeichert(wert: unknown): unknown {
  if (Array.isArray(wert)) return wert.map((v) => (v === undefined ? null : wieGespeichert(v)))
  if (istObjekt(wert)) return Object.fromEntries(Object.entries(wert).map(([k, v]) => [k, v === undefined ? null : wieGespeichert(v)]))
  return wert instanceof Date ? new Date(wert.getTime()) : wert
}

function werte(doc: unknown, pfad: string[]): unknown[] {
  if (pfad.length === 0) return [doc]
  if (Array.isArray(doc)) return doc.flatMap((e) => werte(e, pfad))
  if (!istObjekt(doc)) return []
  const [kopf, ...rest] = pfad
  const wert = doc[kopf]
  if (wert === undefined) return []
  if (rest.length === 0) return Array.isArray(wert) ? [wert, ...wert] : [wert]
  return werte(wert, rest)
}

export function wertAn(doc: unknown, pfad: string): unknown {
  let wert: unknown = doc
  for (const teil of pfad.replace(/^\$/, '').split('.')) wert = istObjekt(wert) ? wert[teil] : undefined
  return wert
}

function bedingung(vorhanden: unknown[], soll: unknown): boolean {
  if (soll instanceof RegExp) return vorhanden.some((v) => typeof v === 'string' && soll.test(v))
  if (!istObjekt(soll)) return vorhanden.some((v) => gleich(v, soll))
  return Object.entries(soll).every(([op, arg]) => {
    switch (op) {
      case '$exists': return (vorhanden.length > 0) === arg
      case '$ne': return !vorhanden.some((v) => gleich(v, arg))
      case '$nin': return !vorhanden.some((v) => (arg as unknown[]).some((a) => gleich(v, a)))
      case '$in': return vorhanden.some((v) => (arg as unknown[]).some((a) => gleich(v, a)))
      case '$lt': return vorhanden.some((v) => v !== null && vergleich(v, arg) < 0)
      case '$gte': return vorhanden.some((v) => v !== null && vergleich(v, arg) >= 0)
      case '$type':
        if (arg !== 'string') throw new Error(`Attrappe P4 kennt $type ${String(arg)} nicht`)
        return vorhanden.some((v) => typeof v === 'string')
      case '$elemMatch': return vorhanden.some((v) => Array.isArray(v) && v.some((e) => istObjekt(e) && passt(e, arg as Doc)))
      case '$not': return !bedingung(vorhanden, arg)
      default: throw new Error(`Attrappe P4 kennt den Operator ${op} nicht`)
    }
  })
}

export function passt(doc: Doc, filter: Doc): boolean {
  return Object.entries(filter).every(([feld, soll]) => {
    if (feld === '$or') return (soll as Doc[]).some((f) => passt(doc, f))
    if (feld === '$and') return (soll as Doc[]).every((f) => passt(doc, f))
    return bedingung(werte(doc, feld.split('.')), soll)
  })
}

/** Unter-Filter fuer die Elemente der Liste `liste` (aus `$elemMatch` oder `liste.feld`-Schluesseln). */
function elementFilter(filter: Doc, liste: string): Doc {
  const em = filter[liste]
  if (istObjekt(em) && istObjekt(em.$elemMatch)) return em.$elemMatch
  const praefix = `${liste}.`
  return Object.fromEntries(Object.entries(filter).filter(([f]) => f.startsWith(praefix)).map(([f, w]) => [f.slice(praefix.length), w]))
}

type Setzer = (ziel: Doc, feld: string) => void

/**
 * Geht den Pfad entlang und ruft `tun` am Ziel. `vorher` ist derselbe Knoten im
 * Dokument VOR dem Update: Wie in MongoDB werden `$` und `$[x]` gegen den alten
 * Stand ausgewertet, nicht nach jedem einzelnen Feld neu.
 */
function anPfad(doc: Doc, vorher: unknown, teile: string[], filter: Doc, arrayFilters: Doc[], tun: Setzer, pfad = ''): void {
  const [kopf, naechstes, ...rest] = teile
  if (naechstes === undefined) return tun(doc, kopf)
  const hier = pfad ? `${pfad}.${kopf}` : kopf
  const alt = istObjekt(vorher) ? vorher[kopf] : undefined
  if (naechstes === '$' || naechstes.startsWith('$[')) {
    const liste = doc[kopf]
    if (!Array.isArray(liste) || !Array.isArray(alt)) throw new Error(`The path '${hier}' must exist in the document in order to apply array updates.`)
    const bedingungen = naechstes === '$'
      ? elementFilter(filter, hier)
      : Object.fromEntries(arrayFilters.flatMap((af) => Object.entries(af)).filter(([f]) => f.startsWith(`${naechstes.slice(2, -1)}.`)).map(([f, w]) => [f.slice(naechstes.length - 2), w]))
    const treffer = alt.map((e, i) => (istObjekt(e) && passt(e, bedingungen) ? i : -1)).filter((i) => i >= 0)
    if (naechstes === '$' && treffer.length === 0) throw new Error(`Attrappe P4: kein Element fuer ${hier}.$`)
    for (const i of naechstes === '$' ? treffer.slice(0, 1) : treffer) anPfad(liste[i] as Doc, alt[i], rest, filter, arrayFilters, tun, `${hier}.$`)
    return
  }
  if (doc[kopf] === undefined || doc[kopf] === null) doc[kopf] = {}
  anPfad(doc[kopf] as Doc, alt, [naechstes, ...rest], filter, arrayFilters, tun, hier)
}

function pipelineWert(doc: Doc, ausdruck: unknown): unknown {
  if (istObjekt(ausdruck) && Array.isArray(ausdruck.$mergeObjects)) {
    const teile = ausdruck.$mergeObjects.map((t) => (typeof t === 'string' && t.startsWith('$') ? wertAn(doc, t) : t))
    return Object.assign({}, ...teile.filter(istObjekt))
  }
  if (istObjekt(ausdruck) && Object.keys(ausdruck).some((k) => k.startsWith('$'))) throw new Error('Attrappe P4: Ausdruck unbekannt')
  return ausdruck
}

/** Wendet ein Update auf eine Kopie an. */
export function anwenden(alt: Doc, update: Doc | Doc[], filter: Doc, optionen: { arrayFilters?: Doc[]; eingefuegt?: boolean } = {}): Doc {
  const doc = structuredClone(alt)
  if (Array.isArray(update)) {
    for (const stufe of update) {
      if (Object.keys(stufe).some((k) => k !== '$set')) throw new Error('Attrappe P4: nur $set in Pipeline-Updates')
      for (const [feld, a] of Object.entries(stufe.$set as Doc)) doc[feld] = wieGespeichert(pipelineWert(doc, a))
    }
    return doc
  }
  const af = optionen.arrayFilters ?? []
  for (const [op, felder] of Object.entries(update)) {
    for (const [feld, wert] of Object.entries(felder as Doc)) {
      const teile = feld.split('.')
      switch (op) {
        case '$set': anPfad(doc, alt, teile, filter, af, (z, f) => { z[f] = wieGespeichert(wert) }); break
        case '$setOnInsert': if (optionen.eingefuegt) anPfad(doc, alt, teile, filter, af, (z, f) => { z[f] = wieGespeichert(wert) }); break
        case '$unset': anPfad(doc, alt, teile, filter, af, (z, f) => { delete z[f] }); break
        case '$inc': anPfad(doc, alt, teile, filter, af, (z, f) => { z[f] = ((z[f] as number | undefined) ?? 0) + (wert as number) }); break
        case '$push': anPfad(doc, alt, teile, filter, af, (z, f) => {
          if (z[f] !== undefined && !Array.isArray(z[f])) throw new Error(`Attrappe P4: ${feld} ist keine Liste`)
          z[f] = [...((z[f] as unknown[]) ?? []), wieGespeichert(wert)]
        }); break
        default: throw new Error(`Attrappe P4 kennt das Update ${op} nicht`)
      }
    }
  }
  return doc
}

/** Projektion mit Einschluss (auch Punkt-Pfade); `_id: 0` schliesst die Kennung aus. */
export function projiziere(doc: Doc, projektion?: Record<string, 0 | 1>): Doc {
  if (!projektion) return structuredClone(doc)
  const ergebnis: Doc = projektion._id === 0 ? {} : { _id: doc._id }
  for (const [pfad, an] of Object.entries(projektion)) {
    if (pfad === '_id') continue
    if (an !== 1) throw new Error('Attrappe P4: nur Einschluss-Projektion')
    const wert = wertAn(doc, pfad)
    if (wert === undefined) continue
    const teile = pfad.split('.')
    let ziel = ergebnis
    for (const t of teile.slice(0, -1)) ziel = (ziel[t] ??= {}) as Doc
    ziel[teile[teile.length - 1]] = structuredClone(wert)
  }
  return ergebnis
}

export function sortiere(docs: Doc[], sortierung: Record<string, number>): Doc[] {
  return [...docs].sort((a, b) => {
    for (const [feld, richtung] of Object.entries(sortierung)) {
      const v = vergleich(wertAn(a, feld), wertAn(b, feld))
      if (v !== 0) return v * richtung
    }
    return 0
  })
}
