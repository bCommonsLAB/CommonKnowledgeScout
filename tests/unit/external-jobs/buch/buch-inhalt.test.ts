/**
 * Gliederung (Owner 13.12.2026): Nur Eintraege mit Zusammenfassung stehen
 * darin. Ein Eintrag mit Unterkapiteln bleibt, solange eines bleibt; was
 * wegfaellt, traegt einen Grund — und ein gescheiterter Aufruf ist ein Befund.
 */
import { describe, expect, it } from 'vitest'
import { kapitelOhneInhalt, schluesselVon, waehleGliederung } from '@/lib/external-jobs/buch/buch-inhalt'
import { teilBlock, teilHatInhalt, type Zusammenfassung } from '@/lib/external-jobs/buch/buch-eingaben'
import type { GeruestEintrag } from '@/lib/external-jobs/buch/buch-geruest'

function eintrag(order: number, level: number, startPage: number, endPage: number, title = `E${order}`): GeruestEintrag {
  return {
    order, title, level, author: '', tocPage: null, startPage, endPage,
    pageCount: endPage - startPage + 1, startPageQuelle: 'ueberschrift', startEvidence: '', hatUnterkapitel: false,
  }
}

/** Setzt hatUnterkapitel aus den Ebenen, wie bildeGeruest. */
function baum(eintraege: GeruestEintrag[]): GeruestEintrag[] {
  return eintraege.map((e, i) => ({ ...e, hatUnterkapitel: i + 1 < eintraege.length && eintraege[i + 1].level > e.level }))
}

const Z = (text: string): Zusammenfassung => ({ summary: text, keywords: [] })

// Muster des Befunds: Kapitel, Literatur, „Anhänge" mit vier Anhängen aus Tabellen, Danksagung mit Text.
const BUCH = baum([
  eintrag(1, 1, 10, 30, '1. Einleitung'),
  eintrag(2, 1, 31, 60, '2. Thesen'),
  eintrag(3, 2, 31, 45, '2.1 Erste These'),
  eintrag(4, 2, 46, 60, '2.2 Zweite These'),
  eintrag(5, 1, 61, 80, 'Literatur'),
  eintrag(6, 1, 81, 100, 'Anhänge'),
  eintrag(7, 2, 82, 90, 'Anhang I'),
  eintrag(8, 2, 91, 100, 'Anhang II'),
  eintrag(9, 1, 101, 102, 'Danksagung'),
])
const KEINE_ABSCHNITTE = new Map<number, string[]>()

