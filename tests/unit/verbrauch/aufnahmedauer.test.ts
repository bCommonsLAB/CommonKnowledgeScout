/** K5-Nachtrag 2.104.0: Dauer von Aufnahmen aus der Laenge des Transkripts — Verhaeltnis, Planung, Abzug, Lauf. */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ gemessen: vi.fn(), hochrechnungen: vi.fn(), ersetze: vi.fn(), twins: vi.fn(), ingestiert: vi.fn(), twinUmfang: vi.fn(), indexUmfang: vi.fn() }))
vi.mock('@/lib/repositories/shadow-twin-repo', () => ({ getShadowTwinCollection: vi.fn() }))
vi.mock('@/lib/repositories/vector-repo', () => ({ getCollectionOnly: vi.fn() }))
vi.mock('@/lib/repositories/textumfang-zaehlen', async (original) => ({ ...(await original<typeof import('@/lib/repositories/textumfang-zaehlen')>()), zaehleTwinUmfang: h.twinUmfang, zaehleIndexUmfang: h.indexUmfang }))
vi.mock('@/lib/repositories/erschliessung-hochrechnung-repo', async (original) => ({ ...(await original<typeof import('@/lib/repositories/erschliessung-hochrechnung-repo')>()), leseGemessenenVerbrauch: h.gemessen, leseHochrechnungen: h.hochrechnungen, ersetzeHochrechnung: h.ersetze }))
vi.mock('@/lib/repositories/erschliessung-verbrauch-repo', () => ({ VERBRAUCH_AUSWERTUNG_MAX: 5000, getErschliessungVerbrauchCollection: vi.fn(), getErschliessungVerbrauchCollectionNurLesen: vi.fn() }))
vi.mock('@/lib/repositories/bestand-zaehlen', async (original) => ({ ...(await original<typeof import('@/lib/repositories/bestand-zaehlen')>()), zaehleTwinBestand: h.twins, leseIngestierteFileIds: h.ingestiert }))

import { hochrechnungJobId } from '@/lib/repositories/erschliessung-hochrechnung-repo'
import { postenSchluessel, postenText } from '@/lib/verbrauch/admin-hochrechnung'
import { dauerAusTranskript, sekundenJeZeichen, type DauerMessung } from '@/lib/verbrauch/aufnahmedauer'
import type { EinheitsPreis } from '@/lib/verbrauch/einheitspreise'
import type { VerbrauchAufruf, VerbrauchZeile } from '@/lib/verbrauch/erschliessung-typen'
import { zieheOhneQuelleAb } from '@/lib/verbrauch/hochrechnung-abzug'
import { rechneAltbestandHoch } from '@/lib/verbrauch/hochrechnung-lauf'
import { hochrechnungPlanen, type QuellBestand } from '@/lib/verbrauch/hochrechnung-planen'
import { RUECKFALL_GRUENDE, RUECKFALL_TEXT, type VerbrauchHochrechnung } from '@/lib/verbrauch/hochrechnung-typen'

const sek = (menge: number, ueber: Partial<VerbrauchZeile> = {}): VerbrauchZeile =>
  ({ zweck: 'transcription', modell: 'stt', einheit: 'sekunden', menge, promptTokens: null, completionTokens: null, kostenUsd: menge * 0.0001, gescheitert: false, ...ueber })
const aufruf = (zeilen: VerbrauchZeile[], ueber: Partial<VerbrauchAufruf> = {}): VerbrauchAufruf =>
  ({ prozessId: `p-${zeilen.map((z) => z.menge).join('-')}`, zeit: '2026-12-01T09:00:00.000Z', angabe: true, kostenStatus: 'bekannt', kostenUsd: zeilen.reduce((s, z) => s + (z.kostenUsd ?? 0), 0), tokens: 0, ausSpeicher: false, zeilen, ...ueber })
const messung = (jobId: string, sourceItemId: string | null, zeichen: number | null, aufrufe: VerbrauchAufruf[], libraryId = 'lib-a'): DauerMessung => ({ libraryId, jobId, sourceItemId, zeichen, aufrufe })

