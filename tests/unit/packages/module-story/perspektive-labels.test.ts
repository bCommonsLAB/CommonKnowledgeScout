/** Labels der Einstellungen (Owner 29.11.2026): nur gewaehlte Werte, Mehrfachwahl einzeilig mit „…". */
import { describe, it, expect } from 'vitest'
import { ersterMitRest, perspektiveLabels } from '@ks/module-story/react'

const t = (key: string) => key.split('.').pop() ?? key
const werte = (p: Parameters<typeof perspektiveLabels>[0], locale = 'de') => perspektiveLabels(p, t, locale).map((l) => l.wert)

describe('ersterMitRest', () => {
  it('nichts gewaehlt: kein Label', () => expect(ersterMitRest([])).toBeNull())
  it('ein Wert: der Wert', () => expect(ersterMitRest(['Entwickler'])).toBe('Entwickler'))
  it('mehrere Werte: der erste mit … dahinter', () => expect(ersterMitRest(['Entwickler', 'Forscher', 'Laie'])).toBe('Entwickler …'))
})

describe('perspektiveLabels', () => {
  it('Sprache als Kuerzel; global meint die Sprache der Oberflaeche', () => {
    expect(werte({ targetLanguage: 'en' })).toEqual(['EN'])
    expect(werte({ targetLanguage: 'global' }, 'it')).toEqual(['IT'])
  })
  it('nicht Festgelegtes erscheint nicht', () => {
    expect(werte({ targetLanguage: 'de', antwortLaenge: 'kurz', character: ['undefined'], accessPerspective: [], socialContext: 'undefined' })).toEqual(['DE', 'kurz'])
  })
  it('einzeilig: je Mehrfach-Feld der erste Wert, bei mehreren mit …', () => {
    expect(werte({ einzeilig: true, character: ['developer', 'business'], accessPerspective: ['hands_on'], socialContext: 'kids' })).toEqual(['developer …', 'hands_on', 'kids'])
  })
  it('mehrzeilig: jeder gewaehlte Wert ein Label, weitere Werte dahinter', () => {
    expect(werte({ character: ['developer', 'business'], weitere: [{ wert: 'Spezifisch', titel: 'Methode: Spezifisch' }] })).toEqual(['developer', 'business', 'Spezifisch'])
  })
  it('die Bezeichnung steht im Titel, nicht im Label', () => {
    expect(perspektiveLabels({ socialContext: 'kids' }, t, 'de')[0]).toEqual({ wert: 'kids', titel: 'context kids' })
  })
})
