/**
 * Wer hat die Datei hochgeladen? Nachschlag ueber Umbenennen, Ordner-Umzug,
 * Speichern (Loeschen + Neuanlegen) und Loeschen hinweg. Personen sind erfunden.
 */
import { describe, expect, it } from 'vitest'
import { kennungAusRelativemPfad as k } from '@/lib/storage/pfad-kennung'
import { sucheHochlader, type EreignisLeser, type EreignisMitPerson } from '@/lib/urheberschaft/quelle-urheber'

const ANNA = 'anna@example.org'
const BERT = 'bert@example.org'

/** Leser wie das Repo: passende Kennungen, juengste zuerst, vor `vor`. `folge` steht in zeitlicher Reihenfolge. */
function leser(folge: Array<Omit<EreignisMitPerson, 'zeit'>>): EreignisLeser {
  const alle = folge.map((e, i) => ({ ...e, zeit: `2026-01-01T00:00:${String(i).padStart(2, '0')}Z` })).reverse()
  return async (kennungen, vor) => alle.filter((e) =>
    (vor === undefined || e.zeit < vor) && (kennungen.includes(e.sourceId) || (e.vorherigeSourceId !== undefined && kennungen.includes(e.vorherigeSourceId))))
}
const hoch = (person: string, sourceId: string) => ({ aktion: 'hochgeladen' as const, person, sourceId })

describe('sucheHochlader', () => {
  it('nennt die Person; ohne Eintrag ist sie nicht bekannt', async () => {
    expect(await sucheHochlader('id-1', leser([hoch(ANNA, 'id-1')]))).toBe(ANNA)
    expect(await sucheHochlader('id-2', leser([hoch(ANNA, 'id-1')]))).toBeNull()
  })

  it('Aendern durch eine andere Person macht sie nicht zur Hochladerin', async () => {
    const l = leser([hoch(ANNA, 'id-1'), { aktion: 'ersetzt', person: BERT, sourceId: 'id-1' }])
    expect(await sucheHochlader('id-1', l)).toBe(ANNA)
    // Datei aelter als das Protokoll: nur das Aendern ist bekannt.
    expect(await sucheHochlader('alt', leser([{ aktion: 'ersetzt', person: BERT, sourceId: 'alt' }]))).toBeNull()
  })

  it('folgt Umbenennen und Umzug des Ordners darueber', async () => {
    const l = leser([
      hoch(ANNA, k('A/x.pdf')),
      { aktion: 'verschoben', person: BERT, sourceId: k('A/y.pdf'), vorherigeSourceId: k('A/x.pdf') },
      { aktion: 'verschoben', person: BERT, sourceId: k('B'), vorherigeSourceId: k('A') },
    ])
    expect(await sucheHochlader(k('B/y.pdf'), l)).toBe(ANNA)
  })

  it('Speichern der Oberflaeche (loeschen, neu anlegen) behaelt die Person — auch mit neuer Kennung', async () => {
    for (const neu of ['id-1', 'id-neu']) {
      const l = leser([
        hoch(ANNA, 'id-1'),
        { aktion: 'geloescht', person: BERT, sourceId: 'id-1' },
        { aktion: 'ersetzt', person: BERT, sourceId: neu, vorherigeSourceId: 'id-1' },
      ])
      expect(await sucheHochlader(neu, l)).toBe(ANNA)
    }
  })

  it('unter derselben Kennung liegt eine andere Datei: geloescht oder weggezogen heisst nicht bekannt', async () => {
    const pfad = k('A/x.pdf')
    expect(await sucheHochlader(pfad, leser([hoch(ANNA, pfad), { aktion: 'geloescht', person: BERT, sourceId: pfad }]))).toBeNull()
    expect(await sucheHochlader(pfad, leser([hoch(ANNA, pfad), { aktion: 'geloescht', person: BERT, sourceId: k('A') }]))).toBeNull()
    expect(await sucheHochlader(pfad, leser([hoch(ANNA, pfad), { aktion: 'verschoben', person: BERT, sourceId: k('C/x.pdf'), vorherigeSourceId: pfad }]))).toBeNull()
    expect(await sucheHochlader(pfad, leser([hoch(ANNA, pfad), { aktion: 'verschoben', person: BERT, sourceId: k('C'), vorherigeSourceId: k('A') }]))).toBeNull()
  })
})