describe('sekundenJeZeichen', () => {
  it('gibt ohne Stichprobe kein Verhaeltnis — nie einen Vorgabewert', () => {
    expect(sekundenJeZeichen([])).toEqual({
      sekundenJeZeichen: null, benutzbar: false, mindestJobs: 3, stichprobe: { jobs: 0, sekunden: 0, zeichen: 0, libraries: 0 },
      nichtGezaehlt: { ohneQuelle: 0, ohneUmfang: 0, unvollstaendig: 0, mehrfachGemessen: 0 },
    })
  })

  it('Summe der Sekunden durch Summe der Zeichen — ein Job mit mehreren Aufrufen zaehlt mit seiner ganzen Dauer', () => {
    const v = sekundenJeZeichen([
      messung('j1', 'a', 30_000, [aufruf([sek(1800)])]),
      messung('j2', 'b', 9_000, [aufruf([sek(300)]), aufruf([sek(300)])], 'lib-b'),
      messung('j3', 'c', 1_000, [aufruf([sek(60)])]),
    ])
    expect(v.sekundenJeZeichen).toBeCloseTo(2460 / 40_000, 12)
    expect(v).toMatchObject({ benutzbar: true, stichprobe: { jobs: 3, sekunden: 2460, zeichen: 40_000, libraries: 2 } })
  })

  it('benutzt das Verhaeltnis erst ab der Mindest-Stichprobe', () => {
    const v = sekundenJeZeichen([messung('j1', 'a', 30_000, [aufruf([sek(1800)])]), messung('j2', 'b', 10_000, [aufruf([sek(600)])])])
    expect(v).toMatchObject({ sekundenJeZeichen: 0.06, benutzbar: false, stichprobe: { jobs: 2 } })
  })

  it('zaehlt eine mehrfach gemessene Quelle einmal: den Lauf mit den meisten Sekunden', () => {
    const v = sekundenJeZeichen([
      messung('j1', 'a', 30_000, [aufruf([sek(200)])]),
      messung('j2', 'a', 30_000, [aufruf([sek(1800)])]),
      messung('j3', 'a', 30_000, [aufruf([sek(1700)])]),
      // Dieselbe Kennung in einer anderen Library ist eine andere Quelle.
      messung('j4', 'a', 10_000, [aufruf([sek(600)])], 'lib-b'),
    ])
    expect(v.stichprobe).toEqual({ jobs: 2, sekunden: 2400, zeichen: 40_000, libraries: 2 })
    expect(v.nichtGezaehlt.mehrfachGemessen).toBe(2)
    // Zwei Quellen aus vier Jobs: unter der Schwelle.
    expect(v.benutzbar).toBe(false)
  })

  it('laesst aus, was nicht taugt, und zaehlt es je Grund', () => {
    const v = sekundenJeZeichen([
      messung('ok', 'a', 10_000, [aufruf([sek(600)])]),
      messung('ohneQuelle', null, null, [aufruf([sek(600)])]),
      messung('ohneUmfang', 'b', null, [aufruf([sek(600)])]),
      messung('gescheitert', 'c', 10_000, [aufruf([sek(300), sek(300, { gescheitert: true })])]),
      messung('speicher', 'd', 10_000, [aufruf([sek(600)], { ausSpeicher: true, kostenStatus: 'aus_speicher' })]),
      // Kein Sekunden-Eintrag (OCR): keine Transkription, weder gezaehlt noch als Ausfall gemeldet.
      messung('ocr', 'e', 10_000, [aufruf([sek(20, { einheit: 'seiten', zweck: 'ocr' })])]),
    ])
    expect(v.stichprobe).toEqual({ jobs: 1, sekunden: 600, zeichen: 10_000, libraries: 1 })
    expect(v.nichtGezaehlt).toEqual({ ohneQuelle: 1, ohneUmfang: 1, unvollstaendig: 2, mehrfachGemessen: 0 })
  })
})

