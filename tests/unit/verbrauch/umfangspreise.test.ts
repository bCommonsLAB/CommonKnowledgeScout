/** K5-Nachtrag 2.102.0: Preise je Zeichen aus gemessenen Laeufen — Formel, Ausschluesse, Modell, Mindest-Stichprobe. */
import { describe, expect, it } from 'vitest'
import { einheitspreise, findePreis, modellDesAufrufs } from '@/lib/verbrauch/einheitspreise'
import type { VerbrauchAufruf, VerbrauchZeile } from '@/lib/verbrauch/erschliessung-typen'
import { STICHPROBE_MIN_JOBS } from '@/lib/verbrauch/hochrechnung-typen'
import { trenneNachStichprobe, umfangspreise, type UmfangMessung } from '@/lib/verbrauch/umfangspreise'

const zeile = (modell: string, kostenUsd: number | null, ueber: Partial<VerbrauchZeile> = {}): VerbrauchZeile =>
  ({ zweck: 'template_transform', modell, einheit: 'tokens', menge: 1000, promptTokens: 800, completionTokens: 200, kostenUsd, gescheitert: false, ...ueber })
function aufruf(zeilen: VerbrauchZeile[], ueber: Partial<VerbrauchAufruf> = {}): VerbrauchAufruf {
  const preise = zeilen.map((z) => z.kostenUsd)
  const kosten = preise.every((p) => p === null) ? null : preise.reduce<number>((s, p) => s + (p ?? 0), 0)
  return { prozessId: `p-${Math.random()}`, zeit: '2026-11-30T09:00:00.000Z', angabe: true, kostenStatus: kosten === null ? 'unbekannt' : preise.includes(null) ? 'untergrenze' : 'bekannt', kostenUsd: kosten, tokens: 0, ausSpeicher: false, zeilen, ...ueber }
}
const messung = (jobId: string, schritt: UmfangMessung['schritt'], zeichen: number | null, aufrufe: VerbrauchAufruf[], libraryId = 'lib-a'): UmfangMessung => ({ libraryId, jobId, schritt, aufrufe, zeichen })

describe('umfangspreise', () => {
  it('gibt ohne Stichprobe keinen Preis', () => {
    expect(umfangspreise([])).toEqual({ preise: [], ohneUmfang: {} })
  })

  it('Transformation: Summe der Kosten durch Summe der Transkript-Zeichen, je gelungenem Aufruf einmal', () => {
    // Langes und kurzes Dokument: 0,0135 USD fuer 200.000 Zeichen, 0,0049 USD fuer 3.000 Zeichen.
    const { preise } = umfangspreise([
      messung('j1', 'transformation', 200_000, [aufruf([zeile('modell-a', 0.0135)])]),
      messung('j2', 'transformation', 3_000, [aufruf([zeile('modell-a', 0.0049)])], 'lib-b'),
      // Zwei Aufrufe in einem Job (zwei Vorlagen): das Transkript geht zweimal hinaus.
      messung('j3', 'transformation', 10_000, [aufruf([zeile('modell-b', 0.001)]), aufruf([zeile('modell-b', 0.003)])]),
    ])
    const alle = findePreis(preise, 'transformation', null, 'zeichen')
    expect(alle?.preisUsd).toBeCloseTo((0.0135 + 0.0049 + 0.004) / (200_000 + 3_000 + 20_000), 12)
    expect(alle?.stichprobe).toEqual({ zeilen: 4, jobs: 3, menge: 223_000, libraries: 2 })
    // Je Modell eigene Preise aus denselben Aufrufen.
    expect(findePreis(preise, 'transformation', null, 'zeichen', 'modell-a')?.preisUsd).toBeCloseTo(0.0184 / 203_000, 12)
    expect(findePreis(preise, 'transformation', null, 'zeichen', 'modell-b')?.stichprobe).toEqual({ zeilen: 2, jobs: 1, menge: 20_000, libraries: 1 })
  })

  it('laesst Gescheitertes, Aufrufe ohne Preis und Antworten aus dem Speicher aus dem Preis', () => {
    const { preise } = umfangspreise([
      messung('j1', 'transformation', 1000, [aufruf([zeile('m', 0.001)])]),
      messung('j2', 'transformation', 1000, [aufruf([zeile('m', 0.5, { gescheitert: true })])]),
      messung('j3', 'transformation', 1000, [aufruf([zeile('m', null)])]),
      messung('j4', 'transformation', 1000, [aufruf([zeile('m', 0)], { ausSpeicher: true, kostenStatus: 'aus_speicher' })]),
    ])
    expect(findePreis(preise, 'transformation', null, 'zeichen')).toMatchObject({ preisUsd: 0.000001, stichprobe: { jobs: 1, menge: 1000 } })
  })

  it('zaehlt Eintraege ohne zaehlbaren Umfang, statt sie mit 0 Zeichen einzurechnen', () => {
    const e = umfangspreise([
      messung('j1', 'transformation', null, [aufruf([zeile('m', 0.01)])]),
      messung('j2', 'einbettung', 0, [aufruf([zeile('e', 0.01, { zweck: 'embedding' })])]),
    ])
    expect(e).toEqual({ preise: [], ohneUmfang: { transformation: 1, einbettung: 1 } })
  })

  it('Einbettung: der Job als Ganzes gegen die Zeichen seiner Chunks — nur ueber alle Modelle, nur vollstaendig bekannte Jobs', () => {
    const emb = (kosten: number | null) => zeile('embed', kosten, { zweck: 'embedding' })
    const { preise } = umfangspreise([
      messung('j1', 'einbettung', 360_000, [aufruf([emb(0.01)]), aufruf([emb(0.0064)])]),
      messung('j2', 'einbettung', 10_000, [aufruf([emb(0.0005)])]),
      // Ein Aufruf ohne Preis: Die Kosten des Jobs sind unvollstaendig, er zaehlt nicht.
      messung('j3', 'einbettung', 50_000, [aufruf([emb(0.01)]), aufruf([emb(null)])]),
    ])
    expect(preise).toHaveLength(1)
    expect(preise[0]).toMatchObject({ schritt: 'einbettung', einheit: 'zeichen', modell: null, stichprobe: { zeilen: 3, jobs: 2, menge: 370_000, libraries: 1 } })
    expect(preise[0].preisUsd).toBeCloseTo(0.0169 / 370_000, 12)
  })
})

