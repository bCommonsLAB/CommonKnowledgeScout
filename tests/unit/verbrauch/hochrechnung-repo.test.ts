/** Welle K5: Hochrechnung speichern — ein neuer Lauf ersetzt den vorigen, nie Gemessenes. */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { VerbrauchHochrechnung } from '@/lib/verbrauch/hochrechnung-typen'

interface Doc { jobId: string; schritt: string; herkunft: string; nachtragLauf?: string; aufrufe: unknown[] }
const h = vi.hoisted(() => ({ docs: [] as Doc[], schritte: [] as string[], loeschenScheitert: false, einfuegenScheitert: false }))

/** Filter der Funktionen unter Test: herkunft und `nachtragLauf: { $ne }`. */
function passt(doc: Doc, filter: { herkunft?: string; nachtragLauf?: { $ne: string } }): boolean {
  if (filter.herkunft !== undefined && doc.herkunft !== filter.herkunft) return false
  return filter.nachtragLauf === undefined || doc.nachtragLauf !== filter.nachtragLauf.$ne
}
vi.mock('@/lib/mongodb-service', () => ({
  getCollection: async () => ({
    createIndex: async () => 'ok',
    insertMany: async (neu: Doc[]) => {
      h.schritte.push('insertMany')
      if (h.einfuegenScheitert) throw new Error('Schreiben abgelehnt')
      h.docs.push(...neu)
    },
    distinct: async (feld: string, filter: Parameters<typeof passt>[1]) => [...new Set(h.docs.filter((d) => passt(d, filter)).map((d) => (feld === 'nachtragLauf' ? d.nachtragLauf : undefined)))],
    deleteMany: async (filter: Parameters<typeof passt>[1]) => {
      h.schritte.push('deleteMany')
      if (h.loeschenScheitert) throw new Error('Verbindung weg')
      const vorher = h.docs.length
      h.docs = h.docs.filter((d) => !passt(d, filter))
      return { deletedCount: vorher - h.docs.length }
    },
  }),
}))

import { ersetzeHochrechnung, hochrechnungJobId } from '@/lib/repositories/erschliessung-hochrechnung-repo'

const posten = (lauf: string, ueber: Partial<VerbrauchHochrechnung> = {}): VerbrauchHochrechnung => ({
  lauf, datum: '2026-11-30T12:00:00.000Z', art: 'pdf', einheit: 'seiten', menge: 100, dokumente: 2, preisJeEinheitUsd: 0.001, kostenUsd: 0.1,
  ohneModell: false, stichprobe: { zeilen: 5, jobs: 5, menge: 286, libraries: 3 }, ...ueber,
})
const GEMESSEN: Doc = { jobId: 'job-1', schritt: 'extraktion', herkunft: 'gemessen', aufrufe: [{ prozessId: 'p1' }] }
const ALT: Doc = { jobId: 'nachtrag:alt:pdf:seiten', schritt: 'extraktion', herkunft: 'hochgerechnet', nachtragLauf: 'alt', aufrufe: [] }

describe('ersetzeHochrechnung', () => {
  beforeEach(() => {
    h.docs = [{ ...GEMESSEN }, { ...ALT }]
    h.schritte = []
    h.loeschenScheitert = false
    h.einfuegenScheitert = false
  })

  it('schreibt erst die neuen Posten und entfernt dann die des Vorgaengers; Gemessenes bleibt', async () => {
    const e = await ersetzeHochrechnung('lib-1', 'neu', [
      { schritt: 'extraktion', hochrechnung: posten('neu') },
      { schritt: 'extraktion', hochrechnung: posten('neu', { einheit: 'dokumente' }) },
    ])
    expect(h.schritte).toEqual(['insertMany', 'deleteMany'])
    expect(e).toEqual({ geschrieben: 2, ersetzt: 1, ersetzteLaeufe: ['alt'] })
    expect(h.docs.map((d) => [d.herkunft, d.jobId])).toEqual([
      ['gemessen', 'job-1'], ['hochgerechnet', 'nachtrag:neu:pdf:seiten'], ['hochgerechnet', 'nachtrag:neu:pdf:dokumente'],
    ])
    expect(h.docs[0]).toEqual(GEMESSEN)
    expect(h.docs[1]).toMatchObject({ herkunft: 'hochgerechnet', nachtragLauf: 'neu', aufrufe: [], sourceItemId: null, zeit: '2026-11-30T12:00:00.000Z', hochrechnung: { lauf: 'neu', kostenUsd: 0.1 } })
  })

  it('ein Lauf ohne Posten entfernt den Vorgaenger ebenfalls', async () => {
    expect(await ersetzeHochrechnung('lib-1', 'neu', [])).toEqual({ geschrieben: 0, ersetzt: 1, ersetzteLaeufe: ['alt'] })
    expect(h.docs).toEqual([GEMESSEN])
  })

  it('laesst die alte Schaetzung stehen, wenn das Schreiben scheitert', async () => {
    h.einfuegenScheitert = true
    await expect(ersetzeHochrechnung('lib-1', 'neu', [{ schritt: 'extraktion', hochrechnung: posten('neu') }])).rejects.toThrow('Schreiben abgelehnt')
    expect(h.schritte).toEqual(['insertMany'])
    expect(h.docs).toEqual([GEMESSEN, ALT])
  })

  it('sagt es laut, wenn nach dem Schreiben das Entfernen scheitert', async () => {
    h.loeschenScheitert = true
    await expect(ersetzeHochrechnung('lib-1', 'neu', [{ schritt: 'extraktion', hochrechnung: posten('neu') }])).rejects.toThrow(/liessen sich nicht entfernen.*Verbindung weg/)
    expect(h.docs).toHaveLength(3)
  })

  it('weist Posten eines anderen Laufs ab und bildet eindeutige Kennungen', async () => {
    await expect(ersetzeHochrechnung('lib-1', 'neu', [{ schritt: 'extraktion', hochrechnung: posten('anderer') }])).rejects.toThrow(/gehoert zu Lauf/)
    expect(hochrechnungJobId({ lauf: 'l1', art: null, einheit: 'dokumente' })).toBe('nachtrag:l1:alle:dokumente')
  })
})
