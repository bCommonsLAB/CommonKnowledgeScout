/**
 * Art der Antwort in der Fragen-Sektion (Owner 01.12.2026) — reine Logik:
 * Auswahlliste (Zusammenfassung zuerst), Vorauswahl und wirksame Art.
 */
import { describe, it, expect } from 'vitest'
import { antwortArtOptionen, antwortArtVorgabe, wirksameAntwortArt } from '@ks/module-website'

const EINLADUNG = { name: 'einladung', label: 'Einladung zu den Sitzungen', description: 'Ein Absatz je Sitzung.' }
const KURZ = { name: 'kurz', label: 'Kurzfassung' }

describe('antwortArtOptionen', () => {
  it('zuerst immer die Zusammenfassung, danach die Regelsaetze mit Bezeichnung', () => {
    expect(antwortArtOptionen([EINLADUNG, KURZ])).toEqual([
      { name: null },
      { name: 'einladung', label: 'Einladung zu den Sitzungen', description: 'Ein Absatz je Sitzung.' },
      { name: 'kurz', label: 'Kurzfassung', description: undefined },
    ])
  })

  it('ohne Regelsatz mit Bezeichnung keine Auswahl — auch nicht die Zusammenfassung allein', () => {
    expect(antwortArtOptionen([])).toEqual([])
    expect(antwortArtOptionen(undefined)).toEqual([])
  })
})

describe('Vorauswahl und wirksame Art', () => {
  const optionen = antwortArtOptionen([EINLADUNG])

  it('mit Auswahl ist immer die Zusammenfassung vorausgewaehlt — auch wenn die Sektion rules= nennt', () => {
    expect(wirksameAntwortArt(null, undefined, optionen)).toBeNull()
    expect(wirksameAntwortArt('einladung', undefined, optionen)).toBeNull()
    expect(wirksameAntwortArt('intern', undefined, optionen)).toBeNull()
  })

  it('die Wahl des Besuchers geht vor', () => {
    expect(wirksameAntwortArt(null, 'einladung', optionen)).toBe('einladung')
    expect(wirksameAntwortArt('einladung', null, optionen)).toBeNull()
  })

  it('ohne Auswahl zaehlt allein rules= der Sektion', () => {
    expect(antwortArtVorgabe('intern')).toBe('intern')
    expect(antwortArtVorgabe(undefined)).toBeNull()
    expect(antwortArtVorgabe('  ')).toBeNull()
    expect(wirksameAntwortArt('intern', undefined, [])).toBe('intern')
    expect(wirksameAntwortArt('intern', 'einladung', [])).toBe('intern')
  })
})
