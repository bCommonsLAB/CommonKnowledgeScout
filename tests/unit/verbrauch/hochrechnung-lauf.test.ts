/** Welle K5: der Lauf der Hochrechnung — Stichprobe, Bestand, Vorschau gegen Schreiben. */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ gemessen: vi.fn(), hochrechnungen: vi.fn(), ersetze: vi.fn(), twins: vi.fn(), ingestiert: vi.fn(), twinUmfang: vi.fn(), indexUmfang: vi.fn() }))
vi.mock('@/lib/repositories/shadow-twin-repo', () => ({ getShadowTwinCollection: vi.fn() }))
vi.mock('@/lib/repositories/vector-repo', () => ({ getCollectionOnly: vi.fn() }))
vi.mock('@/lib/repositories/textumfang-zaehlen', async (original) => ({ ...(await original<typeof import('@/lib/repositories/textumfang-zaehlen')>()), zaehleTwinUmfang: h.twinUmfang, zaehleIndexUmfang: h.indexUmfang }))
vi.mock('@/lib/repositories/erschliessung-hochrechnung-repo', () => ({ leseGemessenenVerbrauch: h.gemessen, leseHochrechnungen: h.hochrechnungen, ersetzeHochrechnung: h.ersetze }))
vi.mock('@/lib/repositories/bestand-zaehlen', async (original) => ({ ...(await original<typeof import('@/lib/repositories/bestand-zaehlen')>()), zaehleTwinBestand: h.twins, leseIngestierteFileIds: h.ingestiert }))

import { twinBestandPipeline } from '@/lib/repositories/bestand-zaehlen'
import { rechneAltbestandHoch } from '@/lib/verbrauch/hochrechnung-lauf'
import type { IndexOrt } from '@/lib/repositories/index-ort'

const ocr = (seiten: number) => ({ prozessId: `p${seiten}`, zeit: '2026-11-30T09:00:00.000Z', angabe: true, kostenStatus: 'bekannt', kostenUsd: seiten / 1000, tokens: 0, ausSpeicher: false, zeilen: [{ zweck: 'mistral_ocr', modell: 'ocr', einheit: 'seiten', menge: seiten, promptTokens: null, completionTokens: null, kostenUsd: seiten / 1000, gescheitert: false }] })
const AUFTRAG = { libraryId: 'lib-1', libraryKey: 'doc_meta__lib-1', lauf: 'lauf-1', jetzt: '2026-11-30T12:00:00.000Z', stichprobeLibraries: ['lib-1', 'lib-2'], indexSammlungen: { 'lib-2': 'doc_meta__lib-2' }, ohneQuelleAbziehen: false }

beforeEach(() => {
  vi.clearAllMocks()
  h.gemessen.mockImplementation(async (libraryId: string) => ({
    abgeschnitten: false,
    eintraege: libraryId === 'lib-1'
      ? [{ jobId: 'j1', schritt: 'extraktion', sourceItemId: 's1', aufrufe: [ocr(20)] }, { jobId: 'j2', schritt: 'extraktion', sourceItemId: null, aufrufe: [ocr(30)] }]
      : [{ jobId: 'j1', schritt: 'extraktion', sourceItemId: 'fremd', aufrufe: [ocr(50)] }],
  }))
  h.twins.mockResolvedValue([
    { sourceId: 's1', sourceName: 'a.pdf', hatTranskript: true, transformationen: 0, seiten: 20, sekunden: null },
    { sourceId: 's2', sourceName: 'b.pdf', hatTranskript: true, transformationen: 0, seiten: 400, sekunden: null },
    { sourceId: 's3', sourceName: 'c.docx', hatTranskript: true, transformationen: 0, seiten: null, sekunden: null },
  ])
  h.ingestiert.mockResolvedValue([])
  h.twinUmfang.mockResolvedValue(new Map())
  h.indexUmfang.mockResolvedValue(new Map())
  h.hochrechnungen.mockResolvedValue([{ nachtragLauf: 'alt' }, { nachtragLauf: 'alt' }])
  h.ersetze.mockResolvedValue({ geschrieben: 2, ersetzt: 2, ersetzteLaeufe: ['alt'] })
})