const STICHPROBE = { zeilen: 5, jobs: 5, menge: 3000, libraries: 2 }
const preis = (einheit: EinheitsPreis['einheit'], preisUsd: number, art: EinheitsPreis['art'] = null): EinheitsPreis =>
  ({ schritt: 'extraktion', art, einheit, modell: null, preisUsd, energieWhJeEinheit: 7, stichprobe: STICHPROBE })
const JE_SEKUNDE = preis('sekunden', 0.0001)
const JE_DOKUMENT = preis('dokumente', 0.01, 'aufnahme')
const dauer = (wert: number | null, jobs = 4) => ({ ...sekundenJeZeichen([]), sekundenJeZeichen: wert, benutzbar: jobs >= 3, stichprobe: { jobs, sekunden: 2400, zeichen: 40_000, libraries: 2 } })
const quelle = (sourceId: string, ueber: Partial<QuellBestand> = {}): QuellBestand =>
  ({ sourceId, sourceName: `${sourceId}.mp3`, hatTranskript: true, transformationen: 0, seiten: null, sekunden: null, transkriptZeichen: null, transformationsModelle: [], ...ueber })
const plan = (quellen: QuellBestand[], preise: EinheitsPreis[], d?: ReturnType<typeof dauer>) =>
  hochrechnungPlanen({ quellen, ingestiert: [], gemessen: new Set(), preise, indexZeichen: new Map(), preiseZuKlein: [], ...(d ? { dauer: d } : {}) })

describe('hochrechnungPlanen: Dauer der Aufnahmen', () => {
  it('trennt gespeicherte Dauer, aus dem Transkript geschaetzte Dauer und den Rueckfall je Dokument', () => {
    const p = plan([
      quelle('gespeichert', { sekunden: 600, transkriptZeichen: 99_000 }),
      quelle('lang', { transkriptZeichen: 60_000 }),
      quelle('kurz', { transkriptZeichen: 1_000 }),
      quelle('ohne'),
      quelle('alt', { transkriptGrund: 'transkript_alter_aufbau' }),
    ], [JE_SEKUNDE, JE_DOKUMENT], dauer(0.06))
    expect(p.posten.map((x) => [x.einheit, x.dokumente, x.menge, x.kostenUsd, x.mengeAus, x.rueckfall])).toEqual([
      // Gespeicherte Dauer gilt, auch wenn ein Transkript zaehlbar waere.
      ['sekunden', 1, 600, 0.06, undefined, undefined],
      // 61.000 Zeichen · 0,06 s = 3.660 s — die lange Aufnahme kostet ein Vielfaches des Stueckpreises.
      ['sekunden', 2, 3660, 0.366, 'transkriptlaenge', undefined],
      ['dokumente', 1, 1, 0.01, undefined, 'umfang_unbekannt'],
      ['dokumente', 1, 1, 0.01, undefined, 'transkript_alter_aufbau'],
    ])
    // Energie nach fester Regel je Sekunde (1,2 Wh je Minute), nicht aus der Stichprobe des Preises.
    expect(p.posten[1].energieWh).toBeCloseTo(73.2, 6)
    expect(p.posten[1].preis).toBe(JE_SEKUNDE)
  })

  it('bleibt ohne Preis je Sekunde beim Stueckpreis und nennt den Grund — kein Ersatzpreis', () => {
    const p = plan([quelle('a', { transkriptZeichen: 60_000 })], [JE_DOKUMENT], dauer(0.06))
    expect(p.posten.map((x) => [x.einheit, x.kostenUsd, x.mengeAus, x.rueckfall])).toEqual([['dokumente', 0.01, undefined, 'ohne_sekundenpreis']])
  })

  it('bleibt je Dokument, wenn das Verhaeltnis fehlt oder seine Stichprobe zu klein ist', () => {
    const q = [quelle('a', { transkriptZeichen: 60_000 })]
    expect(plan(q, [JE_SEKUNDE, JE_DOKUMENT]).posten.map((x) => [x.einheit, x.rueckfall])).toEqual([['dokumente', 'ohne_dauerverhaeltnis']])
    expect(plan(q, [JE_SEKUNDE, JE_DOKUMENT], dauer(null, 0)).posten.map((x) => [x.einheit, x.rueckfall])).toEqual([['dokumente', 'ohne_dauerverhaeltnis']])
    expect(plan(q, [JE_SEKUNDE, JE_DOKUMENT], dauer(0.06, 2)).posten.map((x) => [x.einheit, x.rueckfall])).toEqual([['dokumente', 'stichprobe_zu_klein']])
  })

  it('schaetzt ohne jeden Preis nicht und leitet fuer PDF nichts ab', () => {
    const p = plan([quelle('a', { transkriptZeichen: 60_000 }), quelle('b', { sourceName: 'b.pdf', transkriptZeichen: 60_000 })], [JE_SEKUNDE], dauer(0.06))
    // Die Aufnahme bekommt ihre Dauer; das PDF hat weder Seitenzahl noch Stueckpreis.
    expect(p.posten.map((x) => [x.art, x.einheit, x.mengeAus])).toEqual([['aufnahme', 'sekunden', 'transkriptlaenge']])
    expect(p.ausgelassen).toContainEqual({ schritt: 'extraktion', art: 'pdf', dokumente: 1, grund: 'ohne_stichprobe' })
    expect(plan([quelle('a', { transkriptZeichen: 60_000 })], [], dauer(0.06)).ausgelassen).toContainEqual({ schritt: 'extraktion', art: 'aufnahme', dokumente: 1, grund: 'ohne_stichprobe' })
  })

  it('dauerAusTranskript nennt je Lage genau einen Grund', () => {
    expect(dauerAusTranskript({ transkriptZeichen: 1000 }, [JE_SEKUNDE], dauer(0.05))).toEqual({ sekunden: 50, preis: JE_SEKUNDE })
    expect(dauerAusTranskript({ transkriptZeichen: null, transkriptGrund: 'eingang_nicht_transkript' }, [JE_SEKUNDE], dauer(0.05))).toEqual({ grund: 'eingang_nicht_transkript' })
    for (const grund of RUECKFALL_GRUENDE) expect(RUECKFALL_TEXT[grund]).toMatch(/^je Stueck: /)
  })
})

