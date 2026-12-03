/**
 * Welle K6 — Speicher je Library: Sammlungen der Datenbank den Libraries zuordnen.
 */

import { describe, expect, it } from 'vitest'
import { ROLLE_VEKTOREN, speicherZuordnen, type LibraryKennung, type SammlungStat } from '@/lib/speicher/zuordnen'

const s = (name: string, speicherBytes: number, indexBytes = 0, dokumente = 1): SammlungStat => ({ name, dokumente, datenBytes: speicherBytes * 3, speicherBytes, indexBytes })

const LIBS: LibraryKennung[] = [
  { id: 'lib-a', label: 'A', vektorSammlung: 'doc_meta__lib-a' },
  { id: 'lib b', label: 'B', vektorSammlung: 'eigener_name' },
  { id: 'lib-c', label: 'C', vektorSammlung: null },
]

describe('speicherZuordnen', () => {
  const u = speicherZuordnen(
    [
      s('doc_meta__lib-a', 600, 100, 50),
      s('shadow_twins__lib-a', 200),
      s('eigener_name', 90, 10),
      s('doc_meta__abc123__lib_b', 40),
      s('neues_ding__lib-c', 5),
      s('shadow_twins__geloescht', 70),
      s('queries', 30),
    ],
    LIBS,
  )

  it('ordnet nach Config-Name und nach Suffix zu, grösste zuerst', () => {
    expect(u.libraries.map((l) => [l.library.id, l.belegtBytes])).toEqual([['lib-a', 900], ['lib b', 140], ['lib-c', 5]])
    expect(u.libraries[0].dokumente).toBe(51)
    expect(u.libraries[0].sammlungen[0]).toMatchObject({ name: 'doc_meta__lib-a', rolle: ROLLE_VEKTOREN, belegtBytes: 700 })
  })

  it('Vektor-Sammlung mit freiem Namen und bereinigte Id (per_tenant) treffen die Library', () => {
    const b = u.libraries[1].sammlungen
    expect(b.map((x) => x.name)).toEqual(['eigener_name', 'doc_meta__abc123__lib_b'])
    expect(b[0].rolle).toBe(ROLLE_VEKTOREN)
  })

  it('unbekannter Präfix bleibt sichtbar statt umbenannt', () => {
    expect(u.libraries[2].sammlungen[0]).toMatchObject({ rolle: 'neues_ding', rolleBekannt: false })
  })

  it('trennt gemeinsam und verwaist, Summen gehen auf', () => {
    expect(u.gemeinsam.map((x) => x.name)).toEqual(['queries'])
    expect(u.verwaist.map((x) => x.name)).toEqual(['shadow_twins__geloescht'])
    expect(u.summe).toEqual({ libraries: 1045, gemeinsam: 30, verwaist: 70, gesamt: 1145 })
  })

  it('eine von zwei Libraries genannte Vektor-Sammlung wird gemeldet, nicht verteilt', () => {
    const doppelt = speicherZuordnen([s('geteilt', 10)], [
      { id: 'x', label: 'X', vektorSammlung: 'geteilt' },
      { id: 'y', label: 'Y', vektorSammlung: 'geteilt' },
    ])
    expect(doppelt.mehrfachBeansprucht).toEqual([{ name: 'geteilt', libraryIds: ['x', 'y'] }])
    expect(doppelt.verwaist).toHaveLength(1)
    expect(doppelt.summe.libraries).toBe(0)
  })
})

describe('speicherZuordnen: Namensenden (K6-Nachbesserung)', () => {
  it('ohne zweiten Trenner wird nicht das erste Zeichen abgeschnitten: verwaist bleibt verwaist', () => {
    // `shadow_twins__xlib-a` gehoert zu keiner Library — auch nicht zu `lib-a` (= Name ohne sein erstes Zeichen).
    const u = speicherZuordnen([s('shadow_twins__xlib-a', 70), s('shadow_twins__lib-a', 30)], [{ id: 'lib-a', label: 'A', vektorSammlung: null }])
    expect(u.verwaist.map((x) => x.name)).toEqual(['shadow_twins__xlib-a'])
    expect(u.libraries[0].sammlungen.map((x) => x.name)).toEqual(['shadow_twins__lib-a'])
    expect(u.libraries[0].belegtBytes).toBe(30)
  })

  it('mit zweitem Trenner gilt weiter das Ende hinter dem letzten', () => {
    const u = speicherZuordnen([s('doc_meta__abc123__lib-a', 40)], [{ id: 'lib-a', label: 'A', vektorSammlung: null }])
    expect(u.libraries[0].belegtBytes).toBe(40)
  })

  it('zwei Kennungen mit demselben bereinigten Ende: gemeldet und keiner zugeschlagen', () => {
    const libs = [{ id: 'lib a', label: 'Eins', vektorSammlung: null }, { id: 'lib_a', label: 'Zwei', vektorSammlung: null }]
    const u = speicherZuordnen([s('doc_meta__lib_a', 50), s('shadow_twins__lib a', 20)], libs)
    expect(u.mehrfachBeansprucht).toEqual([{ name: 'doc_meta__lib_a', libraryIds: ['lib a', 'lib_a'] }])
    expect(u.verwaist.map((x) => x.name)).toEqual(['doc_meta__lib_a'])
    // Das unbereinigte Ende trifft nur eine Kennung und bleibt eindeutig.
    expect(u.libraries.find((l) => l.library.id === 'lib a')?.belegtBytes).toBe(20)
    expect(u.libraries.find((l) => l.library.id === 'lib_a')?.belegtBytes).toBe(0)
  })

  it('zwei lange Kennungen, die gekuerzt gleich enden, ueberschreiben sich nicht still', () => {
    const lang = 'x'.repeat(60)
    const libs = [{ id: `${lang}-eins`, label: null, vektorSammlung: null }, { id: `${lang}-zwei`, label: null, vektorSammlung: null }]
    const u = speicherZuordnen([s(`doc_meta__${lang}`, 10)], libs)
    expect(u.mehrfachBeansprucht).toHaveLength(1)
    expect(u.summe.libraries).toBe(0)
  })
})
