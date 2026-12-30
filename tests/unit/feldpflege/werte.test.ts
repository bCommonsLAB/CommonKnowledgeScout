/** Feldpflege: Auswahllisten, neue Werte und die Prüfung der Einstellung. */
import { describe, expect, it } from 'vitest'
import { pflegeHindernis } from '@/lib/chat/facet-pflege'
import { alsText, baueOptionen, pruefeWert, type PflegbaresFeld } from '@/lib/feldpflege/werte'

const feld = (mehr: Partial<PflegbaresFeld> = {}): PflegbaresFeld => ({
  metaKey: 'status', label: 'Status', type: 'string', multi: true, visible: true, pflege: 'auswahl', ...mehr,
} as PflegbaresFeld)
const WERTE = [{ wert: 'verfuegbar', label: 'verfügbar' }, { wert: 'verliehen', label: 'verliehen' }]

describe('baueOptionen', () => {
  it('feste Liste: nur das Wörterbuch; ohne Wörterbuch, was schon vorkommt', () => {
    expect(baueOptionen(feld({ werte: WERTE }), ['kaputt']).map((o) => o.wert)).toEqual(['verfuegbar', 'verliehen'])
    expect(baueOptionen(feld(), ['b', 'a', ' ']).map((o) => o.wert)).toEqual(['a', 'b'])
  })
  it('mit neuen Werten: Wörterbuch zuerst, Vorhandenes ohne Doppel', () => {
    expect(baueOptionen(feld({ werte: WERTE, pflege: 'auswahl-und-neu' }), ['Verliehen', 'Lager']).map((o) => o.wert)).toEqual(['verfuegbar', 'verliehen', 'Lager'])
  })
})

describe('pruefeWert', () => {
  const optionen = baueOptionen(feld({ werte: WERTE, pflege: 'auswahl-und-neu' }), ['Lager Nord'])
  it('feste Liste lehnt Fremdes ab, leer heißt noch offen', () => {
    expect(() => pruefeWert(feld(), 'kaputt', optionen)).toThrow('nicht in der Auswahl')
    expect(pruefeWert(feld(), ' ', optionen)).toBe('')
  })
  it('neue Werte: vorhandene Schreibweise gewinnt, Neues geht durch', () => {
    const neu = feld({ pflege: 'auswahl-und-neu' })
    expect(pruefeWert(neu, ' lager  nord ', optionen)).toBe('Lager Nord')
    expect(pruefeWert(neu, 'Verfügbar', optionen)).toBe('verfuegbar')
    expect(pruefeWert(neu, 'Werkstatt', optionen)).toBe('Werkstatt')
  })
  it.each(['a\nb', 'a\u2028b', 'x'.repeat(121)])('ungültig: %j', (wert) => {
    expect(() => pruefeWert(feld({ pflege: 'auswahl-und-neu' }), wert, optionen)).toThrow()
  })
})

it('alsText: fehlt, leer, Text, Liste', () => {
  expect(alsText({}, 'a')).toBeUndefined()
  expect(alsText({ a: null }, 'a')).toBe('')
  expect(alsText({ a: 8 }, 'a')).toBe('8')
  expect(alsText({ a: ['x'] }, 'a')).toBeNull()
  expect(alsText({ a: '[x, y]' }, 'a')).toBeNull()
})

it('pflegbar sind nur eigene Textfelder', () => {
  expect(pflegeHindernis({ metaKey: 'status', type: 'string' })).toBeNull()
  expect(pflegeHindernis({ metaKey: 'tags', type: 'string[]' })).not.toBeNull()
  expect(pflegeHindernis({ metaKey: 'year', type: 'number' })).not.toBeNull()
  expect(pflegeHindernis({ metaKey: 'Status', type: 'string' })).not.toBeNull()
})
