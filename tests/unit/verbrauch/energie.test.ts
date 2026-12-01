/**
 * Energie des Aufbauens (Owner-Entscheid 01.12.2026): Rechenregel, Speicher und
 * Wege ohne Modell, Aufrufe ohne Angabe, Hochrechnung mit und ohne gespeichertes
 * Feld, Energie je Einheit aus der Stichprobe des Preises, Anzeige.
 */
import { describe, expect, it } from 'vitest'
import { energieZeile } from '@/lib/verbrauch/admin-energie'
import { einheitspreise, findePreis, type GemessenerEintrag } from '@/lib/verbrauch/einheitspreise'
import {
  WH_PRO_MINUTE, WH_PRO_SEITE, aufrufEnergieWh, energieGesamt, energieWhJeEinheit, hochrechnungEnergie, mengeEnergieWh, postenEnergieWh,
} from '@/lib/verbrauch/energie'
import { erschliessungAuswerten, type ErschliessungEintrag } from '@/lib/verbrauch/erschliessung-auswerten'
import { summiereAufrufe, type VerbrauchAufruf, type VerbrauchZeile } from '@/lib/verbrauch/erschliessung-typen'
import { energieKurz } from '@/lib/verbrauch/format'
import { hochrechnungPlanen } from '@/lib/verbrauch/hochrechnung-planen'
import type { VerbrauchHochrechnung } from '@/lib/verbrauch/hochrechnung-typen'
import { energieAnzeige } from '@/lib/verbrauch/oeffentlich-energie'
import { WH_PRO_1000_TOKENS } from '@/lib/verbrauch/rechnen'
import { umfangspreise } from '@/lib/verbrauch/umfangspreise'

const zeile = (einheit: VerbrauchZeile['einheit'], menge: number, kostenUsd: number | null = 0.01, gescheitert = false): VerbrauchZeile =>
  ({ zweck: 'z', modell: 'm1', einheit, menge, promptTokens: null, completionTokens: null, kostenUsd, gescheitert })
const aufruf = (zeilen: VerbrauchZeile[], ueber: Partial<VerbrauchAufruf> = {}): VerbrauchAufruf =>
  ({ prozessId: 'p', zeit: '2026-12-01T09:00:00.000Z', angabe: true, kostenStatus: 'bekannt', kostenUsd: zeilen.reduce((s, z) => s + (z.kostenUsd ?? 0), 0), tokens: 0, ausSpeicher: false, zeilen, ...ueber })
const OHNE_ANGABE: VerbrauchAufruf = { prozessId: 'alt', zeit: '2026-12-01T09:00:00.000Z', angabe: false, kostenStatus: null, kostenUsd: null, tokens: null, ausSpeicher: null, zeilen: [] }
const posten = (ueber: Partial<VerbrauchHochrechnung>): VerbrauchHochrechnung => ({
  lauf: 'lauf-1', datum: '2026-12-01T12:00:00.000Z', art: null, einheit: 'dokumente', menge: 1, dokumente: 1, preisJeEinheitUsd: 0.01, kostenUsd: 0.01,
  ohneModell: false, stichprobe: { zeilen: 3, jobs: 3, menge: 3, libraries: 1 }, ...ueber,
})
const geschaetzt = (schritt: ErschliessungEintrag['schritt'], h: VerbrauchHochrechnung): ErschliessungEintrag =>
  ({ jobId: `nachtrag:${schritt}:${h.einheit}`, schritt, zeit: h.datum, aufrufe: [], herkunft: 'hochgerechnet', hochrechnung: h })

describe('Rechenregel', () => {
  it('benutzt die Konstante der Fragen fuer Tokens und 1,2 Wh je Seite und je Minute', () => {
    expect([WH_PRO_1000_TOKENS, WH_PRO_SEITE, WH_PRO_MINUTE]).toEqual([0.4, 1.2, 1.2])
    expect(mengeEnergieWh('tokens', 3000)).toBeCloseTo(1.2)
    expect(mengeEnergieWh('seiten', 80)).toBeCloseTo(96)
    expect(mengeEnergieWh('sekunden', 90)).toBeCloseTo(1.8)
  })

  it('rechnet je Aufruf: Speicher und Wege ohne Modell 0, ohne Angabe keine Zahl, Gescheitertes zaehlt', () => {
    const zeilen = [zeile('tokens', 1000), zeile('seiten', 10), zeile('sekunden', 60, null, true)]
    expect(aufrufEnergieWh(aufruf(zeilen))).toBeCloseTo(0.4 + 12 + 1.2)
    expect(aufrufEnergieWh(aufruf(zeilen, { ausSpeicher: true, kostenStatus: 'aus_speicher' }))).toBe(0)
    expect(aufrufEnergieWh(aufruf(zeilen, { kostenStatus: 'kostenlos' }))).toBe(0)
    expect(aufrufEnergieWh(OHNE_ANGABE)).toBeNull()
  })

  it('fuehrt die Energie als eigenes Feld der Summe — die Mengen eines Aufrufs aus dem Speicher zaehlen dort nicht', () => {
    const summe = summiereAufrufe([aufruf([zeile('tokens', 2000)]), aufruf([zeile('tokens', 5000)], { ausSpeicher: true, kostenStatus: 'aus_speicher', kostenUsd: 0 }), OHNE_ANGABE])
    // In `tokens` stehen beide Aufrufe, in der Energie nur der neu gerechnete.
    expect(summe).toMatchObject({ tokens: 7000, energieWh: 0.8, ohneAngabe: 1 })
    expect(energieGesamt({ ...summe, hochgerechnetEnergieWh: null, hochgerechnetEnergieUnvollstaendig: false })).toEqual({ wh: 0.8, mindestens: true })
  })
})

