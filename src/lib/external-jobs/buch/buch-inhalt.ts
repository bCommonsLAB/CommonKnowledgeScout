/**
 * @fileoverview Welche Einträge des Verzeichnisses in der Gliederung stehen.
 *
 * @description
 * Owner 13.12.2026: Die Gliederung zeigt Einträge mit Inhalt, also mit
 * Zusammenfassung. Ein Eintrag ohne Zusammenfassung steht nicht darin.
 *
 * Ob ein Eintrag Inhalt hat, entscheidet der Fenster-Aufruf am Wortlaut
 * (`"inhalt": false` für reine Listen wie Register oder Literatur) — nicht
 * mehr der Titel im Verzeichnis. Vorher blieb eine Danksagung mit Text leer,
 * weil ihr Titel nach Beiwerk klang.
 *
 * Regeln, für den Ablauf mit Modellaufrufen und für vorgelegte
 * Zusammenfassungen eines Agenten dieselben:
 * - Eintrag mit Zusammenfassung: bleibt.
 * - Eintrag mit Unterkapiteln, von denen eines bleibt: bleibt — sonst
 *   hingen die Unterkapitel in der Luft. Fehlt ihm die Zusammenfassung, ist
 *   das ein Befund.
 * - Alles andere fällt weg, mit Grund: `ohne_inhalt` (vom Modell so
 *   gemeldet, oder kein Unterkapitel mit Inhalt) oder
 *   `zusammenfassung_fehlt` (Aufruf gescheitert — ein Befund, nie still).
 *
 * `toc` behält alle Einträge des Verzeichnisses; nur `chapters` ist gefiltert.
 *
 * Reine Funktionen, kein Modellaufruf.
 *
 * @module external-jobs/buch
 */

import type { GeruestEintrag } from './buch-geruest'
import { nachfahren, type Zusammenfassung } from './buch-eingaben'

/**
 * `ohne_zusammenfassung`: im Ein-Aufruf-Weg einer Buch-Vorlage hat das Modell
 * den Eintrag ohne Zusammenfassung geliefert (buch-ein-aufruf.ts).
 */
export type WeglassGrund = 'ohne_inhalt' | 'zusammenfassung_fehlt' | 'ohne_zusammenfassung'

export interface Weggelassen {
  order: number
  title: string
  level: number
  /** null: Die Antwort nannte keine Seite (nur im Ein-Aufruf-Weg moeglich). */
  startPage: number | null
  endPage: number | null
  grund: WeglassGrund
}

export interface Gliederung {
  behalten: GeruestEintrag[]
  weggelassen: Weggelassen[]
  befunde: string[]
}

/** Schluessel, unter dem die Zusammenfassung eines Eintrags liegt. */
export function schluesselVon(e: GeruestEintrag, abschnitteJeKapitel: Map<number, string[]>): string {
  return e.hatUnterkapitel || abschnitteJeKapitel.has(e.order) ? `t${e.order}` : `k${e.order}`
}

/**
 * order der Einträge ohne Unterkapitel, die das Modell als „ohne Inhalt"
 * gemeldet hat. Ein überlanges Kapitel zählt nur, wenn ALLE seine Abschnitte
 * so gemeldet sind.
 */
export function kapitelOhneInhalt(
  eintraege: GeruestEintrag[], abschnitteJeKapitel: Map<number, string[]>, ohneInhalt: ReadonlySet<string>,
): Set<number> {
  const orders = new Set<number>()
  for (const e of eintraege) {
    if (e.hatUnterkapitel) continue
    const abschnitte = abschnitteJeKapitel.get(e.order)
    if (abschnitte ? abschnitte.every((s) => ohneInhalt.has(s)) : ohneInhalt.has(`k${e.order}`)) orders.add(e.order)
  }
  return orders
}

function seiten(e: GeruestEintrag): string {
  return e.startPage === e.endPage ? `S. ${e.startPage}` : `S. ${e.startPage}–${e.endPage}`
}

/** Attribute des Ereignisses `buch_ohne_inhalt`: was nicht in der Gliederung steht, mit Seiten und Grund. */
export function weggelassenAttribute(weggelassen: Weggelassen[]): Record<string, unknown> {
  return {
    anzahl: weggelassen.length,
    eintraege: weggelassen.slice(0, 100).map((w) => ({ title: w.title, vonSeite: w.startPage, bisSeite: w.endPage, grund: w.grund })),
  }
}

/** Wählt die Einträge der Gliederung. `ohneInhalt`: order aus `kapitelOhneInhalt`. */
export function waehleGliederung(
  eintraege: GeruestEintrag[],
  zusammenfassung: (e: GeruestEintrag) => Zusammenfassung | undefined,
  ohneInhalt: ReadonlySet<number>,
): Gliederung {
  const bleibt = eintraege.map((e) => !!zusammenfassung(e))
  // Von hinten: Ein Eintrag mit Unterkapiteln bleibt, sobald ein Nachfahre bleibt.
  for (let i = eintraege.length - 1; i >= 0; i--) {
    if (!bleibt[i] && nachfahren(eintraege, i).some((j) => bleibt[j])) bleibt[i] = true
  }
  const befunde: string[] = []
  const weggelassen: Weggelassen[] = []
  eintraege.forEach((e, i) => {
    if (bleibt[i]) {
      if (!zusammenfassung(e)) befunde.push(`„${e.title}" (${seiten(e)}): ohne Zusammenfassung; steht in der Gliederung, weil Unterkapitel Inhalt haben.`)
      return
    }
    const blaetter = e.hatUnterkapitel ? nachfahren(eintraege, i).filter((j) => !eintraege[j].hatUnterkapitel).map((j) => eintraege[j]) : [e]
    const grund: WeglassGrund = blaetter.every((b) => ohneInhalt.has(b.order)) ? 'ohne_inhalt' : 'zusammenfassung_fehlt'
    weggelassen.push({ order: e.order, title: e.title, level: e.level, startPage: e.startPage, endPage: e.endPage, grund })
    if (grund === 'zusammenfassung_fehlt') {
      befunde.push(`„${e.title}" (${seiten(e)}) fehlt in der Gliederung: keine Zusammenfassung.`)
    } else if (e.hatUnterkapitel && blaetter[0] && blaetter[0].startPage > e.startPage) {
      befunde.push(`„${e.title}": kein Unterkapitel mit Inhalt; die Seiten ${e.startPage}–${blaetter[0].startPage - 1} vor dem ersten Unterkapitel wurden nicht zusammengefasst.`)
    }
  })
  return { behalten: eintraege.filter((_, i) => bleibt[i]), weggelassen, befunde }
}
