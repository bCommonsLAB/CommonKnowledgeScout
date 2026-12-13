/**
 * Seitenlücken schließen: Verhalten der bisherigen Sicherung aus der
 * Template-Phase, jetzt als reine Funktion. Bei Buch-Vorlagen
 * (chapters_from_source: true) ruft die Template-Phase sie nicht auf: Dort
 * sind Lücken die weggelassenen Einträge.
 */
import { describe, expect, it } from 'vitest'
import { schliesseSeitenluecken } from '@/lib/external-jobs/kapitel-seitenluecken'

describe('schliesseSeitenluecken', () => {
  it('zieht das Ende bis vor den Beginn des nächsten Kapitels und ergänzt pageCount', () => {
    const k = [
      { title: 'A', order: 1, startPage: 1, endPage: 4 },
      { title: 'B', order: 2, startPage: 10, endPage: 12 },
    ]
    schliesseSeitenluecken(k)
    expect(k[0]).toMatchObject({ endPage: 9, pageCount: 9 })
    expect(k[1]).toEqual({ title: 'B', order: 2, startPage: 10, endPage: 12 })
  })

  it('richtet sich nach order, nicht nach der Reihenfolge der Liste', () => {
    const k = [
      { title: 'B', order: 2, startPage: 10, endPage: 12 },
      { title: 'A', order: 1, startPage: 1, endPage: 4 },
    ]
    schliesseSeitenluecken(k)
    expect(k[1].endPage).toBe(9)
  })

  it('lässt anschließende und überlappende Bereiche, fehlende Seiten und ein einzelnes Kapitel in Ruhe', () => {
    const k = [
      { title: 'Teil', order: 1, startPage: 1, endPage: 20, pageCount: 20 },
      { title: 'Kapitel', order: 2, startPage: 1, endPage: 8 },
      { title: 'Ohne Seiten', order: 3 },
    ]
    schliesseSeitenluecken(k)
    expect(k[0]).toMatchObject({ endPage: 20, pageCount: 20 })
    expect(k[1]).toMatchObject({ endPage: 8, pageCount: 8 })
    const einzeln = [{ title: 'A', startPage: 1, endPage: 2 }]
    schliesseSeitenluecken(einzeln)
    expect(einzeln[0]).toEqual({ title: 'A', startPage: 1, endPage: 2 })
  })
})