describe('rechneAltbestandHoch', () => {
  it('bildet den Preis aus allen Libraries, schaetzt nur Ungemessenes und schreibt in der Vorschau nichts', async () => {
    const e = await rechneAltbestandHoch({ ...AUFTRAG, vorschau: true })
    expect(h.ersetze).not.toHaveBeenCalled()
    // 0,1 USD fuer 100 Seiten aus drei Jobs in zwei Libraries; s1 ist gemessen, s2 nicht.
    expect(e.posten).toEqual([
      expect.objectContaining({ schritt: 'extraktion', art: 'pdf', einheit: 'seiten', dokumente: 1, menge: 400, kostenUsd: 0.4 }),
      expect.objectContaining({ schritt: 'extraktion', art: 'office', dokumente: 1, kostenUsd: 0, ohneModell: true }),
    ])
    expect(e.posten[0].preis?.stichprobe).toEqual({ zeilen: 3, jobs: 3, menge: 100, libraries: 2 })
    expect(e.summeUsd).toBe(0.4)
    expect(e.ausgelassen).toContainEqual({ schritt: 'extraktion', art: 'pdf', dokumente: 1, grund: 'schon_gemessen' })
    expect(e.gemessenOhneQuelle).toEqual({ extraktion: 1 })
    expect(e.stichprobe).toEqual({ libraries: 2, librariesMitMesswerten: 2, eintraege: 3, abgeschnitten: 0, nichtGelesen: 0 })
    expect(e.bestand).toMatchObject({ quellen: 3, jeArt: { pdf: 2, office: 1 }, mitTranskript: 3, mitSeitenzahl: 2, mitDauer: 0 })
    expect(e).toMatchObject({ geschrieben: null, vorgaenger: { laeufe: ['alt'], eintraege: 2 } })
  })

  it('schreibt die Posten mit Lauf, Datum, Preis und Stichprobe', async () => {
    const e = await rechneAltbestandHoch({ ...AUFTRAG, vorschau: false })
    expect(e.geschrieben).toEqual({ geschrieben: 2, ersetzt: 2, ersetzteLaeufe: ['alt'] })
    const [libraryId, lauf, posten] = h.ersetze.mock.calls[0] as [string, string, Array<{ schritt: string; hochrechnung: Record<string, unknown> }>]
    expect([libraryId, lauf]).toEqual(['lib-1', 'lauf-1'])
    expect(posten[0]).toEqual({ schritt: 'extraktion', hochrechnung: {
      lauf: 'lauf-1', datum: '2026-11-30T12:00:00.000Z', art: 'pdf', einheit: 'seiten', menge: 400, dokumente: 1,
      preisJeEinheitUsd: expect.closeTo(0.001, 9), kostenUsd: 0.4, energieWh: 480, ohneModell: false, stichprobe: { zeilen: 3, jobs: 3, menge: 100, libraries: 2 },
    } })
    expect(posten[1].hochrechnung).toMatchObject({ art: 'office', einheit: 'dokumente', preisJeEinheitUsd: 0, kostenUsd: 0, energieWh: 0, ohneModell: true, stichprobe: { zeilen: 0, jobs: 0, menge: 0, libraries: 0 } })
  })

  it('gibt ohne Stichprobe keine Schaetzung — nur das Kostenlose bleibt als 0', async () => {
    h.gemessen.mockResolvedValue({ eintraege: [], abgeschnitten: false })
    const e = await rechneAltbestandHoch({ ...AUFTRAG, vorschau: true })
    expect(e.posten.map((p) => [p.art, p.kostenUsd])).toEqual([['office', 0]])
    expect(e.ausgelassen).toContainEqual({ schritt: 'extraktion', art: 'pdf', dokumente: 2, grund: 'ohne_stichprobe' })
    expect(e.preise).toEqual([])
  })

  it('bricht nicht ab, wenn eine fremde Library nicht lesbar ist: zaehlt sie und rechnet weiter', async () => {
    const alle = h.gemessen.getMockImplementation() as (id: string) => Promise<unknown>
    h.gemessen.mockImplementation(async (libraryId: string) => {
      if (libraryId === 'lib-2') throw new Error('Sammlung nicht lesbar')
      return alle(libraryId)
    })
    const e = await rechneAltbestandHoch({ ...AUFTRAG, vorschau: true })
    expect(e.stichprobe).toEqual({ libraries: 2, librariesMitMesswerten: 1, eintraege: 2, abgeschnitten: 0, nichtGelesen: 1 })
    // Der Preis stammt nur noch aus der eigenen Library; geschaetzt wird trotzdem.
    expect(e.posten[0]).toMatchObject({ einheit: 'seiten', menge: 400 })
    expect(e.posten[0].preis?.stichprobe).toMatchObject({ jobs: 2, libraries: 1 })
  })

  it('scheitert laut, wenn die eigene Library nicht lesbar ist', async () => {
    h.gemessen.mockRejectedValue(new Error('Sammlung nicht lesbar'))
    await expect(rechneAltbestandHoch({ ...AUFTRAG, vorschau: true })).rejects.toThrow('Sammlung nicht lesbar')
  })

  it('verlangt die eigene Library in der Stichprobe', async () => {
    await expect(rechneAltbestandHoch({ ...AUFTRAG, vorschau: true, stichprobeLibraries: ['lib-2'] })).rejects.toThrow(/eigenen Stichprobe/)
  })
})

