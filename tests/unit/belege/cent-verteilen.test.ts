/** Welle K6 (Nachbesserung): Betraege in ganzen Cent aufteilen — die Teile ergeben genau den Betrag. */
import { describe, expect, it } from 'vitest'
import { belegMonatsBetraege } from '@/lib/belege/beleg-monate'
import { ausCent, inCent, verteileCent } from '@/lib/belege/cent-verteilen'

const summe = (teile: ReadonlyArray<number>): number => teile.reduce((s, x) => s + x, 0)

describe('verteileCent', () => {
  it('die Teile ergeben genau den Betrag; der Rest geht an die groessten Reste, bei Gleichstand an den frueheren', () => {
    expect(verteileCent(100, [1, 1, 1])).toEqual([34, 33, 33])
    expect(verteileCent(1000, [1, 1, 1])).toEqual([334, 333, 333])
    expect(verteileCent(100, [2, 1])).toEqual([67, 33])
    expect(verteileCent(1, [1, 1, 1, 1])).toEqual([1, 0, 0, 0])
    expect(verteileCent(0, [3, 1])).toEqual([0, 0])
    for (const [betrag, gewichte] of [[12345, [16 / 30, 14 / 31]], [99999, [1, 2, 3, 4, 5, 6, 7]], [7, [0.1, 0.2, 0.7]]] as Array<[number, number[]]>) {
      expect(summe(verteileCent(betrag, gewichte))).toBe(betrag)
    }
  })
  it('ein Teil ohne Gewicht bekommt nichts, auch keinen Rundungs-Cent', () => {
    expect(verteileCent(100, [0, 1, 0, 2])).toEqual([0, 33, 0, 67])
    expect(verteileCent(1, [0, 0, 5])).toEqual([0, 0, 1])
  })
  it('ist bei jedem Aufruf gleich und lehnt Unbrauchbares ab', () => {
    expect(verteileCent(1001, [3, 3, 3])).toEqual(verteileCent(1001, [3, 3, 3]))
    expect(() => verteileCent(10.5, [1])).toThrow(/ganze Zahl/)
    expect(() => verteileCent(-1, [1])).toThrow(/ganze Zahl/)
    expect(() => verteileCent(10, [0, 0])).toThrow(/nichts aufzuteilen/)
    expect(() => verteileCent(10, [1, -1])).toThrow(/Gewichte/)
    expect(() => inCent(Number.NaN)).toThrow(/ungültiger Betrag/)
    expect(ausCent(inCent(128.4))).toBe(128.4)
  })
})

describe('belegMonatsBetraege', () => {
  it('die Monate eines Belegs ergeben genau den Beleg — auch wenn er sich nicht glatt teilt', () => {
    const jahr = belegMonatsBetraege({ von: '2026-01-01', bis: '2026-12-31', betragEur: 100 })
    expect(jahr.map((m) => m.betragEur)).toEqual([8.34, 8.34, 8.34, 8.34, 8.33, 8.33, 8.33, 8.33, 8.33, 8.33, 8.33, 8.33])
    expect(inCent(summe(jahr.map((m) => m.betragEur)))).toBe(10000)
    const schief = belegMonatsBetraege({ von: '2026-11-15', bis: '2026-12-14', betragEur: 100 })
    expect(schief).toEqual([{ monat: '2026-11', betragEur: 54.15 }, { monat: '2026-12', betragEur: 45.85 }])
    const drei = belegMonatsBetraege({ von: '2026-01-16', bis: '2026-03-15', betragEur: 0.05 })
    expect(inCent(summe(drei.map((m) => m.betragEur)))).toBe(5)
  })
})
