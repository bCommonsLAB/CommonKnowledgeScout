/** K5-Nachtrag 2.102.0: Planung nach Textumfang und Modell, mit benanntem Rueckfall — und der Abzug ohne Quelle. */
import { describe, expect, it } from 'vitest'
import type { EinheitsPreis } from '@/lib/verbrauch/einheitspreise'
import { zieheOhneQuelleAb } from '@/lib/verbrauch/hochrechnung-abzug'
import { hochrechnungPlanen, type HochrechnungPosten, type QuellBestand } from '@/lib/verbrauch/hochrechnung-planen'

const STICHPROBE = { zeilen: 5, jobs: 5, menge: 286, libraries: 3 }
const preis = (schritt: EinheitsPreis['schritt'], einheit: EinheitsPreis['einheit'], preisUsd: number, modell: string | null = null, art: EinheitsPreis['art'] = null): EinheitsPreis =>
  ({ schritt, art, einheit, modell, preisUsd, energieWhJeEinheit: 2, stichprobe: STICHPROBE })
const quelle = (sourceId: string, ueber: Partial<QuellBestand> = {}): QuellBestand =>
  ({ sourceId, sourceName: `${sourceId}.pdf`, hatTranskript: false, transformationen: 1, seiten: null, sekunden: null, transkriptZeichen: null, transformationsModelle: [], ...ueber })
const plan = (quellen: QuellBestand[], preise: EinheitsPreis[], o: { ingestiert?: string[]; indexZeichen?: Record<string, number>; preiseZuKlein?: EinheitsPreis[] } = {}) =>
  hochrechnungPlanen({ quellen, ingestiert: o.ingestiert ?? [], gemessen: new Set(), preise, indexZeichen: new Map(Object.entries(o.indexZeichen ?? {})), preiseZuKlein: o.preiseZuKlein ?? [] })
const kurz = (p: HochrechnungPosten) => [p.schritt, p.einheit, p.dokumente, p.menge, p.kostenUsd, p.modell, p.preisJeModell, p.rueckfall]

describe('Transformation nach Textumfang', () => {
  const PREISE = [preis('transformation', 'zeichen', 0.0000001), preis('transformation', 'artefakte', 0.02)]

  it('rechnet je Zeichen des Transkripts, mal Zahl der Transformationen — ein langes Dokument kostet ein Vielfaches', () => {
    const p = plan([quelle('lang', { transkriptZeichen: 200_000, transformationen: 2 }), quelle('kurz', { transkriptZeichen: 3_000 })], PREISE)
    expect(p.posten.map(kurz)).toEqual([['transformation', 'zeichen', 3, 403_000, 0.0403, null, false, null]])
  })

  it('faellt ausdruecklich auf den Preis je Artefakt zurueck, wenn der Umfang an der Quelle nicht zaehlbar ist', () => {
    const p = plan([quelle('mit', { transkriptZeichen: 10_000 }), quelle('ohne', { transformationen: 2 })], PREISE)
    expect(p.posten.map(kurz)).toEqual([
      ['transformation', 'zeichen', 1, 10_000, 0.001, null, false, null],
      ['transformation', 'artefakte', 2, 2, 0.04, null, false, 'umfang_unbekannt'],
    ])
  })

  it('nennt den genauen Grund, warum der Umfang fehlt: Eingang kein Transkript, alter Aufbau, Zeitlimit im Index', () => {
    const p = plan([
      quelle('text', { sourceName: 'notiz.md', transkriptGrund: 'eingang_nicht_transkript' }),
      quelle('alt', { transkriptGrund: 'transkript_alter_aufbau' }),
      quelle('ohne'),
    ], PREISE)
    expect(p.posten.map((x) => [x.einheit, x.dokumente, x.rueckfall])).toEqual([
      ['artefakte', 1, 'eingang_nicht_transkript'], ['artefakte', 1, 'transkript_alter_aufbau'], ['artefakte', 1, 'umfang_unbekannt'],
    ])
    const einbettung = hochrechnungPlanen({
      quellen: [], ingestiert: ['f1', 'f2'], gemessen: new Set(), preise: [preis('einbettung', 'zeichen', 0.00000005), preis('einbettung', 'dokumente', 0.005)],
      indexZeichen: new Map(), preiseZuKlein: [], indexGrund: 'umfang_zeitlimit',
    })
    expect(einbettung.posten.map((x) => [x.schritt, x.einheit, x.dokumente, x.rueckfall])).toEqual([['einbettung', 'dokumente', 2, 'umfang_zeitlimit']])
  })

  it('nennt den Grund, wenn es keinen Preis je Zeichen gibt bzw. seine Stichprobe zu klein ist', () => {
    const nurStueck = [preis('transformation', 'artefakte', 0.02)]
    expect(plan([quelle('s1', { transkriptZeichen: 10_000 })], nurStueck).posten.map(kurz)).toEqual([['transformation', 'artefakte', 1, 1, 0.02, null, false, 'ohne_umfangspreis']])
    const zuKlein = [preis('transformation', 'zeichen', 0.0000001)]
    expect(plan([quelle('s1', { transkriptZeichen: 10_000 })], nurStueck, { preiseZuKlein: zuKlein }).posten.map(kurz)).toEqual([['transformation', 'artefakte', 1, 1, 0.02, null, false, 'stichprobe_zu_klein']])
  })

  it('schaetzt ohne jeden Preis nicht und meldet den Teil', () => {
    const p = plan([quelle('s1', { transkriptZeichen: 10_000, transformationen: 2 })], [])
    expect(p.posten).toEqual([])
    expect(p.ausgelassen).toContainEqual({ schritt: 'transformation', art: null, dokumente: 2, grund: 'ohne_stichprobe' })
  })
})

