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
  leseErschliessungVerbrauch, leseErschliessungVerbrauchFuerAuswertung, speichereVerbrauchAufruf, type VerbrauchSchluessel,
} from '@/lib/repositories/erschliessung-verbrauch-repo'
import {
  ersetzeHochrechnung, leseGemessenenVerbrauch, leseGespeicherteProzessIds, leseHochrechnungen,
} from '@/lib/repositories/erschliessung-hochrechnung-repo'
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