describe('Abzug, Kennung und Anzeige am Posten mit geschaetzter Dauer', () => {
  it('zieht anteilig ab wie an jedem Posten in Sekunden und behaelt die Kennzeichnung', () => {
    const p = plan([quelle('g1', { sekunden: 600 }), quelle('g2', { sekunden: 600 }), ...['a', 'b', 'c', 'd', 'e', 'f'].map((id) => quelle(id, { transkriptZeichen: 10_000 }))], [JE_SEKUNDE, JE_DOKUMENT], dauer(0.06))
    const e = zieheOhneQuelleAb(p.posten, { extraktion: 4 })
    // 4 auf 2 und 6 Stueck: 1 und 3. Die Sekunden sinken im selben Verhaeltnis (3.600 · 3/6).
    expect(e.posten.map((x) => [x.einheit, x.dokumente, x.menge, x.kostenUsd, x.mengeAus, x.abgezogenDokumente])).toEqual([
      ['sekunden', 1, 600, 0.06, undefined, 1],
      ['sekunden', 3, 1800, 0.18, 'transkriptlaenge', 3],
    ])
    expect(e.posten[1].energieWh).toBeCloseTo(36, 6)
    expect(e.abgezogen).toEqual([{ schritt: 'extraktion', gemessenOhneQuelle: 4, vorherDokumente: 8, abgezogenDokumente: 4, nichtAbziehbar: 0, abgezogenUsd: 0.24, anteilig: true }])
  })

  it('gibt dem geschaetzten Posten eine eigene Kennung und einen eigenen Schluessel neben dem gemessenen', () => {
    const gespeichert: VerbrauchHochrechnung = { lauf: 'l1', datum: '2026-12-01T12:00:00.000Z', art: 'aufnahme', einheit: 'sekunden', menge: 600, dokumente: 1, preisJeEinheitUsd: 0.0001, kostenUsd: 0.06, ohneModell: false, stichprobe: STICHPROBE }
    const geschaetzt: VerbrauchHochrechnung = { ...gespeichert, menge: 3600, dokumente: 6, kostenUsd: 0.36, mengeAus: 'transkriptlaenge' }
    expect([hochrechnungJobId(gespeichert), hochrechnungJobId(geschaetzt)]).toEqual(['nachtrag:l1:aufnahme:sekunden', 'nachtrag:l1:aufnahme:sekunden:aus-transkriptlaenge'])
    expect(postenSchluessel(gespeichert)).not.toBe(postenSchluessel(geschaetzt))
    expect(postenText(geschaetzt)).toContain('Dauer aus der Länge des Transkripts geschätzt')
    expect(postenText(gespeichert)).not.toContain('geschätzt')
  })
})