describe('waehleGliederung', () => {
  const ergebnisse = new Map([['k1', Z('Eins.')], ['k3', Z('Drei.')], ['k4', Z('Vier.')], ['t2', Z('Zwei.')], ['k9', Z('Dank.')]])
  const zusammenfassung = (e: GeruestEintrag) => ergebnisse.get(`k${e.order}`) ?? ergebnisse.get(`t${e.order}`)
  const ohneInhalt = kapitelOhneInhalt(BUCH, KEINE_ABSCHNITTE, new Set(['k5', 'k7', 'k8']))

  it('behält Einträge mit Zusammenfassung — auch die Danksagung — und lässt Listen weg', () => {
    const g = waehleGliederung(BUCH, zusammenfassung, ohneInhalt)
    expect(g.behalten.map((e) => e.title)).toEqual(['1. Einleitung', '2. Thesen', '2.1 Erste These', '2.2 Zweite These', 'Danksagung'])
    expect(g.weggelassen.map((w) => [w.title, w.grund])).toEqual([
      ['Literatur', 'ohne_inhalt'], ['Anhänge', 'ohne_inhalt'], ['Anhang I', 'ohne_inhalt'], ['Anhang II', 'ohne_inhalt'],
    ])
  })

  it('meldet Seiten vor dem ersten Unterkapitel, die mit dem Teil wegfallen', () => {
    const g = waehleGliederung(BUCH, zusammenfassung, ohneInhalt)
    expect(g.befunde).toEqual(['„Anhänge": kein Unterkapitel mit Inhalt; die Seiten 81–81 vor dem ersten Unterkapitel wurden nicht zusammengefasst.'])
  })

  it('ein gescheiterter Aufruf ist ein Befund, kein stilles Weglassen', () => {
    const ohneZweiEins = new Map(ergebnisse)
    ohneZweiEins.delete('k3')
    const g = waehleGliederung(BUCH, (e) => ohneZweiEins.get(`k${e.order}`) ?? ohneZweiEins.get(`t${e.order}`), ohneInhalt)
    expect(g.weggelassen.find((w) => w.order === 3)).toMatchObject({ grund: 'zusammenfassung_fehlt' })
    expect(g.befunde).toContain('„2.1 Erste These" (S. 31–45) fehlt in der Gliederung: keine Zusammenfassung.')
  })

  it('ein Teil ohne eigene Zusammenfassung bleibt als Überschrift, solange ein Unterkapitel bleibt', () => {
    const ohneTeil = new Map(ergebnisse)
    ohneTeil.delete('t2')
    const g = waehleGliederung(BUCH, (e) => ohneTeil.get(`k${e.order}`) ?? ohneTeil.get(`t${e.order}`), ohneInhalt)
    expect(g.behalten.map((e) => e.order)).toEqual([1, 2, 3, 4, 9])
    expect(g.befunde).toContain('„2. Thesen" (S. 31–60): ohne Zusammenfassung; steht in der Gliederung, weil Unterkapitel Inhalt haben.')
  })
})

describe('kapitelOhneInhalt / schluesselVon', () => {
  it('ein überlanges Kapitel zählt nur, wenn alle Abschnitte ohne Inhalt sind', () => {
    const abschnitte = new Map([[5, ['k5-1', 'k5-2']]])
    expect([...kapitelOhneInhalt(BUCH, abschnitte, new Set(['k5-1']))]).toEqual([])
    expect([...kapitelOhneInhalt(BUCH, abschnitte, new Set(['k5-1', 'k5-2']))]).toEqual([5])
    expect(schluesselVon(BUCH[4], abschnitte)).toBe('t5')
    expect(schluesselVon(BUCH[4], KEINE_ABSCHNITTE)).toBe('k5')
    expect(schluesselVon(BUCH[1], KEINE_ABSCHNITTE)).toBe('t2')
  })
})

describe('teilHatInhalt / teilBlock', () => {
  const seiten = Array.from({ length: 102 }, (_, i) => ({ nr: i + 1, text: `Text Seite ${i + 1}` }))
  const ergebnisse = new Map([['k3', Z('Drei.')], ['k5-2', Z('Zweiter Abschnitt.')]])

  it('ein Teil braucht mindestens einen Bestandteil mit Zusammenfassung', () => {
    expect(teilHatInhalt(BUCH, 1, ergebnisse, undefined)).toBe(true)
    expect(teilHatInhalt(BUCH, 5, ergebnisse, undefined)).toBe(false)
    expect(teilHatInhalt(BUCH, 4, ergebnisse, ['k5-1', 'k5-2'])).toBe(true)
    expect(teilHatInhalt(BUCH, 4, ergebnisse, ['k5-1'])).toBe(false)
  })

  it('der Block nennt nur Bestandteile mit Zusammenfassung', () => {
    const block = teilBlock(BUCH, 1, ergebnisse, undefined, seiten)
    expect(block).toContain('2.1 Erste These (S. 31–45)\nDrei.')
    expect(block).not.toContain('2.2 Zweite These')
    expect(block).not.toContain('ohne Zusammenfassung')
    const abschnitte = teilBlock(BUCH, 4, ergebnisse, ['k5-1', 'k5-2'], seiten)
    expect(abschnitte).toContain('#### Abschnitt k5-2\nZweiter Abschnitt.')
    expect(abschnitte).not.toContain('k5-1')
  })
})
