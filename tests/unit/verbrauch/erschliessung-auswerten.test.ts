/** Welle K7: Verbrauch der Erschliessung je Schritt verdichten. */
import { describe, expect, it } from 'vitest'
import { erschliessungAuswerten, type ErschliessungEintrag } from '@/lib/verbrauch/erschliessung-auswerten'
import type { VerbrauchAufruf } from '@/lib/verbrauch/erschliessung-typen'

function aufruf(id: string, ueber: Partial<VerbrauchAufruf> = {}): VerbrauchAufruf {
  return {
    prozessId: id, zeit: '2026-11-30T09:00:00.000Z', angabe: true, kostenStatus: 'bekannt', kostenUsd: 0.01, tokens: 100, ausSpeicher: false,
    zeilen: [{ zweck: 'template_transform', modell: 'm1', einheit: 'tokens', menge: 100, promptTokens: 80, completionTokens: 20, kostenUsd: 0.01, gescheitert: false }],
    ...ueber,
  }
}
const eintrag = (jobId: string, schritt: ErschliessungEintrag['schritt'], zeit: string, aufrufe: VerbrauchAufruf[]): ErschliessungEintrag => ({ jobId, schritt, zeit, aufrufe })

describe('erschliessungAuswerten', () => {
  it('liefert ohne Eintraege leere Summen und keine Zeit', () => {
    expect(erschliessungAuswerten([])).toMatchObject({ schritte: [], von: null, bis: null, gesamt: { jobs: 0, aufrufe: 0, kostenUsd: null, kostenStatus: null } })
  })

  it('bildet eine Zeile je Schritt in fester Reihenfolge und zaehlt Jobs einmal', () => {
    const ocr = aufruf('p1', { kostenUsd: 0.08, tokens: 0, zeilen: [{ zweck: 'mistral_ocr', modell: 'ocr', einheit: 'seiten', menge: 80, promptTokens: null, completionTokens: null, kostenUsd: 0.08, gescheitert: false }] })
    const a = erschliessungAuswerten([
      eintrag('j1', 'transformation', '2026-11-30T09:02:00.000Z', [aufruf('p2'), aufruf('p3')]),
      eintrag('j1', 'extraktion', '2026-11-30T09:01:00.000Z', [ocr]),
      eintrag('j2', 'transformation', '2026-11-30T09:05:00.000Z', [aufruf('p4')]),
    ])
    expect(a.schritte.map((s) => s.schritt)).toEqual(['extraktion', 'transformation'])
    expect(a.schritte[0]).toMatchObject({ jobs: 1, seiten: 80, kostenUsd: 0.08, kostenStatus: 'bekannt' })
    expect(a.schritte[1]).toMatchObject({ jobs: 2, aufrufe: 3, tokens: 300, kostenUsd: 0.03 })
    expect(a.gesamt).toMatchObject({ jobs: 2, aufrufe: 4, kostenUsd: 0.11, kostenStatus: 'bekannt' })
    expect(a).toMatchObject({ von: '2026-11-30T09:01:00.000Z', bis: '2026-11-30T09:05:00.000Z' })
  })

  it('zaehlt gescheiterte Aufrufe mit ihren Kosten', () => {
    const kaputt = aufruf('p1', { zeilen: [{ zweck: 'template_transform', modell: 'm1', einheit: 'tokens', menge: 100, promptTokens: 80, completionTokens: 20, kostenUsd: 0.01, gescheitert: true }] })
    const a = erschliessungAuswerten([eintrag('j1', 'transformation', '2026-11-30T09:00:00.000Z', [kaputt, aufruf('p2')])])
    expect(a.schritte[0]).toMatchObject({ gescheitert: 1, kostenUsd: 0.02 })
    expect(a.gesamt.gescheitert).toBe(1)
  })

  it('macht aus einem Schritt ohne Preis eine Untergrenze fuer die Gesamtsumme', () => {
    const ohne = aufruf('p9', { angabe: false, kostenStatus: null, kostenUsd: null, tokens: null, ausSpeicher: null, zeilen: [] })
    const a = erschliessungAuswerten([
      eintrag('j1', 'transformation', '2026-11-30T09:00:00.000Z', [aufruf('p1')]),
      eintrag('j1', 'extraktion', '2026-11-30T09:00:00.000Z', [ohne]),
    ])
    expect(a.schritte.find((s) => s.schritt === 'extraktion')).toMatchObject({ kostenStatus: 'unbekannt', kostenUsd: null, ohneAngabe: 1 })
    expect(a.gesamt).toMatchObject({ kostenStatus: 'untergrenze', kostenUsd: 0.01, ohneAngabe: 1 })
  })
})
