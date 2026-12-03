/** Welle K5, Teil 3: Auswahl dessen, was hochgerechnet wird — und was nicht. */
import { describe, expect, it } from 'vitest'
import type { EinheitsPreis } from '@/lib/verbrauch/einheitspreise'
import { gemessenSchluessel, hochrechnungPlanen, type QuellBestand } from '@/lib/verbrauch/hochrechnung-planen'
import { quellArtAusName } from '@/lib/verbrauch/hochrechnung-typen'
import { kodiereQuellKennung } from '@/lib/secretary/korrelation'

const STICHPROBE = { zeilen: 5, jobs: 5, menge: 286, libraries: 3 }
const preis = (schritt: EinheitsPreis['schritt'], art: EinheitsPreis['art'], einheit: EinheitsPreis['einheit'], preisUsd: number): EinheitsPreis => ({ schritt, art, einheit, modell: null, preisUsd, energieWhJeEinheit: 2, stichprobe: STICHPROBE })
const quelle = (sourceId: string, sourceName: string, ueber: Partial<QuellBestand> = {}): QuellBestand => ({ sourceId, sourceName, hatTranskript: true, transformationen: 0, seiten: null, sekunden: null, transkriptZeichen: null, transformationsModelle: [], ...ueber })
const PREISE = [
  preis('extraktion', null, 'seiten', 0.001),
  preis('extraktion', 'pdf', 'dokumente', 0.04),
  preis('transformation', null, 'artefakte', 0.02),
  preis('einbettung', null, 'dokumente', 0.005),
]
const plan = (quellen: QuellBestand[], o: { ingestiert?: string[]; gemessen?: string[]; preise?: EinheitsPreis[]; indexZeichen?: Record<string, number>; preiseZuKlein?: EinheitsPreis[] } = {}) =>
  hochrechnungPlanen({
    quellen, ingestiert: o.ingestiert ?? [], gemessen: new Set(o.gemessen ?? []), preise: o.preise ?? PREISE,
    indexZeichen: new Map(Object.entries(o.indexZeichen ?? {})), preiseZuKlein: o.preiseZuKlein ?? [],
  })

describe('quellArtAusName', () => {
  it('ordnet nach Endung und raet bei unbekannten nicht', () => {
    expect(['a.PDF', 'b.mp3', 'c.mp4', 'd.docx', 'e.png', 'f.md', 'g.xyz', 'ohne'].map(quellArtAusName))
      .toEqual(['pdf', 'aufnahme', 'aufnahme', 'office', 'bild', 'text', 'sonstige', 'sonstige'])
  })
})

describe('hochrechnungPlanen', () => {
  it('nimmt den Preis je Seite, wo die Seitenzahl gespeichert ist, sonst den je Dokument', () => {
    const p = plan([quelle('s1', 'a.pdf', { seiten: 30 }), quelle('s2', 'b.pdf', { seiten: 70 }), quelle('s3', 'c.pdf')])
    expect(p.posten).toEqual([
      expect.objectContaining({ schritt: 'extraktion', art: 'pdf', einheit: 'seiten', dokumente: 2, menge: 100, kostenUsd: 0.1, ohneModell: false }),
      expect.objectContaining({ schritt: 'extraktion', art: 'pdf', einheit: 'dokumente', dokumente: 1, menge: 1, kostenUsd: 0.04 }),
    ])
  })

  it('schaetzt eine gemessene Quelle nicht noch einmal — je Schritt', () => {
    const lang = 'L1ZvcmhhYmVuL0RhdGVpLnBkZg=='
    const p = plan(
      [quelle('s1', 'a.pdf', { seiten: 30, transformationen: 2 }), quelle(lang, 'b.pdf', { seiten: 10 })],
      { gemessen: [gemessenSchluessel('s1', 'extraktion'), gemessenSchluessel(kodiereQuellKennung(lang), 'extraktion')], ingestiert: ['s1'] },
    )
    // Extraktion beider Quellen ist gemessen; Transformation und Einbettung von s1 nicht.
    // Zwei Transformationen am Twin = zwei Artefakte, mal Preis je gelungenem Aufruf.
    expect(p.posten.map((x) => [x.schritt, x.einheit, x.dokumente, x.kostenUsd])).toEqual([['transformation', 'artefakte', 2, 0.04], ['einbettung', 'dokumente', 1, 0.005]])
    expect(p.ausgelassen).toContainEqual({ schritt: 'extraktion', art: 'pdf', dokumente: 2, grund: 'schon_gemessen' })
  })

  it('laesst eine Art ohne Stichprobe aus und zaehlt sie', () => {
    const p = plan([quelle('s1', 'a.mp3', { sekunden: 600 }), quelle('s2', 'b.mp3'), quelle('s3', 'c.xyz')])
    expect(p.posten).toEqual([])
    expect(p.ausgelassen).toContainEqual({ schritt: 'extraktion', art: 'aufnahme', dokumente: 2, grund: 'ohne_stichprobe' })
    expect(p.ausgelassen).toContainEqual({ schritt: 'extraktion', art: 'sonstige', dokumente: 1, grund: 'unbekannte_art' })
  })

  it('haelt Wege ohne Modell als 0 fest, statt sie zu uebergehen', () => {
    const p = plan([quelle('s1', 'a.docx'), quelle('s2', 'b.md'), quelle('s3', 'c.md')], { preise: [] })
    expect(p.posten).toEqual([
      { schritt: 'extraktion', art: 'office', einheit: 'dokumente', dokumente: 1, menge: 1, preis: null, kostenUsd: 0, energieWh: 0, ohneModell: true },
      { schritt: 'extraktion', art: 'text', einheit: 'dokumente', dokumente: 2, menge: 2, preis: null, kostenUsd: 0, energieWh: 0, ohneModell: true },
    ])
  })

  it('schaetzt nur, was nachweislich stattgefunden hat', () => {
    const p = plan([quelle('s1', 'a.pdf', { hatTranskript: false })], { ingestiert: ['s9', 's9'] })
    expect(p.posten.map((x) => [x.schritt, x.dokumente, x.kostenUsd])).toEqual([['einbettung', 1, 0.005]])
  })

  it('zaehlt die Transformation eines Bilds als Bildanalyse und meldet nicht Auszaehlbares', () => {
    const p = plan([quelle('s1', 'a.png', { hatTranskript: false, transformationen: 1 })], { preise: [preis('bildanalyse', null, 'artefakte', 0.0009)] })
    expect(p.posten).toEqual([expect.objectContaining({ schritt: 'bildanalyse', einheit: 'artefakte', dokumente: 1, kostenUsd: 0.0009 })])
    expect(p.ausgelassen.filter((a) => a.grund === 'nicht_auszaehlbar').map((a) => a.schritt)).toEqual(['uebersetzung', 'cover', 'beziehungen', 'ueberschneidung'])
  })

  it('nimmt fuer Transformationen keinen Preis je Job — ohne Preis je Artefakt wird nicht geschaetzt', () => {
    const p = plan([quelle('s1', 'a.pdf', { hatTranskript: false, transformationen: 3 })], { preise: [preis('transformation', null, 'dokumente', 0.5)] })
    expect(p.posten).toEqual([])
    expect(p.ausgelassen).toContainEqual({ schritt: 'transformation', art: null, dokumente: 3, grund: 'ohne_stichprobe' })
  })
})
