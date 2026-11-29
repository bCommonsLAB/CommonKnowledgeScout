/**
 * Speicher je Library: Sammlungen zuordnen, Monatskosten nach Groesse teilen.
 */

import { describe, expect, it } from 'vitest'
import { kostenAufteilen, ROLLE_VEKTOREN, speicherZuordnen, type LibraryKennung, type SammlungStat } from '@/lib/speicher/zuordnen'

const s = (name: string, speicherBytes: number, indexBytes = 0, dokumente = 1): SammlungStat => ({ name, dokumente, datenBytes: speicherBytes * 3, speicherBytes, indexBytes })

const LIBS: LibraryKennung[] = [
  { id: 'lib-a', label: 'A', ownerEmail: 'owner@example.org', vektorSammlung: 'doc_meta__lib-a' },
  { id: 'lib b', label: 'B', ownerEmail: 'owner@example.org', vektorSammlung: 'eigener_name' },
  { id: 'lib-c', label: 'C', ownerEmail: 'andere@example.org', vektorSammlung: null },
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
      { id: 'x', label: 'X', ownerEmail: 'o@example.org', vektorSammlung: 'geteilt' },
      { id: 'y', label: 'Y', ownerEmail: 'o@example.org', vektorSammlung: 'geteilt' },
    ])
    expect(doppelt.mehrfachBeansprucht).toEqual([{ name: 'geteilt', libraryIds: ['x', 'y'] }])
    expect(doppelt.verwaist).toHaveLength(1)
    expect(doppelt.summe.libraries).toBe(0)
  })
})

describe('kostenAufteilen', () => {
  const libs = [
    { library: LIBS[0], belegtBytes: 750 },
    { library: LIBS[1], belegtBytes: 250 },
  ]

  it('teilt im Verhältnis des belegten Platzes', () => {
    expect(kostenAufteilen(libs, 120)).toEqual([
      { libraryId: 'lib-a', anteil: 0.75, kosten: 90 },
      { libraryId: 'lib b', anteil: 0.25, kosten: 30 },
    ])
  })

  it('ohne Monatskosten nur Anteile; ohne Belegung keine Anteile', () => {
    expect(kostenAufteilen(libs, null).map((a) => a.kosten)).toEqual([null, null])
    expect(kostenAufteilen([{ library: LIBS[2], belegtBytes: 0 }], 100)).toEqual([])
  })

  it('unbrauchbare Kosten sind ein Fehler', () => {
    expect(() => kostenAufteilen(libs, -1)).toThrow(/Monatskosten/)
    expect(() => kostenAufteilen(libs, Number.NaN)).toThrow(/Monatskosten/)
  })
})
