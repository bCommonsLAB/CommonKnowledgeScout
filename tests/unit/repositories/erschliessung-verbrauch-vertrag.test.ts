/**
 * Contract-Test `erschliessung_verbrauch` (Welle P1): dieselben Faelle ueber
 * die Fassaden `erschliessung-verbrauch-repo` (Messung, Lesen) und
 * `erschliessung-hochrechnung-repo` (Nachtrag K5), gegen MongoDB (Attrappe,
 * eine Sammlung je Library) und PostgreSQL (PGlite, eine Tabelle).
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/mongodb-service', async () => (await import('../db/mongo-attrappe')).mongoServiceAttrappe())
vi.mock('@/lib/db/postgres', async (original) => (await import('./pg-zustand')).postgresMitTestDatenbank(await original()))

import {
  erschliessungVerbrauchSpeicher, leseErschliessungVerbrauch, leseErschliessungVerbrauchFuerAuswertung, speichereVerbrauchAufruf, type VerbrauchSchluessel,
} from '@/lib/repositories/erschliessung-verbrauch-repo'
import {
  ersetzeHochrechnung, leseGemessenenVerbrauch, leseGespeicherteProzessIds, leseHochrechnungen,
} from '@/lib/repositories/erschliessung-hochrechnung-repo'
import { korrigiereOcrPreise } from '@/lib/verbrauch/ocr-preis-korrektur'
import type { VerbrauchAufruf } from '@/lib/verbrauch/erschliessung-typen'
import type { VerbrauchHochrechnung } from '@/lib/verbrauch/hochrechnung-typen'
import { vertragsTreiber } from './vertrag-treiber'

function aufruf(prozessId: string, zeit: string): VerbrauchAufruf {
  return {
    prozessId, zeit, angabe: true, kostenStatus: 'bekannt', kostenUsd: 0.01, tokens: 100, ausSpeicher: false,
    zeilen: [{ zweck: 'template_transform', modell: 'm1', einheit: 'tokens', menge: 100, promptTokens: 80, completionTokens: 20, kostenUsd: 0.01, gescheitert: false }],
  }
}

const schluessel = (libraryId: string, jobId: string, schritt: VerbrauchSchluessel['schritt'] = 'transformation'): VerbrauchSchluessel =>
  ({ libraryId, jobId, schritt, sourceItemId: `quelle-${jobId}` })

function hochrechnung(lauf: string, einheit: VerbrauchHochrechnung['einheit']): VerbrauchHochrechnung {
  return {
    lauf, datum: '2026-11-01T00:00:00.000Z', art: 'pdf', einheit, menge: 10, dokumente: 2, preisJeEinheitUsd: 0.001, kostenUsd: 0.01,
    ohneModell: false, stichprobe: { jobs: 4, menge: 40, kostenUsd: 0.04 },
  } as unknown as VerbrauchHochrechnung
}

describe.each(vertragsTreiber(['erschliessung_verbrauch']))('erschliessung_verbrauch: $name', (treiber) => {
  beforeAll(() => treiber.oeffnen(), 60_000)
  afterAll(() => treiber.schliessen())
  beforeEach(() => treiber.leeren())

  it('legt je Job und Schritt einen Eintrag an und haengt weitere Aufrufe an', async () => {
    expect(await speichereVerbrauchAufruf(schluessel('lib-a', 'job-1'), aufruf('p1', '2026-12-01T10:00:00.000Z'))).toBe('gespeichert')
    expect(await speichereVerbrauchAufruf(schluessel('lib-a', 'job-1'), aufruf('p2', '2026-12-01T11:00:00.000Z'))).toBe('gespeichert')
    const [eintrag, ...rest] = await leseErschliessungVerbrauch('lib-a')
    expect(rest).toEqual([])
    expect(eintrag).toMatchObject({ libraryId: 'lib-a', jobId: 'job-1', schritt: 'transformation', sourceItemId: 'quelle-job-1', herkunft: 'gemessen', zeit: '2026-12-01T11:00:00.000Z' })
    expect(eintrag.aufrufe).toEqual([aufruf('p1', '2026-12-01T10:00:00.000Z'), aufruf('p2', '2026-12-01T11:00:00.000Z')])
    expect(eintrag).not.toHaveProperty('_id')
    expect(eintrag).not.toHaveProperty('hochrechnung')
  })

  it('zaehlt einen doppelt zugestellten Rueckruf nicht zweimal', async () => {
    await speichereVerbrauchAufruf(schluessel('lib-a', 'job-1'), aufruf('p1', '2026-12-01T10:00:00.000Z'))
    expect(await speichereVerbrauchAufruf(schluessel('lib-a', 'job-1'), aufruf('p1', '2026-12-01T10:00:00.000Z'))).toBe('schon_vorhanden')
    expect((await leseErschliessungVerbrauch('lib-a'))[0].aufrufe).toHaveLength(1)
  })

  it('trennt Libraries und Schritte; filtert nach Job und Zeitraum, neueste zuerst', async () => {
    await speichereVerbrauchAufruf(schluessel('lib-a', 'job-1'), aufruf('p1', '2026-12-01T10:00:00.000Z'))
    await speichereVerbrauchAufruf(schluessel('lib-a', 'job-1', 'extraktion'), aufruf('p2', '2026-12-02T10:00:00.000Z'))
    await speichereVerbrauchAufruf(schluessel('lib-a', 'job-2'), aufruf('p3', '2026-12-03T10:00:00.000Z'))
    await speichereVerbrauchAufruf(schluessel('lib-b', 'job-1'), aufruf('p4', '2026-12-04T10:00:00.000Z'))
    expect((await leseErschliessungVerbrauch('lib-a')).map((e) => e.zeit.slice(0, 10))).toEqual(['2026-12-03', '2026-12-02', '2026-12-01'])
    expect((await leseErschliessungVerbrauch('lib-a', { jobId: 'job-1' })).map((e) => e.schritt)).toEqual(['extraktion', 'transformation'])
    expect((await leseErschliessungVerbrauch('lib-a', { von: '2026-12-02T10:00:00.000Z', bis: '2026-12-03T10:00:00.000Z' })).map((e) => e.jobId)).toEqual(['job-1'])
    expect(await leseErschliessungVerbrauch('lib-a', {}, 1)).toHaveLength(1)
    expect(await leseErschliessungVerbrauch('lib-leer')).toEqual([])
  })

  it('rechnet OCR-Betraege auf den richtigen Seitenpreis um: Vorschau, Lauf, zweiter Lauf', async () => {
    const ocr = (id: string, menge: number, kostenUsd: number | null, rest: Partial<VerbrauchAufruf['zeilen'][number]> = {}): VerbrauchAufruf => ({
      ...aufruf(id, '2026-12-19T10:00:00.000Z'), kostenUsd, tokens: 0,
      zeilen: [{ zweck: 'mistral_ocr', modell: 'mistral-ocr-latest', einheit: 'seiten', menge, promptTokens: null, completionTokens: null, kostenUsd, gescheitert: false, ...rest }],
    })
    await speichereVerbrauchAufruf(schluessel('lib-a', 'job-1', 'extraktion'), ocr('p1', 540, 0.54))
    await speichereVerbrauchAufruf(schluessel('lib-a', 'job-1', 'extraktion'), ocr('p2', 10, 0.5))
    // Vor Welle K3: keine Seitenzahl, nur der Betrag.
    await speichereVerbrauchAufruf(schluessel('lib-a', 'job-2', 'extraktion'), ocr('p3', 0, 0.012, { zweck: 'pdf', einheit: 'tokens' }))
    await speichereVerbrauchAufruf(schluessel('lib-a', 'job-3', 'extraktion'), ocr('p4', 0, null))
    await speichereVerbrauchAufruf(schluessel('lib-a', 'job-4'), aufruf('p5', '2026-12-19T10:00:00.000Z'))
    const soll = { korrigiert: 2, seiten: 552, vorherUsd: 0.552, nachherUsd: 2.208, schonRichtig: 0, ohnePreis: 1, abweichend: [{ jobId: 'job-1', prozessId: 'p2', kostenUsd: 0.5 }], inzwischenGeaendert: 0 }
    const jetzt = '2026-12-22T10:00:00.000Z'
    const vorher = await leseErschliessungVerbrauch('lib-a')
    expect(await korrigiereOcrPreise({ libraryId: 'lib-a', vorschau: true, jetzt })).toMatchObject(soll)
    expect(await leseErschliessungVerbrauch('lib-a')).toEqual(vorher)

    expect(await korrigiereOcrPreise({ libraryId: 'lib-a', vorschau: false, jetzt })).toMatchObject(soll)
    const [job1] = await leseErschliessungVerbrauch('lib-a', { jobId: 'job-1' })
    expect(job1.aufrufe.map((a) => [a.kostenUsd, a.zeilen[0].kostenUsd])).toEqual([[2.16, 2.16], [0.5, 0.5]])
    const [job2] = await leseErschliessungVerbrauch('lib-a', { jobId: 'job-2' })
    expect(job2.aufrufe[0]).toMatchObject({ kostenUsd: 0.048, zeilen: [{ zweck: 'mistral_ocr', einheit: 'seiten', menge: 12, kostenUsd: 0.048 }] })
    expect((await leseErschliessungVerbrauch('lib-a', { jobId: 'job-4' }))[0].aufrufe[0].kostenUsd).toBe(0.01)

    expect(await korrigiereOcrPreise({ libraryId: 'lib-a', vorschau: false, jetzt })).toMatchObject({ korrigiert: 0, schonRichtig: 2, nachherUsd: 0 })
  })

  it('ueberschreibt keinen Eintrag, der seit dem Lesen geaendert wurde', async () => {
    await speichereVerbrauchAufruf(schluessel('lib-a', 'job-1'), aufruf('p1', '2026-12-01T10:00:00.000Z'))
    const speicher = await erschliessungVerbrauchSpeicher('lib-a')
    const ort = { libraryId: 'lib-a', jobId: 'job-1', schritt: 'transformation' as const }
    expect(await speicher.ersetzeAufrufe(ort, [], '2000-01-01T00:00:00.000Z', '2026-12-22T10:00:00.000Z')).toBe(false)
    expect((await leseErschliessungVerbrauch('lib-a'))[0].aufrufe).toHaveLength(1)
  })

  it('ersetzt aeltere Hochrechnungen, laesst gemessene stehen und liest beides fuer die Auswertung', async () => {
    await speichereVerbrauchAufruf(schluessel('lib-a', 'job-1'), aufruf('p1', '2026-12-01T10:00:00.000Z'))
    const erster = await ersetzeHochrechnung('lib-a', '20261101-a', [{ schritt: 'extraktion', hochrechnung: hochrechnung('20261101-a', 'seiten') }])
    expect(erster).toEqual({ geschrieben: 1, ersetzt: 0, ersetzteLaeufe: [] })
    const zweiter = await ersetzeHochrechnung('lib-a', '20261102-b', [
      { schritt: 'extraktion', hochrechnung: hochrechnung('20261102-b', 'seiten') },
      { schritt: 'transformation', hochrechnung: hochrechnung('20261102-b', 'zeichen') },
    ])
    expect(zweiter).toEqual({ geschrieben: 2, ersetzt: 1, ersetzteLaeufe: ['20261101-a'] })

    const hoch = await leseHochrechnungen('lib-a')
    expect(hoch.map((h) => h.jobId).sort()).toEqual(['nachtrag:20261102-b:pdf:seiten', 'nachtrag:20261102-b:pdf:zeichen'])
    expect(hoch[0]).toMatchObject({ herkunft: 'hochgerechnet', nachtragLauf: '20261102-b', aufrufe: [], sourceItemId: null })
    expect(hoch[0].hochrechnung?.lauf).toBe('20261102-b')

    const { eintraege, abgeschnitten } = await leseErschliessungVerbrauchFuerAuswertung('lib-a')
    expect(abgeschnitten).toBe(false)
    expect(eintraege.map((e) => e.herkunft)).toEqual(['gemessen', 'hochgerechnet', 'hochgerechnet'])
    expect(Object.keys(eintraege[0]).sort()).toEqual(['aufrufe', 'herkunft', 'jobId', 'schritt', 'sourceItemId', 'updatedAt', 'zeit'])
    expect(eintraege[1]).toHaveProperty('hochrechnung')
  })

  it('liest gemessene Eintraege und ihre Prozess-Kennungen fuer den Nachtrag', async () => {
    await speichereVerbrauchAufruf(schluessel('lib-a', 'job-1'), aufruf('p1', '2026-12-01T10:00:00.000Z'))
    await speichereVerbrauchAufruf(schluessel('lib-a', 'job-1'), aufruf('p2', '2026-12-01T11:00:00.000Z'))
    await speichereVerbrauchAufruf(schluessel('lib-a', 'job-2', 'extraktion'), aufruf('p3', '2026-12-02T10:00:00.000Z'))
    await ersetzeHochrechnung('lib-a', '20261101-a', [{ schritt: 'extraktion', hochrechnung: hochrechnung('20261101-a', 'seiten') }])
    expect([...await leseGespeicherteProzessIds('lib-a')].sort()).toEqual(['p1', 'p2', 'p3'])
    const { eintraege, abgeschnitten } = await leseGemessenenVerbrauch('lib-a')
    expect(abgeschnitten).toBe(false)
    expect(eintraege.map((e) => `${e.jobId}/${e.schritt}/${e.aufrufe.length}`).sort()).toEqual(['job-1/transformation/2', 'job-2/extraktion/1'])
    expect(eintraege[0]).not.toHaveProperty('zeit')
  })

  it('prueft die Pflichtangaben vor dem Speichern', async () => {
    await expect(speichereVerbrauchAufruf(schluessel('', 'job-1'), aufruf('p1', 'z'))).rejects.toThrow('libraryId und jobId sind Pflicht')
    await expect(speichereVerbrauchAufruf(schluessel('lib-a', 'job-1'), aufruf('', 'z'))).rejects.toThrow('prozessId fehlt')
    await expect(ersetzeHochrechnung('lib-a', 'x', [{ schritt: 'extraktion', hochrechnung: hochrechnung('y', 'seiten') }])).rejects.toThrow('gehoert zu Lauf "y"')
  })
})
