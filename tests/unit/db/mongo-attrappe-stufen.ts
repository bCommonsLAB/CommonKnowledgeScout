/**
 * Ergaenzung der MongoDB-Attrappe (Welle P2): Aggregations-Stufen und
 * `$set` auf Punkt-Pfaden mit positionalem `$`.
 *
 * Stufen: `$unwind`, `$match`, `$limit`, `$replaceRoot`, `$group` (nur
 * `$first`), `$project` (Ausschluss `_id: 0` und Feld-Pfade). Was die Attrappe
 * nicht kennt, wirft — wie in `mongo-attrappe.ts`.
 */
type Doc = Record<string, unknown>

/** Wert unter einem Feld-Pfad (`$a.b` oder `a.b`); undefined, wenn er fehlt. */
export function wertAn(doc: unknown, pfad: string): unknown {
  const teile = pfad.replace(/^\$/, '').split('.')
  let wert: unknown = doc
  for (const teil of teile) {
    if (wert === null || typeof wert !== 'object') return undefined
    wert = (wert as Doc)[teil]
  }
  return wert
}

function ausdruck(doc: Doc, wert: unknown): unknown {
  if (typeof wert === 'string' && wert.startsWith('$')) return wertAn(doc, wert)
  throw new Error(`Attrappe kennt den Ausdruck ${JSON.stringify(wert)} nicht`)
}

function gruppiere(docs: Doc[], spec: Doc): Doc[] {
  const gruppen = new Map<string, Doc>()
  for (const doc of docs) {
    const id = ausdruck(doc, spec._id)
    const schluessel = JSON.stringify(id)
    if (gruppen.has(schluessel)) continue
    const gruppe: Doc = { _id: id }
    for (const [feld, akk] of Object.entries(spec)) {
      if (feld === '_id') continue
      const [[op, arg]] = Object.entries(akk as Doc)
      if (op !== '$first') throw new Error(`Attrappe kennt den Akkumulator ${op} nicht`)
      gruppe[feld] = ausdruck(doc, arg)
    }
    gruppen.set(schluessel, gruppe)
  }
  return [...gruppen.values()]
}

function projiziere(doc: Doc, spec: Doc): Doc {
  const ergebnis: Doc = spec._id === 0 ? {} : { _id: doc._id }
  for (const [feld, wert] of Object.entries(spec)) {
    if (feld === '_id') continue
    const v = ausdruck(doc, wert)
    if (v !== undefined) ergebnis[feld] = v
  }
  return ergebnis
}

/** Fuehrt eine Pipeline auf Kopien der Dokumente aus; `passt` kommt aus der Attrappe. */
export function aggregiere(docs: Doc[], pipeline: Doc[], passt: (d: Doc, f: Doc) => boolean): Doc[] {
  let aktuell = docs.map((d) => structuredClone(d))
  for (const stufe of pipeline) {
    const [[op, arg]] = Object.entries(stufe)
    switch (op) {
      case '$unwind': {
        const feld = String(arg).replace(/^\$/, '')
        aktuell = aktuell.flatMap((d) => {
          const wert = d[feld]
          const liste = Array.isArray(wert) ? wert : wert === undefined || wert === null ? [] : [wert]
          return liste.map((e) => ({ ...d, [feld]: e }))
        })
        break
      }
      case '$match': aktuell = aktuell.filter((d) => passt(d, arg as Doc)); break
      case '$limit': aktuell = aktuell.slice(0, Number(arg)); break
      case '$replaceRoot': aktuell = aktuell.map((d) => ausdruck(d, (arg as Doc).newRoot) as Doc); break
      case '$group': aktuell = gruppiere(aktuell, arg as Doc); break
      case '$project': aktuell = aktuell.map((d) => projiziere(d, arg as Doc)); break
      default: throw new Error(`Attrappe kennt die Stufe ${op} nicht`)
    }
  }
  return aktuell
}

/**
 * `$set` auf einen Pfad. Ein `$` steht fuer das erste Element der Liste, auf
 * das die Bedingungen des Filters unter diesem Listen-Pfad passen.
 */
export function setzePfad(doc: Doc, pfad: string, wert: unknown, filter: Doc, passt: (d: Doc, f: Doc) => boolean): void {
  const teile = pfad.split('.')
  let ziel: Doc = doc
  for (let i = 0; i < teile.length - 1; i++) {
    const teil = teile[i]
    if (teile[i + 1] === '$') {
      const liste = ziel[teil] as Doc[]
      const praefix = `${teile.slice(0, i + 1).join('.')}.`
      const unter = Object.fromEntries(Object.entries(filter).filter(([f]) => f.startsWith(praefix)).map(([f, w]) => [f.slice(praefix.length), w]))
      const index = liste.findIndex((e) => passt(e, unter))
      if (index < 0) throw new Error(`Attrappe: kein Element fuer ${pfad}`)
      ziel = liste[index]
      i++
      continue
    }
    if (ziel[teil] === undefined) ziel[teil] = {}
    ziel = ziel[teil] as Doc
  }
  ziel[teile[teile.length - 1]] = structuredClone(wert)
}