describe('rechneAltbestandHoch: Dauer aus der Transkriptlaenge', () => {
  const AUFTRAG = { libraryId: 'lib-1', libraryKey: 'doc_meta__lib-1', lauf: 'lauf-1', jetzt: '2026-12-01T12:00:00.000Z', stichprobeLibraries: ['lib-1', 'lib-2'], indexSammlungen: { 'lib-2': null }, ohneQuelleAbziehen: false }
  // Zeichen der Transkripte am Twin: Stichprobe (m1, m2, f1) und Bestand (lang, kurz); `alt` steht im alten Aufbau.
  const ZEICHEN: Record<string, number | null> = { m1: 10_000, m2: 20_000, f1: 10_000, lang: 100_000, kurz: 2_000, alt: null, fest: 50_000 }

  beforeEach(() => {
    vi.clearAllMocks()
    h.gemessen.mockImplementation(async (libraryId: string) => ({
      abgeschnitten: false,
      eintraege: libraryId === 'lib-1'
        ? [
            { jobId: 'j1', schritt: 'extraktion', sourceItemId: 'm1', aufrufe: [aufruf([sek(600)])] },
            { jobId: 'j2', schritt: 'extraktion', sourceItemId: 'm2', aufrufe: [aufruf([sek(1200)])] },
            // Nachgetragener aelterer Messwert ohne Quelle: zaehlt im Preis je Sekunde, nicht im Verhaeltnis.
            { jobId: 'j3', schritt: 'extraktion', sourceItemId: null, aufrufe: [aufruf([sek(900)])] },
          ]
        : [{ jobId: 'j1', schritt: 'extraktion', sourceItemId: 'f1', aufrufe: [aufruf([sek(600)])] }],
    }))
    h.twinUmfang.mockImplementation(async (_lib: string, ids: string[] | null) => new Map(
      (ids ?? ['m1', 'm2', 'lang', 'kurz', 'alt', 'fest']).map((id) => [id, { sourceId: id, sourceName: `${id}.mp3`, transkriptAlterAufbau: id === 'alt', sammeldatei: false, transkriptZeichen: ZEICHEN[id] ?? null, modelle: [] }]),
    ))
    h.twins.mockResolvedValue(['m1', 'm2', 'lang', 'kurz', 'alt', 'fest'].map((id) => ({ sourceId: id, sourceName: `${id}.mp3`, hatTranskript: true, transformationen: 0, seiten: null, seitenAus: null, sekunden: id === 'fest' ? 300 : null })))
    h.ingestiert.mockResolvedValue([])
    h.indexUmfang.mockResolvedValue(new Map())
    h.hochrechnungen.mockResolvedValue([])
    h.ersetze.mockResolvedValue({ geschrieben: 3, ersetzt: 0, ersetzteLaeufe: [] })
  })

  it('bildet das Verhaeltnis plattformweit, schaetzt die Dauer und schreibt die Kennzeichnung', async () => {
    const e = await rechneAltbestandHoch({ ...AUFTRAG, vorschau: false })
    // Die Twins der gemessenen Transkriptionen werden gezaehlt — je Library nur deren Quellen.
    expect(h.twinUmfang).toHaveBeenCalledWith('lib-1', ['m1', 'm2'])
    expect(h.twinUmfang).toHaveBeenCalledWith('lib-2', ['f1'])
    // 2.400 s auf 40.000 Zeichen aus drei Quellen in zwei Libraries; der Job ohne Quelle fehlt darin.
    expect(e.dauer).toEqual({
      sekundenJeZeichen: 0.06, benutzbar: true, mindestJobs: 3, stichprobe: { jobs: 3, sekunden: 2400, zeichen: 40_000, libraries: 2 },
      nichtGezaehlt: { ohneQuelle: 1, ohneUmfang: 0, unvollstaendig: 0, mehrfachGemessen: 0 },
    })
    expect(e.posten.map((p) => [p.einheit, p.dokumente, p.menge, p.mengeAus, p.rueckfall])).toEqual([
      ['sekunden', 2, 6120, 'transkriptlaenge', undefined],
      ['dokumente', 1, 1, undefined, 'transkript_alter_aufbau'],
      ['sekunden', 1, 300, undefined, undefined],
    ])
    // Preis je Sekunde aus allen vier Jobs (auch dem ohne Quelle): 0,0001 USD.
    expect(e.posten[0].kostenUsd).toBeCloseTo(0.612, 6)
    expect(e.posten[0].energieWh).toBeCloseTo(122.4, 6)
    expect(e.bestand).toMatchObject({ mitDauer: 1, dauerAusTranskript: 2 })
    expect(e.ausgelassen).toContainEqual({ schritt: 'extraktion', art: 'aufnahme', dokumente: 2, grund: 'schon_gemessen' })
    const geschrieben = (h.ersetze.mock.calls[0] as [string, string, Array<{ hochrechnung: VerbrauchHochrechnung }>])[2].map((p) => p.hochrechnung)
    expect(geschrieben[0]).toMatchObject({ art: 'aufnahme', einheit: 'sekunden', menge: 6120, dokumente: 2, mengeAus: 'transkriptlaenge' })
    expect(geschrieben[2]).not.toHaveProperty('mengeAus')
    expect(new Set(geschrieben.map(hochrechnungJobId)).size).toBe(3)
  })

  it('bleibt unter der Mindest-Stichprobe je Dokument und zieht mit ohneQuelleAbziehen weiter richtig ab', async () => {
    h.gemessen.mockImplementation(async (libraryId: string) => ({
      abgeschnitten: false,
      eintraege: libraryId === 'lib-1'
        ? [{ jobId: 'j1', schritt: 'extraktion', sourceItemId: 'm1', aufrufe: [aufruf([sek(600)])] }, { jobId: 'j3', schritt: 'extraktion', sourceItemId: null, aufrufe: [aufruf([sek(900)])] }]
        : [],
    }))
    const e = await rechneAltbestandHoch({ ...AUFTRAG, vorschau: true, ohneQuelleAbziehen: true })
    expect(e.dauer).toMatchObject({ sekundenJeZeichen: 0.06, benutzbar: false, stichprobe: { jobs: 1 } })
    expect(e.bestand.dauerAusTranskript).toBe(0)
    // m2, lang, kurz: Transkript zaehlbar, Verhaeltnis zu klein; alt: alter Aufbau; fest: gespeicherte Dauer. Ein Stueck abgezogen.
    expect(e.posten.map((p) => [p.einheit, p.dokumente, p.rueckfall]).sort()).toEqual([['dokumente', 1, 'transkript_alter_aufbau'], ['dokumente', 2, 'stichprobe_zu_klein'], ['sekunden', 1, undefined]].sort())
    expect(e.abgezogen).toEqual([expect.objectContaining({ schritt: 'extraktion', gemessenOhneQuelle: 1, vorherDokumente: 5, abgezogenDokumente: 1 })])
    expect(h.ersetze).not.toHaveBeenCalled()
  })
})
