/**
 * @fileoverview Vektorsuche im Speicher und Trefferquote je Frage (Test C).
 *
 * @description
 * Ersetzt fuer den Test die Atlas-Suche (`$vectorSearch`): Kosinus-Aehnlichkeit
 * gegen alle Abschnitte einer Library, exakt statt naeherungsweise. Bei einigen
 * tausend Abschnitten dauert das Millisekunden. Die Trefferquote misst, wie
 * viele der erwarteten Dokumente eines Golden-Sets unter den besten K
 * Abschnitten vorkommen.
 *
 * Pure Funktionen, keine Seiteneffekte.
 */

export interface Treffer {
  /** Index in der Abschnittsliste. */
  index: number
  score: number
}

/** Teilt durch die Laenge; ein Nullvektor ist ein Fehler, kein stiller Treffer mit Score 0. */
export function normalisiereVektor(v: number[]): Float32Array {
  let summe = 0
  for (const x of v) summe += x * x
  const laenge = Math.sqrt(summe)
  if (!Number.isFinite(laenge) || laenge === 0) throw new Error('Vektor hat die Laenge 0 oder ungueltige Werte')
  const out = new Float32Array(v.length)
  for (let i = 0; i < v.length; i++) out[i] = v[i] / laenge
  return out
}

/** Die besten `k` Abschnitte nach Kosinus-Aehnlichkeit (Vektoren vorher normalisiert). */
export function besteTreffer(frage: Float32Array, abschnitte: ReadonlyArray<Float32Array>, k: number): Treffer[] {
  const treffer: Treffer[] = []
  for (let i = 0; i < abschnitte.length; i++) {
    const v = abschnitte[i]
    if (v.length !== frage.length) {
      throw new Error(`Dimension passt nicht: Frage ${frage.length}, Abschnitt ${i} ${v.length}`)
    }
    let score = 0
    for (let j = 0; j < v.length; j++) score += v[j] * frage[j]
    treffer.push({ index: i, score })
  }
  treffer.sort((a, b) => b.score - a.score)
  return treffer.slice(0, k)
}

/**
 * Dokumente in der Reihenfolge ihres ersten Auftretens in einer Trefferliste.
 * Mehrere Abschnitte desselben Dokuments zaehlen einmal.
 */
export function dokumentReihenfolge(fileIds: ReadonlyArray<string>): string[] {
  return [...new Set(fileIds)]
}

export interface Trefferquote {
  k: number
  erwartet: number
  gefunden: number
  quote: number
}

/** Anteil der erwarteten Dokumente, die unter den ersten `k` Abschnitten vorkommen. */
export function trefferquote(rangfolgeAbschnitte: ReadonlyArray<string>, erwartet: ReadonlyArray<string>, k: number): Trefferquote {
  const oben = new Set(rangfolgeAbschnitte.slice(0, k))
  const gefunden = erwartet.filter((id) => oben.has(id)).length
  return { k, erwartet: erwartet.length, gefunden, quote: erwartet.length === 0 ? 1 : gefunden / erwartet.length }
}
