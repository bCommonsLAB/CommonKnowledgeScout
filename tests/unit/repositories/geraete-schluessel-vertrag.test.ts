/**
 * Contract-Test `geraete_schluessel` (Welle O4): dieselben Faelle ueber die
 * Fassade, gegen MongoDB (Attrappe) und PostgreSQL (PGlite, optional Server).
 * Siehe `vertrag-treiber.ts`.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/mongodb-service', async () => (await import('../db/mongo-attrappe')).mongoServiceAttrappe())
vi.mock('@/lib/db/postgres', async (original) => (await import('./pg-zustand')).postgresMitTestDatenbank(await original()))

import { geraeteSchluessel, type GeraeteAnfrage } from '@/lib/repositories/geraete-schluessel-repo'
import { vertragsTreiber } from './vertrag-treiber'

const T0 = new Date('2026-12-07T10:00:00.000Z')
const minuten = (n: number) => new Date(T0.getTime() + n * 60_000)
const hex = (z: string) => z.repeat(64)

function anfrage(kennung: string, ueber: Partial<GeraeteAnfrage> = {}): GeraeteAnfrage {
  return {
    kennung, userEmail: 'person@example.org', geraetName: `Rechner ${kennung}`, codeHash: hex(kennung[0]),
    challenge: 'c'.repeat(43), codeGueltigBis: minuten(5), angelegtAm: T0, ...ueber,
  }
}

describe.each(vertragsTreiber(['geraete_schluessel']))('geraete_schluessel: $name', (treiber) => {
  beforeAll(() => treiber.oeffnen(), 60_000)
  afterAll(() => treiber.schliessen())
  beforeEach(() => treiber.leeren())

  it('eine offene Anfrage wird gefunden, ist aber noch kein Geraet', async () => {
    const s = await geraeteSchluessel()
    await s.anfrageAnlegen(anfrage('a000000000000001'))
    expect(await s.anfrageFinden(hex('a'))).toEqual(anfrage('a000000000000001'))
    expect(await s.liste('person@example.org')).toEqual([])
    expect(await s.anfrageFinden(hex('f'))).toBeNull()
  })

  it('Einloesen geht genau einmal; danach zaehlt nur der Schluessel', async () => {
    const s = await geraeteSchluessel()
    await s.anfrageAnlegen(anfrage('a000000000000001'))
    expect(await s.aktivieren('a000000000000001', hex('a'), hex('1'), minuten(1))).toBe(true)
    expect(await s.aktivieren('a000000000000001', hex('a'), hex('2'), minuten(1))).toBe(false)
    expect(await s.anfrageFinden(hex('a'))).toBeNull()
    expect(await s.inhaber(hex('1'))).toEqual({ kennung: 'a000000000000001', userEmail: 'person@example.org' })
    expect(await s.inhaber(hex('2'))).toBeNull()
    expect(await s.liste('person@example.org')).toEqual([
      { kennung: 'a000000000000001', geraetName: 'Rechner a000000000000001', angelegtAm: T0, zuletztBenutzt: minuten(1) },
    ])
  })

  it('benutzt vermerkt den Zeitpunkt; Liste nur eigene Geraete, aelteste zuerst', async () => {
    const s = await geraeteSchluessel()
    await s.anfrageAnlegen(anfrage('b000000000000002', { angelegtAm: minuten(2) }))
    await s.anfrageAnlegen(anfrage('a000000000000001'))
    await s.anfrageAnlegen(anfrage('c000000000000003', { userEmail: 'andere@example.org' }))
    await s.aktivieren('b000000000000002', hex('b'), hex('2'), minuten(3))
    await s.aktivieren('a000000000000001', hex('a'), hex('1'), minuten(3))
    await s.aktivieren('c000000000000003', hex('c'), hex('3'), minuten(3))
    await s.benutzt('a000000000000001', minuten(9))
    const liste = await s.liste('person@example.org')
    expect(liste.map((g) => g.kennung)).toEqual(['a000000000000001', 'b000000000000002'])
    expect(liste[0].zuletztBenutzt).toEqual(minuten(9))
  })

  it('Widerruf trifft nur das eigene Geraet; danach ist der Schluessel ungueltig', async () => {
    const s = await geraeteSchluessel()
    await s.anfrageAnlegen(anfrage('a000000000000001'))
    await s.aktivieren('a000000000000001', hex('a'), hex('1'), minuten(1))
    expect(await s.entfernen('andere@example.org', 'a000000000000001')).toBe(false)
    expect(await s.inhaber(hex('1'))).not.toBeNull()
    expect(await s.entfernen('person@example.org', 'a000000000000001')).toBe(true)
    expect(await s.inhaber(hex('1'))).toBeNull()
    expect(await s.entfernen('person@example.org', 'a000000000000001')).toBe(false)
  })

  it('raeumt abgelaufene, nie eingeloeste Anfragen weg, aktive Geraete bleiben', async () => {
    const s = await geraeteSchluessel()
    await s.anfrageAnlegen(anfrage('a000000000000001'))
    await s.anfrageAnlegen(anfrage('b000000000000002', { codeGueltigBis: minuten(20) }))
    await s.anfrageAnlegen(anfrage('c000000000000003'))
    await s.aktivieren('c000000000000003', hex('c'), hex('3'), minuten(1))
    expect(await s.abgelaufeneEntfernen(minuten(10))).toBe(1)
    expect(await s.anfrageFinden(hex('a'))).toBeNull()
    expect(await s.anfrageFinden(hex('b'))).not.toBeNull()
    expect(await s.inhaber(hex('3'))).not.toBeNull()
  })
})
