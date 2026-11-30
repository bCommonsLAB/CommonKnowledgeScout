/** Welle K5, Teil 2: Preise je Einheit aus gemessenen Laeufen. */
import { describe, expect, it } from 'vitest'
import { artAusZeilen, einheitspreise, findePreis, type GemessenerEintrag } from '@/lib/verbrauch/einheitspreise'
import type { VerbrauchAufruf, VerbrauchZeile } from '@/lib/verbrauch/erschliessung-typen'

const zeile = (ueber: Partial<VerbrauchZeile>): VerbrauchZeile => ({ zweck: 'mistral_ocr', modell: 'm', einheit: 'seiten', menge: 10, promptTokens: null, completionTokens: null, kostenUsd: 0.01, gescheitert: false, ...ueber })
function aufruf(zeilen: VerbrauchZeile[], ueber: Partial<VerbrauchAufruf> = {}): VerbrauchAufruf {
  const preise = zeilen.map((z) => z.kostenUsd)
  const kosten = preise.every((p) => p === null) ? null : preise.reduce<number>((s, p) => s + (p ?? 0), 0)
  return { prozessId: `p-${Math.random()}`, zeit: '2026-11-30T09:00:00.000Z', angabe: true, kostenStatus: kosten === null ? 'unbekannt' : preise.includes(null) ? 'untergrenze' : 'bekannt', kostenUsd: kosten, tokens: 0, ausSpeicher: false, zeilen, ...ueber }
}
const eintrag = (libraryId: string, jobId: string, schritt: GemessenerEintrag['schritt'], aufrufe: VerbrauchAufruf[]): GemessenerEintrag => ({ libraryId, jobId, schritt, aufrufe })

describe('einheitspreise', () => {
  it('gibt ohne Stichprobe keinen Preis — nie einen Vorgabewert', () => {
    expect(einheitspreise([])).toEqual([])
    expect(findePreis([], 'extraktion', null, 'seiten')).toBeNull()
  })

  it('teilt Kosten durch Menge je Schritt und Einheit und nennt die Stichprobe', () => {
    const preise = einheitspreise([
      eintrag('lib-a', 'j1', 'extraktion', [aufruf([zeile({ menge: 30, kostenUsd: 0.03 })])]),
      eintrag('lib-b', 'j2', 'extraktion', [aufruf([zeile({ menge: 80, kostenUsd: 0.08 })])]),
      eintrag('lib-b', 'j3', 'extraktion', [aufruf([zeile({ zweck: 'transcription', einheit: 'sekunden', menge: 600, kostenUsd: 0.045 })])]),
    ])
    const seite = findePreis(preise, 'extraktion', null, 'seiten')
    expect(seite?.preisUsd).toBeCloseTo(0.001)
    expect(seite?.stichprobe).toEqual({ zeilen: 2, jobs: 2, menge: 110, libraries: 2 })
    expect(findePreis(preise, 'extraktion', null, 'sekunden')?.preisUsd).toBeCloseTo(0.000075)
  })

  it('laesst gescheiterte Zeilen, Zeilen ohne Preis und Laeufe aus dem Speicher weg', () => {
    const preise = einheitspreise([
      eintrag('lib-a', 'j1', 'transformation', [aufruf([zeile({ zweck: 'template_transform', einheit: 'tokens', menge: 1000, kostenUsd: 0.001 })])]),
      eintrag('lib-a', 'j2', 'transformation', [aufruf([zeile({ zweck: 'template_transform', einheit: 'tokens', menge: 9000, kostenUsd: 0.5, gescheitert: true })])]),
      eintrag('lib-a', 'j3', 'transformation', [aufruf([zeile({ zweck: 'template_transform', einheit: 'tokens', menge: 5000, kostenUsd: null })])]),
      eintrag('lib-a', 'j4', 'transformation', [aufruf([zeile({ zweck: 'template_transform', einheit: 'tokens', menge: 7000, kostenUsd: 0 })], { ausSpeicher: true, kostenStatus: 'aus_speicher', kostenUsd: 0 })]),
    ])
    const token = findePreis(preise, 'transformation', null, 'tokens')
    expect(token?.preisUsd).toBeCloseTo(0.000001)
    expect(token?.stichprobe).toEqual({ zeilen: 1, jobs: 1, menge: 1000, libraries: 1 })
  })

  it('bildet den Preis je Dokument nur aus Jobs mit vollstaendig bekannten Kosten', () => {
    const preise = einheitspreise([
      eintrag('lib-a', 'j1', 'einbettung', [aufruf([zeile({ zweck: 'embedding', einheit: 'tokens', menge: 1000, kostenUsd: 0.002 })])]),
      eintrag('lib-b', 'j2', 'einbettung', [aufruf([zeile({ zweck: 'embedding', einheit: 'tokens', menge: 3000, kostenUsd: 0.006 })])]),
      // Untergrenze: ein Aufruf ohne Preis — der Job geht nicht in den Preis je Dokument ein.
      eintrag('lib-b', 'j3', 'einbettung', [aufruf([zeile({ einheit: 'tokens', menge: 10, kostenUsd: 1 })]), aufruf([zeile({ einheit: 'tokens', menge: 10, kostenUsd: null })])]),
    ])
    const dok = findePreis(preise, 'einbettung', null, 'dokumente')
    expect(dok?.preisUsd).toBeCloseTo(0.004)
    expect(dok?.stichprobe).toEqual({ zeilen: 2, jobs: 2, menge: 2, libraries: 2 })
  })

  it('trennt den Preis je Dokument der Extraktion nach Art der Quelle', () => {
    const preise = einheitspreise([
      eintrag('lib-a', 'j1', 'extraktion', [aufruf([zeile({ menge: 30, kostenUsd: 0.03 })])]),
      eintrag('lib-a', 'j2', 'extraktion', [aufruf([zeile({ zweck: 'transcription', einheit: 'sekunden', menge: 6000, kostenUsd: 0.45 })])]),
    ])
    expect(findePreis(preise, 'extraktion', 'pdf', 'dokumente')?.preisUsd).toBeCloseTo(0.03)
    expect(findePreis(preise, 'extraktion', 'aufnahme', 'dokumente')?.preisUsd).toBeCloseTo(0.45)
    // Kein gemischter Preis ueber alle Arten.
    expect(findePreis(preise, 'extraktion', null, 'dokumente')).toBeNull()
    expect(findePreis(preise, 'extraktion', 'bild', 'dokumente')).toBeNull()
  })
})