describe('rechneAltbestandHoch: Textumfang, Modell und Abzug (2.102.0)', () => {
  const tr = (id: string, modell: string, kostenUsd: number) => ({ prozessId: id, zeit: '2026-11-30T09:00:00.000Z', angabe: true, kostenStatus: 'bekannt', kostenUsd, tokens: 1000, ausSpeicher: false, zeilen: [{ zweck: 'template_transform', modell, einheit: 'tokens', menge: 1000, promptTokens: 800, completionTokens: 200, kostenUsd, gescheitert: false }] })
  const emb = (id: string, kostenUsd: number) => ({ ...tr(id, 'embed', kostenUsd), zeilen: [{ ...tr(id, 'embed', kostenUsd).zeilen[0], zweck: 'embedding' }] })

  beforeEach(() => {
    h.gemessen.mockImplementation(async (libraryId: string) => ({
      abgeschnitten: false,
      eintraege: libraryId === 'lib-1'
        ? [
            { jobId: 'j1', schritt: 'transformation', sourceItemId: 'm1', aufrufe: [tr('p1', 'modell-a', 0.002)] },
            { jobId: 'j2', schritt: 'transformation', sourceItemId: 'm2', aufrufe: [tr('p2', 'modell-a', 0.001)] },
            { jobId: 'j3', schritt: 'transformation', sourceItemId: null, aufrufe: [tr('p3', 'modell-a', 0.5)] },
            { jobId: 'j4', schritt: 'einbettung', sourceItemId: 'm1', aufrufe: [emb('p4', 0.001)] },
          ]
        : [
            { jobId: 'j1', schritt: 'transformation', sourceItemId: 'f1', aufrufe: [tr('p5', 'modell-a', 0.003)] },
            { jobId: 'j2', schritt: 'transformation', sourceItemId: 'f2', aufrufe: [tr('p6', 'modell-b', 0.004)] },
          ],
    }))
    // Zeichen der Transkripte je Quelle; m2 und f2 tragen keines.
    const transkripte: Record<string, number> = { m1: 20_000, f1: 30_000, s1: 100_000, s2: 5_000 }
    h.twinUmfang.mockImplementation(async (_lib: string, ids: string[] | null) => new Map(
      (ids ?? ['s1', 's2', 's3']).filter((id) => transkripte[id] !== undefined || ids === null).map((id) => [id, {
        sourceId: id, sourceName: `${id}.pdf`, transkriptAlterAufbau: false, sammeldatei: false, transkriptZeichen: transkripte[id] ?? null, modelle: id === 's1' ? ['modell-a'] : [],
      }]),
    ))
    h.indexUmfang.mockImplementation(async (_ort: IndexOrt, ids: string[] | null) => new Map(ids === null ? [['s1', 90_000]] : [['m1', 10_000]]))
    h.twins.mockResolvedValue([
      { sourceId: 's1', sourceName: 'a.pdf', hatTranskript: false, transformationen: 2, seiten: null, seitenAus: null, sekunden: null },
      { sourceId: 's2', sourceName: 'b.pdf', hatTranskript: false, transformationen: 1, seiten: null, seitenAus: null, sekunden: null },
      { sourceId: 's3', sourceName: 'c.pdf', hatTranskript: false, transformationen: 1, seiten: null, seitenAus: null, sekunden: null },
    ])
    h.ingestiert.mockResolvedValue(['s1', 's4'])
  })

  it('bildet den Preis je Zeichen aus Jobs mit bekannter Quelle und zaehlbarem Umfang, plattformweit', async () => {
    const e = await rechneAltbestandHoch({ ...AUFTRAG, vorschau: true })
    // Fremde Library: nur die Kennungen der gemessenen Quellen gehen in die Zaehlung, mit ihrer eigenen Index-Sammlung.
    expect(h.twinUmfang).toHaveBeenCalledWith('lib-2', ['f1', 'f2'])
    expect(h.indexUmfang).toHaveBeenCalledWith({ libraryId: 'lib-1', sammlung: 'doc_meta__lib-1' }, ['m1'])
    // Drei Jobs mit Umfang: m1 (0,002 / 20.000), f1 (0,003 / 30.000) — und m2, f2 ohne Transkript nicht.
    const jeZeichen = e.preiseNichtBenutzt.find((p) => p.schritt === 'transformation' && p.einheit === 'zeichen' && p.modell === null)
    expect(jeZeichen).toMatchObject({ preisJeEinheitUsd: 0.0000001, stichprobe: { jobs: 2, menge: 50_000, libraries: 2 } })
    expect(e.umfang).toEqual({ mindestJobs: 3, eintraegeMitQuelle: 5, eintraegeOhneQuelle: 1, ohneUmfang: { transformation: 2 }, librariesNichtGezaehlt: 0, ausgeschlossenEingang: 0, transkriptAlterAufbau: 0, indexZeitlimit: { eigene: false, fremde: 0 } })
    // Zwei Jobs sind unter der Schwelle: Es bleibt beim Preis je Artefakt, und der Posten sagt warum.
    expect(e.posten.filter((p) => p.schritt === 'transformation').map((p) => [p.einheit, p.dokumente, p.modell, p.preisJeModell, p.rueckfall])).toEqual([
      ['artefakte', 1, 'modell-a', true, 'stichprobe_zu_klein'],
      ['artefakte', 2, null, false, 'stichprobe_zu_klein'],
      ['artefakte', 1, null, false, 'umfang_unbekannt'],
    ])
    expect(e.bestand).toMatchObject({ transformationen: 4, transformationenMitModell: 1, mitTranskriptUmfang: 2, ingestiert: 2, ingestiertMitUmfang: 1 })
  })

  it('rechnet je Zeichen, sobald die Stichprobe reicht, und schreibt Einheit, Modell und Rueckfall in den Block', async () => {
    const basis = h.gemessen.getMockImplementation() as (id: string) => Promise<{ abgeschnitten: boolean; eintraege: unknown[] }>
    h.gemessen.mockImplementation(async (libraryId: string) => {
      const g = await basis(libraryId)
      return libraryId === 'lib-2' ? { ...g, eintraege: [...g.eintraege, { jobId: 'j3', schritt: 'transformation', sourceItemId: 'f1', aufrufe: [tr('p7', 'modell-b', 0.003)] }] } : g
    })
    h.ersetze.mockResolvedValue({ geschrieben: 5, ersetzt: 0, ersetzteLaeufe: [] })
    const e = await rechneAltbestandHoch({ ...AUFTRAG, vorschau: false })
    // 0,008 USD fuer 80.000 Zeichen aus drei Jobs.
    expect(e.preise.find((p) => p.schritt === 'transformation' && p.einheit === 'zeichen')).toMatchObject({ modell: null, preisJeEinheitUsd: 0.0000001, stichprobe: { jobs: 3, menge: 80_000 } })
    const posten = (h.ersetze.mock.calls[0] as [string, string, Array<{ schritt: string; hochrechnung: Record<string, unknown> }>])[2].filter((p) => p.schritt === 'transformation')
    expect(posten.map((p) => p.hochrechnung)).toEqual([
      // s1: eine Transformation mit Modell — das Modell hat keinen eigenen Preis (unter drei Jobs), der Preis gilt ueber alle.
      expect.objectContaining({ einheit: 'zeichen', menge: 100_000, dokumente: 1, kostenUsd: 0.01, modell: 'modell-a', preisJeModell: false, rueckfall: null }),
      // s1 (zweite, aeltere Transformation) und s2: Modell nicht vermerkt.
      expect.objectContaining({ einheit: 'zeichen', menge: 105_000, dokumente: 2, kostenUsd: 0.0105, modell: null, preisJeModell: false, rueckfall: null }),
      expect.objectContaining({ einheit: 'artefakte', menge: 1, dokumente: 1, modell: null, preisJeModell: false, rueckfall: 'umfang_unbekannt' }),
    ])
    // Einbettung: ein Job mit Umfang reicht nicht fuer den Preis je Zeichen.
    expect(e.posten.filter((p) => p.schritt === 'einbettung').map((p) => [p.einheit, p.dokumente, p.rueckfall])).toEqual([['dokumente', 1, 'stichprobe_zu_klein'], ['dokumente', 1, 'umfang_unbekannt']])
  })

  it('bricht nicht ab, wenn sich der Textumfang einer fremden Library nicht zaehlen laesst — zaehlt sie und rechnet weiter', async () => {
    const basis = h.twinUmfang.getMockImplementation() as (lib: string, ids: string[] | null) => Promise<unknown>
    h.twinUmfang.mockImplementation(async (lib: string, ids: string[] | null) => {
      if (lib === 'lib-2') throw new Error('Sammlung nicht lesbar')
      return basis(lib, ids)
    })
    const e = await rechneAltbestandHoch({ ...AUFTRAG, vorschau: true })
    expect(e.umfang).toMatchObject({ librariesNichtGezaehlt: 1, eintraegeMitQuelle: 3 })
    // Die Messwerte der fremden Library zaehlen weiter im Preis je Artefakt.
    expect(e.stichprobe).toMatchObject({ eintraege: 6, nichtGelesen: 0 })
    expect(e.posten.some((p) => p.schritt === 'transformation')).toBe(true)
  })

  it('scheitert laut, wenn der Textumfang der eigenen Library nicht zaehlbar ist oder eine Index-Sammlung fehlt', async () => {
    await expect(rechneAltbestandHoch({ ...AUFTRAG, vorschau: true, indexSammlungen: {} })).rejects.toThrow(/keine Index-Sammlung angegeben/)
    h.twinUmfang.mockRejectedValue(new Error('Sammlung nicht lesbar'))
    await expect(rechneAltbestandHoch({ ...AUFTRAG, vorschau: true })).rejects.toThrow('Sammlung nicht lesbar')
  })

  it('zaehlt die Einbettung einer Library ohne Index-Sammlung als „Umfang nicht zaehlbar"', async () => {
    const e = await rechneAltbestandHoch({ ...AUFTRAG, vorschau: true, indexSammlungen: { 'lib-2': null } })
    expect(h.indexUmfang).not.toHaveBeenCalledWith(expect.objectContaining({ libraryId: 'lib-2' }), expect.anything())
    expect(e.umfang.librariesNichtGezaehlt).toBe(0)
  })

  it('schliesst Jobs an Text-Quellen und Sammeldateien aus dem Preis je Zeichen aus und rechnet solchen Bestand je Stueck', async () => {
    // m1 ist eine Markdown-Quelle, f1 eine Sammeldatei: Ihr Transkript am Twin war nicht der Eingang des Modells.
    const basis = h.twinUmfang.getMockImplementation() as (lib: string, ids: string[] | null) => Promise<Map<string, Record<string, unknown>>>
    h.twinUmfang.mockImplementation(async (lib: string, ids: string[] | null) => {
      const karte = await basis(lib, ids)
      for (const [id, z] of karte) {
        if (id === 'm1') z.sourceName = 'notiz.md'
        if (id === 'f1') z.sammeldatei = true
        if (id === 's2') z.sourceName = 'bericht.txt'
        if (id === 's3') { z.transkriptAlterAufbau = true; z.transkriptZeichen = null }
      }
      return karte
    })
    h.twins.mockResolvedValue([
      { sourceId: 's1', sourceName: 'a.pdf', hatTranskript: false, transformationen: 1, seiten: null, seitenAus: null, sekunden: null },
      { sourceId: 's2', sourceName: 'bericht.txt', hatTranskript: false, transformationen: 1, seiten: null, seitenAus: null, sekunden: null },
      { sourceId: 's3', sourceName: 'c.pdf', hatTranskript: false, transformationen: 1, seiten: null, seitenAus: null, sekunden: null },
    ])
    const e = await rechneAltbestandHoch({ ...AUFTRAG, vorschau: true })
    // Zwei Jobs ausgeschlossen und gezaehlt; es bleibt kein Job mit zaehlbarem Transkript, also kein Preis je Zeichen der Transformation.
    expect(e.umfang).toMatchObject({ ausgeschlossenEingang: 2, eintraegeMitQuelle: 3, ohneUmfang: { transformation: 2 } })
    expect([...e.preise, ...e.preiseNichtBenutzt].some((p) => p.schritt === 'transformation' && p.einheit === 'zeichen')).toBe(false)
    expect(e.posten.filter((p) => p.schritt === 'transformation').map((p) => [p.einheit, p.rueckfall]).sort()).toEqual([
      ['artefakte', 'eingang_nicht_transkript'], ['artefakte', 'ohne_umfangspreis'], ['artefakte', 'transkript_alter_aufbau'],
    ])
    expect(e.bestand).toMatchObject({ mitTranskriptUmfang: 1, eingangNichtTranskript: 1, transkriptAlterAufbau: 1 })
  })

  it('faellt beim Zeitlimit der Chunk-Zaehlung der eigenen Library auf den Preis je Dokument zurueck, statt abzubrechen', async () => {
    const { UmfangZeitlimitError } = await import('@/lib/repositories/textumfang-zaehlen')
    // Wie die echte Zaehlung: Ohne angefragte Dokumente (lib-2 hat keine gemessene Einbettung) gibt es keine Abfrage, also kein Zeitlimit.
    h.indexUmfang.mockImplementation(async (ort: IndexOrt, ids: string[] | null) => { if (ids !== null && ids.length === 0) return new Map(); throw new UmfangZeitlimitError(ort.libraryId) })
    const e = await rechneAltbestandHoch({ ...AUFTRAG, vorschau: true })
    expect(e.umfang.indexZeitlimit).toEqual({ eigene: true, fremde: 0 })
    expect(e.posten.filter((p) => p.schritt === 'einbettung').map((p) => [p.einheit, p.dokumente, p.rueckfall])).toEqual([['dokumente', 2, 'umfang_zeitlimit']])
    // Die Transformation ist davon nicht beruehrt.
    expect(e.posten.some((p) => p.schritt === 'transformation')).toBe(true)
    expect(e.bestand.ingestiertMitUmfang).toBe(0)
  })

  it('zaehlt ein Zeitlimit in einer fremden Library, behaelt aber deren Transformationen im Preis', async () => {
    const { UmfangZeitlimitError } = await import('@/lib/repositories/textumfang-zaehlen')
    const basisGemessen = h.gemessen.getMockImplementation() as (id: string) => Promise<{ abgeschnitten: boolean; eintraege: unknown[] }>
    h.gemessen.mockImplementation(async (libraryId: string) => {
      const g = await basisGemessen(libraryId)
      return libraryId === 'lib-2' ? { ...g, eintraege: [...g.eintraege, { jobId: 'j9', schritt: 'einbettung', sourceItemId: 'f1', aufrufe: [emb('p9', 0.001)] }] } : g
    })
    const basisIndex = h.indexUmfang.getMockImplementation() as (ort: IndexOrt, ids: string[] | null) => Promise<unknown>
    h.indexUmfang.mockImplementation(async (ort: IndexOrt, ids: string[] | null) => {
      if (ort.libraryId === 'lib-2') throw new UmfangZeitlimitError(ort.libraryId)
      return basisIndex(ort, ids)
    })
    const e = await rechneAltbestandHoch({ ...AUFTRAG, vorschau: true })
    expect(e.umfang).toMatchObject({ indexZeitlimit: { eigene: false, fremde: 1 }, librariesNichtGezaehlt: 0, ohneUmfang: { transformation: 2, einbettung: 1 } })
    expect(e.preiseNichtBenutzt.find((p) => p.schritt === 'transformation' && p.einheit === 'zeichen' && p.modell === null)?.stichprobe).toMatchObject({ jobs: 2, libraries: 2 })
  })

  it('zieht gemessene Jobs ohne Quelle nur auf Wunsch ab und nennt, was abgezogen wurde', async () => {
    const ohne = await rechneAltbestandHoch({ ...AUFTRAG, vorschau: true })
    expect(ohne.abgezogen).toBeNull()
    expect(ohne.gemessenOhneQuelle).toEqual({ transformation: 1 })
    const mit = await rechneAltbestandHoch({ ...AUFTRAG, vorschau: true, ohneQuelleAbziehen: true })
    expect(mit.abgezogen).toEqual([expect.objectContaining({ schritt: 'transformation', gemessenOhneQuelle: 1, vorherDokumente: 4, abgezogenDokumente: 1, nichtAbziehbar: 0, anteilig: false })])
    const stueck = (e: typeof mit) => e.posten.filter((p) => p.schritt === 'transformation').reduce((n, p) => n + p.dokumente, 0)
    expect([stueck(ohne), stueck(mit)]).toEqual([4, 3])
    expect(mit.summeUsd).toBeLessThan(ohne.summeUsd ?? 0)
  })
})

describe('twinBestandPipeline', () => {
  it('uebertraegt kein Markdown: nur Namen und Zahlen', () => {
    const projekt = (twinBestandPipeline('lib-1')[1] as { $project: Record<string, unknown> }).$project
    expect(Object.keys(projekt).sort()).toEqual(['_id', 'audioDauer', 'hatTranskript', 'seiten', 'seitenTransformation', 'sourceId', 'sourceName', 'transformationen', 'videoDauer'])
    expect(JSON.stringify(projekt)).not.toContain('markdown')
  })
})