describe('trenneNachStichprobe', () => {
  const preis = (einheit: 'zeichen' | 'artefakte' | 'seiten', modell: string | null, jobs: number) =>
    ({ schritt: 'transformation' as const, art: null, einheit, modell, preisUsd: 1, stichprobe: { zeilen: jobs, jobs, menge: jobs, libraries: 1 } })

  it('benutzt Preise je Zeichen und Preise eines Modells erst ab der Mindestzahl Jobs', () => {
    expect(STICHPROBE_MIN_JOBS).toBe(3)
    const { benutzbar, zuKlein } = trenneNachStichprobe([
      preis('zeichen', null, 2), preis('zeichen', null, 3), preis('zeichen', 'm', 2), preis('artefakte', 'm', 1), preis('artefakte', 'm', 3),
      // Wie bisher ohne Schwelle: Stueck und Seiten ueber alle Modelle.
      preis('artefakte', null, 1), preis('seiten', null, 1),
    ])
    expect(benutzbar.map((p) => [p.einheit, p.modell, p.stichprobe.jobs])).toEqual([['zeichen', null, 3], ['artefakte', 'm', 3], ['artefakte', null, 1], ['seiten', null, 1]])
    expect(zuKlein.map((p) => [p.einheit, p.modell, p.stichprobe.jobs])).toEqual([['zeichen', null, 2], ['zeichen', 'm', 2], ['artefakte', 'm', 1]])
  })
})

describe('Preis je Artefakt je Modell', () => {
  it('bildet neben dem Preis ueber alle Modelle einen je Modell; ein Aufruf mit zwei Modellen zaehlt nur im gemeinsamen', () => {
    const preise = einheitspreise([
      { libraryId: 'lib-a', jobId: 'j1', schritt: 'transformation', aufrufe: [aufruf([zeile('modell-a', 0.01)]), aufruf([zeile('modell-b', 0.03)])] },
      { libraryId: 'lib-a', jobId: 'j2', schritt: 'transformation', aufrufe: [aufruf([zeile('modell-a', 0.02), zeile('modell-b', 0.02)])] },
    ])
    expect(findePreis(preise, 'transformation', null, 'artefakte')?.preisUsd).toBeCloseTo(0.08 / 3)
    expect(findePreis(preise, 'transformation', null, 'artefakte', 'modell-a')).toMatchObject({ preisUsd: 0.01, stichprobe: { jobs: 1, menge: 1 } })
    expect(findePreis(preise, 'transformation', null, 'artefakte', 'modell-b')?.preisUsd).toBeCloseTo(0.03)
  })

  it('nennt das Modell eines Aufrufs nur, wenn seine gelungenen Zeilen genau eines tragen', () => {
    expect(modellDesAufrufs(aufruf([zeile('modell-a', 0.01), zeile('modell-a', 0.01)]))).toBe('modell-a')
    expect(modellDesAufrufs(aufruf([zeile('modell-a', 0.01), zeile('modell-b', 0.01, { gescheitert: true })]))).toBe('modell-a')
    expect(modellDesAufrufs(aufruf([zeile('modell-a', 0.01), zeile('modell-b', 0.01)]))).toBeNull()
    expect(modellDesAufrufs(aufruf([zeile('', 0.01)]))).toBeNull()
  })
})