describe('Stueckpreise: Nenner und gescheiterte Aufrufe', () => {
  const t = (menge: number, kostenUsd: number | null, ueber: Partial<VerbrauchZeile> = {}) => zeile({ zweck: 'template_transform', einheit: 'tokens', menge, kostenUsd, ...ueber })

  it('laesst im Preis je Dokument Jobs mit gescheiterter Zeile weg — wie im Preis je Einheit', () => {
    const preise = einheitspreise([
      eintrag('lib-a', 'j1', 'einbettung', [aufruf([t(1000, 0.002)])]),
      // Vollstaendig bepreist, aber gescheitert: zaehlt nicht in den Preis je Dokument.
      eintrag('lib-a', 'j2', 'einbettung', [aufruf([t(1000, 0.002)]), aufruf([t(50000, 0.9, { gescheitert: true })])]),
    ])
    const dok = findePreis(preise, 'einbettung', null, 'dokumente')
    expect(dok?.preisUsd).toBeCloseTo(0.002)
    expect(dok?.stichprobe).toMatchObject({ jobs: 1, menge: 1 })
  })

  it('bildet den Preis der Transformation je gelungenem Aufruf, nicht je Job', () => {
    const preise = einheitspreise([
      // Ein Job, drei Aufrufe (drei Artefakte): 0,06 USD — je Artefakt 0,02, nicht 0,06 je Job.
      eintrag('lib-a', 'j1', 'transformation', [aufruf([t(1000, 0.02)]), aufruf([t(1000, 0.02)]), aufruf([t(1000, 0.02)])]),
      eintrag('lib-b', 'j2', 'transformation', [
        aufruf([t(1000, 0.04)]),
        aufruf([t(9000, 0.5, { gescheitert: true })]),
        aufruf([t(1000, null)]),
        aufruf([t(1000, 0)], { ausSpeicher: true, kostenStatus: 'aus_speicher', kostenUsd: 0 }),
      ]),
    ])
    const artefakt = findePreis(preise, 'transformation', null, 'artefakte')
    expect(artefakt?.preisUsd).toBeCloseTo(0.025)
    expect(artefakt?.stichprobe).toEqual({ zeilen: 4, jobs: 2, menge: 4, libraries: 2 })
    // Fuer diesen Schritt gibt es keinen Preis je Job.
    expect(findePreis(preise, 'transformation', null, 'dokumente')).toBeNull()
    expect(findePreis(einheitspreise([eintrag('lib-a', 'j1', 'bildanalyse', [aufruf([t(100, 0.0009)])])]), 'bildanalyse', null, 'artefakte')?.preisUsd).toBeCloseTo(0.0009)
  })
})

describe('artAusZeilen', () => {
  it('liest die Art aus Einheit und Zweck, und nennt keine bei gemischten oder unbekannten Zeilen', () => {
    expect(artAusZeilen([aufruf([zeile({})])])).toBe('pdf')
    expect(artAusZeilen([aufruf([zeile({ zweck: 'audio', einheit: 'tokens' })])])).toBe('aufnahme')
    expect(artAusZeilen([aufruf([zeile({ zweck: 'irgendwas', einheit: 'tokens' })])])).toBeNull()
    expect(artAusZeilen([aufruf([zeile({}), zeile({ einheit: 'sekunden' })])])).toBeNull()
  })
})
