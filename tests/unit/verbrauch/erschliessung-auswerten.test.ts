/** Welle K7: Verbrauch der Erschliessung je Schritt verdichten. */
import { describe, expect, it } from 'vitest'
import { erschliessungAuswerten, type ErschliessungEintrag } from '@/lib/verbrauch/erschliessung-auswerten'
import type { VerbrauchAufruf } from '@/lib/verbrauch/erschliessung-typen'
import type { VerbrauchHochrechnung } from '@/lib/verbrauch/hochrechnung-typen'

function aufruf(id: string, ueber: Partial<VerbrauchAufruf> = {}): VerbrauchAufruf {
  return {
    prozessId: id, zeit: '2026-11-30T09:00:00.000Z', angabe: true, kostenStatus: 'bekannt', kostenUsd: 0.01, tokens: 100, ausSpeicher: false,
    zeilen: [{ zweck: 'template_transform', modell: 'm1', einheit: 'tokens', menge: 100, promptTokens: 80, completionTokens: 20, kostenUsd: 0.01, gescheitert: false }],
    ...ueber,
  }
}
const eintrag = (jobId: string, schritt: ErschliessungEintrag['schritt'], zeit: string, aufrufe: VerbrauchAufruf[]): ErschliessungEintrag => ({ jobId, schritt, zeit, aufrufe })

describe('Quelldateien statt Laeufe', () => {
  it('zaehlt je Schritt verschiedene Quelldateien und getrennt die Jobs ohne Quell-Kennung', () => {
    const lauf = (jobId: string, schritt: 'extraktion' | 'transformation', sourceItemId?: string | null) => ({ jobId, schritt, sourceItemId, zeit: '2026-11-30T09:00:00.000Z', aufrufe: [] })
    const a = erschliessungAuswerten([
      lauf('j1', 'extraktion', 'datei-a'), lauf('j2', 'extraktion', 'datei-a'), lauf('j3', 'extraktion', 'datei-b'),
      lauf('j4', 'extraktion', null), lauf('j5', 'extraktion'), lauf('j1', 'transformation', 'datei-a'),
    ])
    expect(a.schritte.map((s) => [s.schritt, s.jobs, s.quellen, s.jobsOhneQuelle])).toEqual([['extraktion', 5, 2, 2], ['transformation', 1, 1, 0]])
    // Ueber alle Schritte: zwei Dateien, zwei Jobs ohne Quelle — nie zu einer Zahl addiert.
    expect(a.gesamt).toMatchObject({ jobs: 5, quellen: 2, jobsOhneQuelle: 2 })
  })
})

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

