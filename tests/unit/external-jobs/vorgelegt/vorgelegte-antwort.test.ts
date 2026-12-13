/**
 * Form der vorgelegten Antwort eines Agenten, Herkunftsstempel und Job-Marke.
 * Eine falsche Form ist ein Fehler mit Klartext, nie ein leeres Ergebnis.
 */
import { describe, expect, it } from 'vitest'
import { erzeugerAus, fingerabdruck, leseVorgelegtMarke, leseVorgelegteAntwort, pruefeModell } from '@/lib/external-jobs/vorgelegt/vorgelegte-antwort'

describe('leseVorgelegteAntwort', () => {
  it('liest felder allein, als Objekt oder JSON-Text', () => {
    expect(leseVorgelegteAntwort({ felder: { title: 'A' } })).toEqual({ felder: { title: 'A' }, buch: null })
    expect(leseVorgelegteAntwort('{"felder":{"title":"A"},"buch":null}')).toEqual({ felder: { title: 'A' }, buch: null })
  })

  it('liest den Block buch und bereinigt Schluessel und Schlagwoerter', () => {
    const a = leseVorgelegteAntwort({
      felder: { title: 'A' },
      buch: { verzeichnis: [{ title: 'Vorwort' }], zusammenfassungen: { '[k1]': { summary: ' Text. ', keywords: ['a', 3, ' b '] }, t2: { summary: 'T.' } } },
    })
    expect(a.buch?.zusammenfassungen).toEqual({ k1: { summary: 'Text.', keywords: ['a', 'b'] }, t2: { summary: 'T.', keywords: [] } })
    expect(a.buch?.verzeichnis).toEqual([{ title: 'Vorwort' }])
    expect(a.buch?.ohneInhalt).toEqual([])
  })

  it('liest "inhalt": false als Meldung „ohne Inhalt", nicht als Zusammenfassung', () => {
    const a = leseVorgelegteAntwort({
      felder: { title: 'A' },
      buch: { verzeichnis: [], zusammenfassungen: { k1: { summary: 'Text.' }, '[k9]': { inhalt: false }, k10: { inhalt: false, summary: ' ' } } },
    })
    expect(a.buch?.zusammenfassungen).toEqual({ k1: { summary: 'Text.', keywords: [] } })
    expect(a.buch?.ohneInhalt).toEqual(['k9', 'k10'])
  })

  it.each([
    ['kein JSON', '{felder', /kein gültiges JSON/],
    ['Array', [], /muss ein Objekt/],
    ['fremder Schluessel', { felder: {}, chapters: [] }, /unbekannt: chapters/],
    ['felder fehlt', { buch: null }, /braucht "felder"/],
    ['verzeichnis kein Array', { felder: {}, buch: { verzeichnis: 'x', zusammenfassungen: {} } }, /buch\.verzeichnis/],
    ['zusammenfassungen fehlt', { felder: {}, buch: { verzeichnis: [] } }, /buch\.zusammenfassungen/],
    ['summary fehlt', { felder: {}, buch: { verzeichnis: [], zusammenfassungen: { k1: { keywords: [] } } } }, /\["k1"\] braucht "summary"/],
    ['ohne Inhalt und Zusammenfassung zugleich', { felder: {}, buch: { verzeichnis: [], zusammenfassungen: { k1: { inhalt: false, summary: 'Text.' } } } }, /\["k1"\] trägt "inhalt": false UND/],
  ])('wirft bei falscher Form: %s', (_name, roh, muster) => {
    expect(() => leseVorgelegteAntwort(roh)).toThrow(muster)
  })
})

describe('Modell und Herkunft', () => {
  it('verlangt <anbieter>/<name>', () => {
    expect(pruefeModell(' anthropic/claude-haiku-4-5 ')).toBe('anthropic/claude-haiku-4-5')
    expect(() => pruefeModell('haiku')).toThrow(/<anbieter>\/<name>/)
    expect(() => pruefeModell('Cloud Agent mit Modell XY')).toThrow(/<anbieter>\/<name>/)
  })

  it('stempelt Claude-Agenten nach Twin-Datei-Contract §6, andere als agent/…', () => {
    expect(erzeugerAus('anthropic/claude-haiku-4-5')).toBe('claude/haiku-4-5')
    expect(erzeugerAus('google/gemini-3.1-pro')).toBe('agent/google/gemini-3.1-pro')
  })
})

describe('leseVorgelegtMarke', () => {
  it('null ohne Marke; vollstaendige Marke wird gelesen', () => {
    expect(leseVorgelegtMarke({ template: 'x' })).toBeNull()
    expect(leseVorgelegtMarke(undefined)).toBeNull()
    expect(leseVorgelegtMarke({ vorgelegt: { modell: 'anthropic/claude-haiku-4-5', antwortFingerabdruck: fingerabdruck('{}') } }))
      .toEqual({ modell: 'anthropic/claude-haiku-4-5', antwortFingerabdruck: fingerabdruck('{}'), kurzAnnehmen: false })
  })

  it('eine kaputte Marke ist ein Fehler, kein stiller Lauf mit dem Secretary', () => {
    expect(() => leseVorgelegtMarke({ vorgelegt: true })).toThrow(/unvollständig/)
    expect(() => leseVorgelegtMarke({ vorgelegt: { modell: 'anthropic/x' } })).toThrow(/unvollständig/)
  })
})