describe('Hochrechnung', () => {
  it('liest die Energie eines Postens: gespeichertes Feld, sonst Seiten und Sekunden aus der Menge, sonst unbekannt', () => {
    expect(postenEnergieWh(posten({ einheit: 'zeichen', menge: 5000, energieWh: 7.5 }))).toBe(7.5)
    expect(postenEnergieWh(posten({ einheit: 'seiten', menge: 100 }))).toBeCloseTo(120)
    expect(postenEnergieWh(posten({ einheit: 'sekunden', menge: 600 }))).toBeCloseTo(12)
    expect(postenEnergieWh(posten({ ohneModell: true }))).toBe(0)
    for (const einheit of ['zeichen', 'dokumente', 'artefakte'] as const) expect(postenEnergieWh(posten({ einheit }))).toBeNull()
  })

  it('summiert nur Bekanntes und sagt, wenn ein Posten fehlt', () => {
    expect(hochrechnungEnergie([])).toEqual({ hochgerechnetEnergieWh: null, hochgerechnetEnergieUnvollstaendig: false })
    expect(hochrechnungEnergie([posten({ einheit: 'seiten', menge: 10 }), posten({ einheit: 'zeichen' })])).toEqual({ hochgerechnetEnergieWh: 12, hochgerechnetEnergieUnvollstaendig: true })
    expect(hochrechnungEnergie([posten({ einheit: 'artefakte' })])).toEqual({ hochgerechnetEnergieWh: null, hochgerechnetEnergieUnvollstaendig: true })
  })

  it('wertet gemessen und hochgerechnet getrennt aus, je Schritt und gesamt', () => {
    const a = erschliessungAuswerten([
      { jobId: 'j1', schritt: 'extraktion', zeit: '2026-12-01T09:00:00.000Z', aufrufe: [aufruf([zeile('seiten', 10)])] },
      { jobId: 'j1', schritt: 'transformation', zeit: '2026-12-01T09:05:00.000Z', aufrufe: [aufruf([zeile('tokens', 5000)]), OHNE_ANGABE] },
      geschaetzt('extraktion', posten({ einheit: 'seiten', menge: 100, energieWh: 120 })),
      geschaetzt('transformation', posten({ einheit: 'zeichen', menge: 9000 })),
    ])
    expect(a.schritte[0]).toMatchObject({ schritt: 'extraktion', energieWh: 12, ohneAngabe: 0, hochgerechnetEnergieWh: 120, hochgerechnetEnergieUnvollstaendig: false })
    expect(a.schritte[1]).toMatchObject({ schritt: 'transformation', energieWh: 2, ohneAngabe: 1, hochgerechnetEnergieWh: null, hochgerechnetEnergieUnvollstaendig: true })
    expect(a.gesamt).toMatchObject({ energieWh: 14, hochgerechnetEnergieWh: 120, hochgerechnetEnergieUnvollstaendig: true })
    expect(energieGesamt(a.gesamt)).toEqual({ wh: 134, mindestens: true })
    expect(energieGesamt(a.schritte[0])).toEqual({ wh: 132, mindestens: false })
    expect(energieGesamt(a.schritte[0], true)).toEqual({ wh: 132, mindestens: true })
  })

  it('bildet die Energie je Einheit aus denselben Zeilen und demselben Nenner wie den Preis', () => {
    const eintrag = (jobId: string, schritt: GemessenerEintrag['schritt'], aufrufe: VerbrauchAufruf[]): GemessenerEintrag => ({ libraryId: 'lib-1', jobId, schritt, aufrufe })
    const preise = einheitspreise([
      // Zwei gelungene Aufrufe (3.000 und 1.000 Tokens); der aus dem Speicher und der gescheiterte zaehlen in Preis UND Energie nicht.
      eintrag('j1', 'transformation', [aufruf([zeile('tokens', 3000, 0.03)]), aufruf([zeile('tokens', 1000, 0.01)]), aufruf([zeile('tokens', 9000, 0)], { ausSpeicher: true, kostenStatus: 'aus_speicher' }), aufruf([zeile('tokens', 500, 0.01, true)])]),
      // Je Dokument (Einbettung): ein Job mit 2.000 Tokens, einer mit 4.000.
      eintrag('j2', 'einbettung', [aufruf([zeile('tokens', 2000, 0.002)])]),
      eintrag('j3', 'einbettung', [aufruf([zeile('tokens', 1000, 0.001)]), aufruf([zeile('tokens', 3000, 0.003)])]),
    ])
    const artefakt = findePreis(preise, 'transformation', null, 'artefakte')
    expect(artefakt).toMatchObject({ stichprobe: { menge: 2 } })
    expect(artefakt?.preisUsd).toBeCloseTo(0.02)
    expect(artefakt?.energieWhJeEinheit).toBeCloseTo((1.2 + 0.4) / 2)
    const dokument = findePreis(preise, 'einbettung', null, 'dokumente')
    expect(dokument?.energieWhJeEinheit).toBeCloseTo((0.8 + 1.6) / 2)
    // Je Zeichen: Energie des Aufrufs durch die Zeichen des Transkripts — derselbe Nenner wie der Preis.
    const jeZeichen = umfangspreise([{ libraryId: 'lib-1', jobId: 'j1', schritt: 'transformation', zeichen: 10000, aufrufe: [aufruf([zeile('tokens', 5000, 0.05)])] }]).preise
    expect(jeZeichen.find((p) => p.modell === null)).toMatchObject({ einheit: 'zeichen', stichprobe: { menge: 10000 } })
    expect(jeZeichen.find((p) => p.modell === null)?.energieWhJeEinheit).toBeCloseTo(2 / 10000)
  })

  it('plant Posten mit Energie: Seiten aus der Menge, Stueck aus der Stichprobe, ohne Modell 0', () => {
    const stichprobe = { zeilen: 3, jobs: 3, menge: 3, libraries: 1 }
    const quelle = (sourceId: string, sourceName: string, seiten: number | null) => ({ sourceId, sourceName, hatTranskript: true, transformationen: 0, seiten, sekunden: null, transkriptZeichen: null, transformationsModelle: [] })
    const plan = hochrechnungPlanen({
      quellen: [quelle('s1', 'a.pdf', 50), quelle('s2', 'b.pdf', null), quelle('s3', 'c.docx', null)], ingestiert: [], gemessen: new Set(), indexZeichen: new Map(), preiseZuKlein: [],
      preise: [
        // Bei Seiten gilt die feste Regel, nicht der Wert der Stichprobe.
        { schritt: 'extraktion', art: null, einheit: 'seiten', modell: null, preisUsd: 0.001, energieWhJeEinheit: 99, stichprobe },
        { schritt: 'extraktion', art: 'pdf', einheit: 'dokumente', modell: null, preisUsd: 0.05, energieWhJeEinheit: 30, stichprobe },
      ],
    })
    expect(plan.posten.map((p) => [p.einheit, p.art, p.energieWh])).toEqual([['seiten', 'pdf', 60], ['dokumente', 'pdf', 30], ['dokumente', 'office', 0]])
    expect(energieWhJeEinheit('sekunden', 99)).toBeCloseTo(0.02)
  })
})