describe('erschliessungAuswerten mit Hochrechnung (K5)', () => {
  const posten = (lauf: string, datum: string, kostenUsd: number, dokumente: number): VerbrauchHochrechnung => ({
    lauf, datum, art: null, einheit: 'dokumente', menge: dokumente, dokumente, preisJeEinheitUsd: kostenUsd / dokumente, kostenUsd, ohneModell: false,
    stichprobe: { zeilen: 0, jobs: 4, menge: 4, libraries: 2 },
  })
  const geschaetzt = (schritt: ErschliessungEintrag['schritt'], h: VerbrauchHochrechnung): ErschliessungEintrag => ({ jobId: `nachtrag:${h.lauf}:alle:dokumente`, schritt, zeit: h.datum, aufrufe: [], herkunft: 'hochgerechnet', hochrechnung: h })
  const GEMESSEN = eintrag('j1', 'transformation', '2026-11-30T09:00:00.000Z', [aufruf('p1')])

  it('ohne Hochrechnung: kein Betrag (null), alles Gezeigte ist gemessen', () => {
    const a = erschliessungAuswerten([GEMESSEN])
    expect(a.hochrechnungVom).toBeNull()
    expect(a.gesamt).toMatchObject({ kostenUsd: 0.01, hochgerechnetUsd: null, hochgerechnetDokumente: 0, gemessenAnteil: 1 })
    expect(a.schritte[0]).toMatchObject({ hochgerechnetUsd: null, posten: [] })
  })

  it('fuehrt Hochgerechnetes neben dem Gemessenen — die gemessene Summe bleibt gemessen', () => {
    const a = erschliessungAuswerten([
      GEMESSEN,
      geschaetzt('transformation', posten('l1', '2026-12-01T08:00:00.000Z', 0.03, 3)),
      geschaetzt('einbettung', posten('l1', '2026-12-01T08:00:00.000Z', 0.06, 12)),
    ])
    expect(a.gesamt).toMatchObject({ kostenUsd: 0.01, kostenStatus: 'bekannt', jobs: 1, aufrufe: 1, hochgerechnetUsd: 0.09, hochgerechnetDokumente: 15 })
    expect(a.gesamt.gemessenAnteil).toBeCloseTo(0.1)
    expect(a.schritte.map((s) => [s.schritt, s.kostenUsd, s.hochgerechnetUsd, s.jobs, s.gemessenAnteilMindestens])).toEqual([['transformation', 0.01, 0.03, 1, false], ['einbettung', null, 0.06, 0, false]])
    expect(a.schritte[0].gemessenAnteil).toBeCloseTo(0.25)
    // Ein Schritt, den es nur als Schaetzung gibt: nichts gemessen, Anteil 0.
    expect(a.schritte[1]).toMatchObject({ kostenStatus: null, aufrufe: 0, gemessenAnteil: 0, posten: [expect.objectContaining({ dokumente: 12 })] })
    // „Gemessen seit" richtet sich nur nach Messwerten.
    expect(a).toMatchObject({ von: '2026-11-30T09:00:00.000Z', bis: '2026-11-30T09:00:00.000Z', hochrechnungVom: '2026-12-01T08:00:00.000Z' })
  })

  it('zaehlt bei mehreren Laeufen nur den juengsten', () => {
    const a = erschliessungAuswerten([
      geschaetzt('einbettung', posten('alt', '2026-12-01T08:00:00.000Z', 5, 100)),
      geschaetzt('einbettung', posten('neu', '2026-12-02T08:00:00.000Z', 0.06, 12)),
    ])
    expect(a.gesamt).toMatchObject({ hochgerechnetUsd: 0.06, hochgerechnetDokumente: 12, kostenUsd: null, gemessenAnteil: 0 })
    expect(a.hochrechnungVom).toBe('2026-12-02T08:00:00.000Z')
  })

  it('nennt keinen Anteil, wenn kein Betrag bekannt ist, und wirft bei hochgerechnet ohne Block', () => {
    expect(erschliessungAuswerten([geschaetzt('extraktion', { ...posten('l1', '2026-12-01T08:00:00.000Z', 1, 2), kostenUsd: 0, ohneModell: true })]).gesamt)
      .toMatchObject({ hochgerechnetUsd: 0, gemessenAnteil: null })
    expect(() => erschliessungAuswerten([{ ...GEMESSEN, herkunft: 'hochgerechnet' }])).toThrow(/ohne Block hochrechnung/)
    expect(() => erschliessungAuswerten([{ ...GEMESSEN, herkunft: 'verteilt' }])).toThrow(/gehoert nicht/)
  })

  it('nennt keinen Anteil, wenn der gemessene Betrag unbekannt ist — nie 0 aus null', () => {
    const ohnePreis = eintrag('j1', 'transformation', '2026-11-30T09:00:00.000Z', [aufruf('p1', { kostenStatus: 'unbekannt', kostenUsd: null })])
    const a = erschliessungAuswerten([ohnePreis, geschaetzt('transformation', posten('l1', '2026-12-01T08:00:00.000Z', 0.03, 3))])
    expect(a.gesamt).toMatchObject({ kostenUsd: null, kostenStatus: 'unbekannt', hochgerechnetUsd: 0.03, gemessenAnteil: null, gemessenAnteilMindestens: false })
    expect(a.schritte[0]).toMatchObject({ gemessenAnteil: null })
  })

  it('kennzeichnet den Anteil als Untergrenze, wenn der gemessene Betrag eine ist', () => {
    const teils = eintrag('j1', 'transformation', '2026-11-30T09:00:00.000Z', [aufruf('p1'), aufruf('p2', { kostenStatus: 'unbekannt', kostenUsd: null })])
    const a = erschliessungAuswerten([teils, geschaetzt('transformation', posten('l1', '2026-12-01T08:00:00.000Z', 0.03, 3))])
    expect(a.gesamt).toMatchObject({ kostenStatus: 'untergrenze', gemessenAnteil: 0.25, gemessenAnteilMindestens: true })
  })

  it('nimmt bei gleichem Datum den Lauf mit der groesseren Kennung und nennt die juengste Aenderung am Gemessenen', () => {
    const a = erschliessungAuswerten([
      { ...GEMESSEN, updatedAt: '2026-12-05T10:00:00.000Z' },
      geschaetzt('einbettung', posten('20261201T080000-aaaa', '2026-12-01T08:00:00.000Z', 5, 100)),
      geschaetzt('einbettung', posten('20261201T080000-bbbb', '2026-12-01T08:00:00.000Z', 0.06, 12)),
    ])
    expect(a.gesamt.hochgerechnetUsd).toBe(0.06)
    expect(a.gemessenZuletzt).toBe('2026-12-05T10:00:00.000Z')
  })
})
