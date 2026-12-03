/** Welle K7: Summe der Admin-Sicht „Kosten" über alle Libraries. */
import { describe, expect, it } from 'vitest'
import { inEur, kostenSumme, summenStatus } from '@/lib/verbrauch/admin-kosten'
import type { DatenhaltungAnteil } from '@/types/admin-datenhaltung'
import type { KostenErstellen, KostenZeile } from '@/types/admin-kosten'

/** Die Summe der Zeilen kennt die Datenhaltung nicht — sie steht in der Antwort als eigener Block (K6). */
const OHNE: DatenhaltungAnteil = { zustand: 'kein_beleg', betragEur: null, anteil: null, belegtBytes: null, herkunft: null }

function zeile(libraryId: string, erstellen: Partial<KostenErstellen>, befragen = { fragen: 0, kostenEur: 0 as number | null, ohnePreis: 0, abgeschnitten: false }): KostenZeile {
  return {
    libraryId, label: libraryId, datenhaltung: OHNE, befragen,
    erstellen: {
      kostenUsd: null, kostenEur: null, kostenStatus: null, jobs: 0, ohneAngabe: 0, abgeschnitten: false, von: null,
      hochgerechnetUsd: null, hochgerechnetEur: null, gemessenAnteil: null, gemessenAnteilMindestens: false, hochrechnungVom: null,
      energieWh: 0, hochgerechnetEnergieWh: null, hochgerechnetEnergieUnvollstaendig: false, ...erstellen,
    },
  }
}

describe('inEur', () => {
  it('rechnet nur mit Betrag und Kurs', () => {
    expect(inEur(2, 0.5)).toBe(1)
    expect(inEur(2, null)).toBeNull()
    expect(inEur(null, 0.5)).toBeNull()
  })
})

describe('summenStatus', () => {
  it('ist null, solange keine Library etwas erfasst hat', () => {
    expect(summenStatus([null, null], false)).toBeNull()
    expect(summenStatus([], true)).toBeNull()
  })
  it('bleibt bekannt, wenn alle Beträge vollständig sind (kostenlos zählt mit)', () => {
    expect(summenStatus(['bekannt', 'kostenlos', null], false)).toBe('bekannt')
  })
  it('wird zur Untergrenze durch fehlenden Preis oder unvollständiges Lesen', () => {
    expect(summenStatus(['bekannt', 'unbekannt'], false)).toBe('untergrenze')
    expect(summenStatus(['bekannt', 'untergrenze'], false)).toBe('untergrenze')
    expect(summenStatus(['bekannt'], true)).toBe('untergrenze')
    expect(summenStatus(['kostenlos', 'unbekannt'], false)).toBe('untergrenze')
  })
  it('unterscheidet „ohne Preis" von „kostenlos"', () => {
    expect(summenStatus(['unbekannt', 'unbekannt'], false)).toBe('unbekannt')
    expect(summenStatus(['kostenlos', 'aus_speicher'], false)).toBe('kostenlos')
  })
})

