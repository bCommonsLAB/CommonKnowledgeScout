/**
 * Welle H6, B3: Gerätewahl der Weiche. Kein, ein, mehrere Geraete; `geraet`
 * passt nicht, ist nicht online oder bedient die Library nicht. Nur Geraete
 * der Person, widerrufene zaehlen nicht.
 */
import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/geraete/geraete-schluessel-service', () => ({
  geraeteListen: async (email: string) => email === 'person@example.org'
    ? [
        { kennung: 'aaaaaaaaaaaaaaaa', geraetName: 'Büro-PC', angelegtAm: new Date(0), zuletztBenutzt: null },
        { kennung: 'bbbbbbbbbbbbbbbb', geraetName: 'Laptop', angelegtAm: new Date(0), zuletztBenutzt: null },
      ]
    : [],
}))
vi.mock('@/lib/repositories/bruecken-auftraege-repo', () => ({
  brueckenAuftraege: async () => ({
    herzschlaege: async () => [
      { geraetKennung: 'aaaaaaaaaaaaaaaa', userEmail: 'person@example.org', letzterKontakt: new Date(Date.now() - 5_000), libraries: ['buero'] },
      { geraetKennung: 'cccccccccccccccc', userEmail: 'person@example.org', letzterKontakt: new Date(), libraries: ['buero'] },
    ],
  }),
}))

import { geraeteDerPerson, waehleGeraet, type GeraetDerPerson } from '@/lib/mcp/geraete-wahl'

const VOR = new Date('2026-12-11T08:00:00.000Z')
const A: GeraetDerPerson = { kennung: 'aaaaaaaaaaaaaaaa', geraetName: 'Büro-PC', letzterKontakt: new Date(), online: true, libraries: ['buero'] }
const B: GeraetDerPerson = { kennung: 'bbbbbbbbbbbbbbbb', geraetName: 'Laptop', letzterKontakt: new Date(), online: true, libraries: ['buero'] }

describe('geraeteDerPerson', () => {
  it('verbindet Geraete mit Herzschlag; widerrufene (ohne Schluessel) fehlen', async () => {
    const geraete = await geraeteDerPerson('person@example.org')
    expect(geraete.map((g) => [g.geraetName, g.online, g.libraries])).toEqual([
      ['Büro-PC', true, ['buero']],
      ['Laptop', false, []],
    ])
  })
})

describe('waehleGeraet', () => {
  it('genau eines online mit Ordner: dieses', () => {
    expect(waehleGeraet([A, { ...B, libraries: [] }], 'buero')).toBe(A)
  })

  it('keins online: Fehler mit letztem Kontakt', () => {
    expect(() => waehleGeraet([{ ...A, online: false, letzterKontakt: VOR }], 'buero'))
      .toThrow(/Kein Gerät für die Library buero online.*Büro-PC.*letzter Kontakt 2026-12-11T08:00:00.000Z/)
  })

  it('kein Geraet hat die Library je bedient: Fehler mit Liste der Geraete', () => {
    expect(() => waehleGeraet([{ ...A, libraries: [] }], 'buero')).toThrow(/Keines deiner Geräte.*Büro-PC/)
    expect(() => waehleGeraet([], 'buero')).toThrow(/kein Gerät mit dieser Web-Instanz verbunden/)
  })

  it('mehrere online: Fehler mit Liste, dann Wahl ueber geraet (Name oder Kennung)', () => {
    expect(() => waehleGeraet([A, B], 'buero')).toThrow(/Mehrere Geräte.*Büro-PC.*Laptop.*Parameter geraet/)
    expect(waehleGeraet([A, B], 'buero', 'laptop')).toBe(B)
    expect(waehleGeraet([A, B], 'buero', A.kennung)).toBe(A)
  })

  it('geraet passt zu keinem, ist nicht online oder bedient die Library nicht', () => {
    expect(() => waehleGeraet([A, B], 'buero', 'Tablet')).toThrow(/Kein verbundenes Gerät „Tablet“/)
    expect(() => waehleGeraet([A, { ...B, online: false }], 'buero', 'Laptop')).toThrow(/„Laptop“ ist nicht online/)
    expect(() => waehleGeraet([A, { ...B, libraries: [] }], 'buero', 'Laptop')).toThrow(/keinen geprüften Ordner/)
  })
})