describe('Anzeige', () => {
  it('zieht oeffentlich Gemessenes und Hochgerechnetes zusammen und sagt, was fehlt', () => {
    expect(energieAnzeige({ energieWh: null, hochgerechnetEnergieWh: null, energieUnvollstaendig: false })).toEqual({ art: 'leer' })
    expect(energieAnzeige({ energieWh: null, hochgerechnetEnergieWh: null, energieUnvollstaendig: true })).toEqual({ art: 'ohneAngabe' })
    expect(energieAnzeige({ energieWh: 96, hochgerechnetEnergieWh: 1200, energieUnvollstaendig: false })).toEqual({ art: 'wert', wh: 1296, mindestens: false })
    expect(energieAnzeige({ energieWh: 96, hochgerechnetEnergieWh: null, energieUnvollstaendig: true })).toEqual({ art: 'wert', wh: 96, mindestens: true })
    // Abgeschnitten gelesen: auch die Energie ist nur eine Untergrenze.
    expect(energieAnzeige({ energieWh: 96, hochgerechnetEnergieWh: null, energieUnvollstaendig: false }, true)).toMatchObject({ mindestens: true })
  })

  it('zeigt eine kleine Menge nicht als 0 Wh', () => {
    expect(energieKurz(0.2, 'de-DE')).toBe('< 1 Wh')
    expect(energieKurz(31234, 'de-DE')).toBe('≈ 31 kWh')
  })

  it('nennt in der Admin-Sicht die Energie neben dem Betrag — oder nichts, wo es nichts zu nennen gibt', () => {
    const basis = { energieWh: 0, ohneAngabe: 0, hochgerechnetEnergieWh: null, hochgerechnetEnergieUnvollstaendig: false }
    expect(energieZeile(basis)).toBeNull()
    expect(energieZeile({ ...basis, ohneAngabe: 2 })).toBe('Energie: ohne Angabe')
    expect(energieZeile({ ...basis, energieWh: 96, hochgerechnetEnergieWh: 31138 })).toBe('Energie: ≈ 31 kWh (obere Grenze)')
    expect(energieZeile({ ...basis, energieWh: 96, hochgerechnetEnergieUnvollstaendig: true })).toBe('Energie: mindestens ≈ 96 Wh (für einen Teil fehlt die Angabe)')
  })
})
