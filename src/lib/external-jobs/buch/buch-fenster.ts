/**
 * @fileoverview Fenster des Buch-Ablaufs planen (Owner 12.12.2026).
 *
 * @description
 * Statt eines Aufrufs je Kapitel (Testfall: rund 85) werden aufeinander
 * folgende Kapitel zu Fenstern gebuendelt, jedes hoechstens `maxZeichen`
 * lang. Ein Aufruf fasst alle Kapitel eines Fensters zusammen, je Kapitel
 * einzeln. Ein Kapitel ueber der Grenze wird an Seitengrenzen in Abschnitte
 * geteilt; seine Zusammenfassung entsteht danach im Teile-Aufruf aus den
 * Abschnitten — wie die der Kapitel mit Unterkapiteln.
 *
 * Passt ein Werk in ein Fenster, gibt es genau einen Fenster-Aufruf.
 *
 * @module external-jobs/buch
 */

import type { BuchSeite } from './buch-seiten'
import type { GeruestEintrag } from './buch-geruest'

/** Vorgabe: rund 50.000 Tokens je Fenster. Die Vorlage kann sie mit `chapters_window_chars` setzen. */
export const STANDARD_FENSTER_ZEICHEN = 200_000

export interface FensterStueck {
  /** Kennung im Aufruf: `k<order>` fuer ein ganzes Kapitel, `k<order>-<n>` fuer einen Abschnitt. */
  schluessel: string
  order: number
  von: number
  bis: number
  abschnitt: boolean
}

export interface Fenster {
  stuecke: FensterStueck[]
  zeichen: number
}

export interface FensterPlan {
  fenster: Fenster[]
  /** order eines ueberlangen Kapitels → Schluessel seiner Abschnitte. */
  abschnitteJeKapitel: Map<number, string[]>
}

function zeichenVon(seiten: BuchSeite[], von: number, bis: number): number {
  let summe = 0
  for (const s of seiten) if (s.nr >= von && s.nr <= bis) summe += s.text.length
  return summe
}

/** Seitenabschnitte eines Kapitels, je hoechstens maxZeichen; eine Seite wird nie zerschnitten. */
export function seitenabschnitte(e: GeruestEintrag, seiten: BuchSeite[], maxZeichen: number): Array<[number, number]> {
  const abschnitte: Array<[number, number]> = []
  let von: number | null = null
  let bis = e.startPage
  let laenge = 0
  for (const s of seiten) {
    if (s.nr < e.startPage || s.nr > e.endPage) continue
    if (von !== null && laenge + s.text.length > maxZeichen) {
      abschnitte.push([von, bis])
      von = null
      laenge = 0
    }
    if (von === null) von = s.nr
    bis = s.nr
    laenge += s.text.length
  }
  if (von !== null) abschnitte.push([von, bis])
  return abschnitte.length > 0 ? abschnitte : [[e.startPage, e.endPage]]
}

/**
 * Kapitel, deren Wortlaut an den Fenster-Aufruf geht: alle ohne Unterkapitel.
 * Ob ein Eintrag Inhalt hat (Vorwort, Danksagung) oder nur eine Liste ist
 * (Register, Literatur), entscheidet der Aufruf am Text — nicht mehr der
 * Titel im Verzeichnis (Befund 13.12.2026).
 */
export function zusammenzufassendeKapitel(eintraege: GeruestEintrag[]): GeruestEintrag[] {
  return eintraege.filter((e) => !e.hatUnterkapitel)
}

/**
 * Buendelt Eintraege der Reihe nach zu Gruppen von hoechstens maxZeichen.
 * Ein einzelner Eintrag ueber der Grenze bildet eine eigene Gruppe.
 */
export function packe<T extends { zeichen: number }>(eintraege: T[], maxZeichen: number): T[][] {
  const gruppen: T[][] = []
  let aktuell: T[] = []
  let laenge = 0
  for (const e of eintraege) {
    if (aktuell.length > 0 && laenge + e.zeichen > maxZeichen) {
      gruppen.push(aktuell)
      aktuell = []
      laenge = 0
    }
    aktuell.push(e)
    laenge += e.zeichen
  }
  if (aktuell.length > 0) gruppen.push(aktuell)
  return gruppen
}

export function planeFenster(eintraege: GeruestEintrag[], seiten: BuchSeite[], maxZeichen: number): FensterPlan {
  if (!(Number.isFinite(maxZeichen) && maxZeichen >= 10_000)) {
    throw new Error(`Buch-Ablauf: Fenstergröße ${maxZeichen} ist ungültig (mindestens 10.000 Zeichen).`)
  }
  const stuecke: Array<FensterStueck & { zeichen: number }> = []
  const abschnitteJeKapitel = new Map<number, string[]>()
  for (const e of zusammenzufassendeKapitel(eintraege)) {
    const zeichen = zeichenVon(seiten, e.startPage, e.endPage)
    if (zeichen <= maxZeichen) {
      stuecke.push({ schluessel: `k${e.order}`, order: e.order, von: e.startPage, bis: e.endPage, abschnitt: false, zeichen })
      continue
    }
    const schluessel: string[] = []
    seitenabschnitte(e, seiten, maxZeichen).forEach(([von, bis], i) => {
      const s = `k${e.order}-${i + 1}`
      schluessel.push(s)
      stuecke.push({ schluessel: s, order: e.order, von, bis, abschnitt: true, zeichen: zeichenVon(seiten, von, bis) })
    })
    abschnitteJeKapitel.set(e.order, schluessel)
  }
  const fenster = packe(stuecke, maxZeichen).map((gruppe) => ({
    stuecke: gruppe.map(({ zeichen: _z, ...stueck }) => { void _z; return stueck }),
    zeichen: gruppe.reduce((n, g) => n + g.zeichen, 0),
  }))
  return { fenster, abschnitteJeKapitel }
}