describe('Transformation nach Modell', () => {
  it('nimmt fuer Bestand mit llm_model den Preis dieses Modells, fuer Bestand ohne das Feld den ueber alle Modelle', () => {
    const preise = [preis('transformation', 'zeichen', 0.0000001), preis('transformation', 'zeichen', 0.0000004, 'modell-teuer')]
    const p = plan([
      // Zwei Transformationen, eine traegt das Modell, eine (aeltere) nicht.
      quelle('s1', { transkriptZeichen: 10_000, transformationen: 2, transformationsModelle: ['modell-teuer'] }),
      quelle('s2', { transkriptZeichen: 5_000, transformationsModelle: ['modell-fremd'] }),
    ], preise)
    expect(p.posten.map(kurz)).toEqual([
      ['transformation', 'zeichen', 1, 10_000, 0.004, 'modell-teuer', true, null],
      ['transformation', 'zeichen', 1, 10_000, 0.001, null, false, null],
      // Modell bekannt, aber ohne eigenen Preis: Preis ueber alle Modelle — das Modell bleibt genannt.
      ['transformation', 'zeichen', 1, 5_000, 0.0005, 'modell-fremd', false, null],
    ])
  })

  it('zieht den Preis je Zeichen ueber alle Modelle dem Preis je Artefakt des Modells vor', () => {
    const preise = [preis('transformation', 'zeichen', 0.0000001), preis('transformation', 'artefakte', 0.05, 'modell-a'), preis('transformation', 'artefakte', 0.02)]
    const p = plan([quelle('s1', { transkriptZeichen: 10_000, transformationsModelle: ['modell-a'] }), quelle('s2', { transformationsModelle: ['modell-a'] }), quelle('s3')], preise)
    expect(p.posten.map(kurz)).toEqual([
      ['transformation', 'zeichen', 1, 10_000, 0.001, 'modell-a', false, null],
      ['transformation', 'artefakte', 1, 1, 0.05, 'modell-a', true, 'umfang_unbekannt'],
      ['transformation', 'artefakte', 1, 1, 0.02, null, false, 'umfang_unbekannt'],
    ])
  })

  it('Bildanalyse bleibt je Artefakt und nennt, dass das Modell am Bestand nicht steht', () => {
    const p = plan([quelle('b1', { sourceName: 'b1.png', transkriptZeichen: 500 })], [preis('bildanalyse', 'artefakte', 0.0009), preis('transformation', 'zeichen', 1)])
    expect(p.posten.map(kurz)).toEqual([['bildanalyse', 'artefakte', 1, 1, 0.0009, null, false, undefined]])
  })
})

