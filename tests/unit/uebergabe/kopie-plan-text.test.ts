/** @fileoverview BR7: Plan der Kopie in Worten — ehrlich, was mitgeht und was nicht. */
import { describe, expect, it } from 'vitest'
import { kopiePlanAlsZeilen } from '@/lib/uebergabe/kopie-plan-text'
import type { TransferPlan } from '@/lib/shadow-twin/transfer-family'

const PLAN: TransferPlan = {
  quelle: { sourceId: 'q', name: 'Interview.m4a', pfad: 'Interview.m4a', groesse: 12_400_000 },
  ziel: { libraryName: 'Wir-Raum', ordnerPfad: 'Interviews', pfad: 'Interviews/Interview.m4a', adresse: null },
  familie: { twinDokument: true, transkript: true, transformationen: 2, sprachen: ['de'] },
  verweisDatei: 'Verweis – Interview.m4a.md',
  herkunft: 'behalten',
}

describe('kopiePlanAlsZeilen', () => {
  it('nennt Quelle, Transkript, Transformationen, und was NICHT mitgeht', () => {
    const texte = kopiePlanAlsZeilen(PLAN).map((z) => `${z.art}: ${z.text}`)
    expect(texte[0]).toBe('mit: Quelle „Interview.m4a“ (12,4 MB) nach „Wir-Raum“: Interviews/Interview.m4a')
    expect(texte).toContain('mit: Transkript (mit Segmenten, falls vorhanden)')
    expect(texte).toContain('mit: 2 Transformationen')
    expect(texte.some((t) => t.startsWith('ohne: Seitenbilder'))).toBe(true)
    expect(texte.some((t) => t.startsWith('ohne: Suchindex'))).toBe(true)
    expect(texte.at(-1)).toMatch(/Original bleibt hier.*Verweis – Interview\.m4a\.md/)
  })

  it('ohne Twin-Dokument: nur die Datei', () => {
    const texte = kopiePlanAlsZeilen({ ...PLAN, familie: { twinDokument: false, transkript: false, transformationen: 0, sprachen: [] } }).map((z) => z.text)
    expect(texte).toContain('Keine Aufbereitung vorhanden — es wird nur die Datei kopiert.')
    expect(texte.some((t) => t.startsWith('Transkript'))).toBe(false)
  })
})
