/** Welle K5: der Lauf der Hochrechnung — Stichprobe, Bestand, Vorschau gegen Schreiben. */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ gemessen: vi.fn(), hochrechnungen: vi.fn(), ersetze: vi.fn(), twins: vi.fn(), ingestiert: vi.fn() }))
vi.mock('@/lib/repositories/erschliessung-hochrechnung-repo', () => ({ leseGemessenenVerbrauch: h.gemessen, leseHochrechnungen: h.hochrechnungen, ersetzeHochrechnung: h.ersetze }))
vi.mock('@/lib/repositories/bestand-zaehlen', async (original) => ({ ...(await original<typeof import('@/lib/repositories/bestand-zaehlen')>()), zaehleTwinBestand: h.twins, leseIngestierteFileIds: h.ingestiert }))

import { twinBestandPipeline } from '@/lib/repositories/bestand-zaehlen'
import { rechneAltbestandHoch } from '@/lib/verbrauch/hochrechnung-lauf'

const ocr = (seiten: number) => ({ prozessId: `p${seiten}`, zeit: '2026-11-30T09:00:00.000Z', angabe: true, kostenStatus: 'bekannt', kostenUsd: seiten / 1000, tokens: 0, ausSpeicher: false, zeilen: [{ zweck: 'mistral_ocr', modell: 'ocr', einheit: 'seiten', menge: seiten, promptTokens: null, completionTokens: null, kostenUsd: seiten / 1000, gescheitert: false }] })
const AUFTRAG = { libraryId: 'lib-1', libraryKey: 'doc_meta__lib-1', lauf: 'lauf-1', jetzt: '2026-11-30T12:00:00.000Z', stichprobeLibraries: ['lib-1', 'lib-2'] }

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
      preisJeEinheitUsd: expect.closeTo(0.001, 9), kostenUsd: 0.4, ohneModell: false, stichprobe: { zeilen: 3, jobs: 3, menge: 100, libraries: 2 },
    } })
    expect(posten[1].hochrechnung).toMatchObject({ art: 'office', einheit: 'dokumente', preisJeEinheitUsd: 0, kostenUsd: 0, ohneModell: true, stichprobe: { zeilen: 0, jobs: 0, menge: 0, libraries: 0 } })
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

describe('twinBestandPipeline', () => {
  it('uebertraegt kein Markdown: nur Namen und Zahlen', () => {
    const projekt = (twinBestandPipeline('lib-1')[1] as { $project: Record<string, unknown> }).$project
    expect(Object.keys(projekt).sort()).toEqual(['_id', 'audioDauer', 'hatTranskript', 'seiten', 'seitenTransformation', 'sourceId', 'sourceName', 'transformationen', 'videoDauer'])
    expect(JSON.stringify(projekt)).not.toContain('markdown')
  })
})