describe('Einbettung nach Textumfang', () => {
  const PREISE = [preis('einbettung', 'zeichen', 0.00000005), preis('einbettung', 'dokumente', 0.005)]

  it('rechnet je Zeichen der Chunks im Index, sonst je Dokument mit Grund', () => {
    const p = plan([], PREISE, { ingestiert: ['f1', 'f2', 'f3'], indexZeichen: { f1: 360_000, f2: 10_000 } })
    expect(p.posten.map(kurz)).toEqual([
      ['einbettung', 'zeichen', 2, 370_000, 0.0185, undefined, undefined, null],
      ['einbettung', 'dokumente', 1, 1, 0.005, undefined, undefined, 'umfang_unbekannt'],
    ])
  })

  it('bleibt je Dokument, wenn der Preis je Zeichen nicht benutzbar ist', () => {
    const p = plan([], [PREISE[1]], { ingestiert: ['f1'], indexZeichen: { f1: 360_000 }, preiseZuKlein: [PREISE[0]] })
    expect(p.posten.map(kurz)).toEqual([['einbettung', 'dokumente', 1, 1, 0.005, undefined, undefined, 'stichprobe_zu_klein']])
  })
})

describe('zieheOhneQuelleAb', () => {
  const posten = (schritt: HochrechnungPosten['schritt'], einheit: HochrechnungPosten['einheit'], dokumente: number, menge: number, preisUsd: number, ohneModell = false): HochrechnungPosten =>
    ({ schritt, art: null, einheit, dokumente, menge, preis: ohneModell ? null : preis(schritt, einheit, preisUsd), kostenUsd: ohneModell ? 0 : Math.round(menge * preisUsd * 1e6) / 1e6, energieWh: ohneModell ? 0 : menge * 2, ohneModell })

  it('zieht je Schritt die Jobs ohne Quelle ab, verteilt nach Stueckzahl, bei Mengen anteilig', () => {
    const e = zieheOhneQuelleAb([
      posten('extraktion', 'seiten', 30, 600, 0.001),
      posten('extraktion', 'dokumente', 10, 10, 0.04),
      posten('extraktion', 'dokumente', 5, 5, 0, true),
      posten('einbettung', 'zeichen', 4, 40_000, 0.000001),
    ], { extraktion: 8 })
    // 8 auf 30 und 10 Stueck: 6 und 2. Seiten sinken im selben Verhaeltnis (600 · 24/30 = 480).
    expect(e.posten.map((p) => [p.schritt, p.einheit, p.dokumente, p.menge, p.kostenUsd, p.abgezogenDokumente])).toEqual([
      ['extraktion', 'seiten', 24, 480, 0.48, 6],
      ['extraktion', 'dokumente', 8, 8, 0.32, 2],
      // Wege ohne Modell und andere Schritte bleiben, wie sie sind.
      ['extraktion', 'dokumente', 5, 5, 0, undefined],
      ['einbettung', 'zeichen', 4, 40_000, 0.04, undefined],
    ])
    expect(e.abgezogen).toEqual([{ schritt: 'extraktion', gemessenOhneQuelle: 8, vorherDokumente: 40, abgezogenDokumente: 8, nichtAbziehbar: 0, abgezogenUsd: 0.2, anteilig: true }])
  })

  it('geht nie unter 0: mehr Jobs als Stueck leeren den Schritt und nennen den Rest', () => {
    const e = zieheOhneQuelleAb([posten('transformation', 'artefakte', 3, 3, 0.02)], { transformation: 5, cover: 2 })
    expect(e.posten).toEqual([])
    expect(e.abgezogen).toEqual([
      { schritt: 'transformation', gemessenOhneQuelle: 5, vorherDokumente: 3, abgezogenDokumente: 3, nichtAbziehbar: 2, abgezogenUsd: 0.06, anteilig: false },
      { schritt: 'cover', gemessenOhneQuelle: 2, vorherDokumente: 0, abgezogenDokumente: 0, nichtAbziehbar: 2, abgezogenUsd: 0, anteilig: false },
    ])
  })

  it('aendert ohne Jobs ohne Quelle nichts', () => {
    const vorher = [posten('extraktion', 'seiten', 3, 30, 0.001)]
    expect(zieheOhneQuelleAb(vorher, {})).toEqual({ posten: vorher, abgezogen: [] })
  })
})