describe('kostenSumme', () => {
  it('summiert Beträge, Jobs und Fragen; Libraries ohne Einträge zählen nicht als 0', () => {
    const s = kostenSumme([
      zeile('lib-a', { kostenUsd: 0.1, kostenEur: 0.09, kostenStatus: 'bekannt', jobs: 2, von: '2026-11-30T10:00:00.000Z' }, { fragen: 3, kostenEur: 0.2, ohnePreis: 1, abgeschnitten: false }),
      zeile('lib-b', { kostenUsd: 0.2, kostenEur: 0.18, kostenStatus: 'bekannt', jobs: 1, ohneAngabe: 1, von: '2026-11-30T09:00:00.000Z' }, { fragen: 1, kostenEur: 0.1, ohnePreis: 0, abgeschnitten: false }),
      zeile('lib-c', {}),
    ], 0.9)
    expect(s.erstellen).toMatchObject({ kostenUsd: 0.3, kostenStatus: 'bekannt', jobs: 3, ohneAngabe: 1, unvollstaendig: false, von: '2026-11-30T09:00:00.000Z' })
    expect(s.erstellen.kostenEur).toBeCloseTo(0.27)
    expect(s.befragen.fragen).toBe(4)
    expect(s.befragen.ohnePreis).toBe(1)
    expect(s.befragen.kostenEur).toBeCloseTo(0.3)
    expect(s).not.toHaveProperty('datenhaltung')
    expect(s.fehler).toBe(0)
  })
  it('liefert ohne Kurs keine Euro-Beträge', () => {
    const s = kostenSumme([zeile('lib-a', { kostenUsd: 0.1, kostenStatus: 'bekannt' }, { fragen: 2, kostenEur: null, ohnePreis: 0, abgeschnitten: false })], null)
    expect(s.erstellen).toMatchObject({ kostenUsd: 0.1, kostenEur: null })
    expect(s.befragen).toMatchObject({ fragen: 2, kostenEur: null })
  })
  it('macht die Summe zur Untergrenze, wenn eine Library nicht gelesen wurde', () => {
    const kaputt: KostenZeile = { libraryId: 'lib-b', label: null, erstellen: null, befragen: null, datenhaltung: OHNE, fehler: 'Zeitüberschreitung' }
    const s = kostenSumme([zeile('lib-a', { kostenUsd: 0.1, kostenStatus: 'bekannt' }), kaputt], 1)
    expect(s.fehler).toBe(1)
    expect(s.erstellen).toMatchObject({ kostenUsd: 0.1, kostenStatus: 'untergrenze', unvollstaendig: true })
    expect(s.befragen.unvollstaendig).toBe(true)
  })
  it('hat keinen Betrag, wenn nirgends etwas erfasst ist oder kein Preis bekannt ist', () => {
    expect(kostenSumme([zeile('lib-a', {})], 1).erstellen).toMatchObject({ kostenUsd: null, kostenEur: null, kostenStatus: null })
    expect(kostenSumme([zeile('lib-a', { kostenStatus: 'unbekannt' })], 1).erstellen).toMatchObject({ kostenUsd: null, kostenStatus: 'unbekannt' })
  })
})

describe('kostenSumme mit Hochrechnung (K5)', () => {
  it('fuehrt Hochgerechnetes neben dem gemessenen Betrag und nennt den gemessenen Anteil', () => {
    const s = kostenSumme([
      zeile('lib-a', { kostenUsd: 1, kostenEur: 0.9, kostenStatus: 'bekannt', jobs: 2, hochgerechnetUsd: 3, hochgerechnetEur: 2.7, gemessenAnteil: 0.25, hochrechnungVom: '2026-11-30T12:00:00.000Z' }),
      zeile('lib-b', { kostenUsd: 1, kostenEur: 0.9, kostenStatus: 'bekannt', jobs: 1 }),
    ], 0.9)
    // Der gemessene Betrag bleibt gemessen: 2 USD, nicht 5.
    expect(s.erstellen).toMatchObject({ kostenUsd: 2, kostenStatus: 'bekannt', hochgerechnetUsd: 3, hochgerechnetLibraries: 1 })
    expect(s.erstellen.hochgerechnetEur).toBeCloseTo(2.7)
    expect(s.erstellen.gemessenAnteil).toBeCloseTo(0.4)
  })

  it('ohne Hochrechnung bleibt der hochgerechnete Betrag null, nicht 0', () => {
    const s = kostenSumme([zeile('lib-a', { kostenUsd: 1, kostenEur: 0.9, kostenStatus: 'bekannt', jobs: 1 })], 0.9)
    expect(s.erstellen).toMatchObject({ hochgerechnetUsd: null, hochgerechnetEur: null, hochgerechnetLibraries: 0, gemessenAnteil: 1 })
  })

  it('nennt keinen Anteil, wenn der gemessene Teil keinen Preis hat, und eine Untergrenze als solche', () => {
    const ohnePreis = kostenSumme([zeile('lib-a', { kostenStatus: 'unbekannt', jobs: 1, hochgerechnetUsd: 3, hochgerechnetEur: 2.7 })], 0.9)
    expect(ohnePreis.erstellen).toMatchObject({ kostenUsd: null, kostenStatus: 'unbekannt', hochgerechnetUsd: 3, gemessenAnteil: null, gemessenAnteilMindestens: false })
    const untergrenze = kostenSumme([zeile('lib-a', { kostenUsd: 1, kostenEur: 0.9, kostenStatus: 'untergrenze', jobs: 1, hochgerechnetUsd: 3, hochgerechnetEur: 2.7 })], 0.9)
    expect(untergrenze.erstellen).toMatchObject({ gemessenAnteil: 0.25, gemessenAnteilMindestens: true })
  })
})
