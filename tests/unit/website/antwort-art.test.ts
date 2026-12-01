/**
 * Art der Antwort in der Fragen-Sektion (Owner 01.12.2026) — reine Logik:
 * Auswahlliste, Vorbelegung aus `rules=`, wirksame Art und der Direktweg.
 */
import { describe, it, expect } from 'vitest'
import { andereAntwortArt, antwortArtOption, antwortArtOptionen, antwortArtVorgabe, wirksameAntwortArt } from '@ks/module-website'

const EINLADUNG = { name: 'einladung', label: 'Einladung zu den Sitzungen', description: 'Ein Absatz je Sitzung.' }
const KURZ = { name: 'kurz', label: 'Kurzfassung' }

describe('antwortArtOptionen', () => {
  it('die Regelsaetze mit Bezeichnung, danach immer die Uebersicht', () => {
    expect(antwortArtOptionen([EINLADUNG, KURZ])).toEqual([
      { name: 'einladung', label: 'Einladung zu den Sitzungen', description: 'Ein Absatz je Sitzung.' },
      { name: 'kurz', label: 'Kurzfassung', description: undefined },
      { name: null },
    ])
  })

  it('ohne Regelsatz mit Bezeichnung keine Auswahl — auch nicht die Uebersicht allein', () => {
    expect(antwortArtOptionen([])).toEqual([])
    expect(antwortArtOptionen(undefined)).toEqual([])
  })
})

describe('Vorbelegung und wirksame Art', () => {
  const optionen = antwortArtOptionen([EINLADUNG])

  it('vorbelegt ist rules= der Sektion, ohne rules die Uebersicht', () => {
    expect(antwortArtVorgabe('einladung')).toBe('einladung')
    expect(antwortArtVorgabe(undefined)).toBeNull()
    expect(antwortArtVorgabe('  ')).toBeNull()
    expect(wirksameAntwortArt('einladung', undefined, optionen)).toBe('einladung')
    expect(wirksameAntwortArt(null, undefined, optionen)).toBeNull()
  })

  it('die Wahl des Besuchers geht vor — auch die ausdrueckliche Uebersicht (null)', () => {
    expect(wirksameAntwortArt('einladung', null, optionen)).toBeNull()
    expect(wirksameAntwortArt(null, 'einladung', optionen)).toBe('einladung')
  })

  it('ohne Auswahl zaehlt nur die Vorgabe der Sektion', () => {
    expect(wirksameAntwortArt('intern', 'einladung', [])).toBe('intern')
  })

  it('eine Vorgabe ohne Bezeichnung gilt weiter, steht aber nicht in der Auswahl', () => {
    expect(wirksameAntwortArt('intern', undefined, optionen)).toBe('intern')
    expect(antwortArtOption(optionen, 'intern')).toBeUndefined()
    expect(antwortArtOption(optionen, null)).toEqual({ name: null })
  })
})

describe('andereAntwortArt', () => {
  it('zwei Arten: die jeweils andere mit einem Klick', () => {
    const optionen = antwortArtOptionen([EINLADUNG])
    expect(andereAntwortArt(optionen, 'einladung')).toEqual({ weg: 'direkt', option: { name: null } })
    expect(andereAntwortArt(optionen, null)).toEqual({ weg: 'direkt', option: optionen[0] })
  })

  it('mehr als zwei Arten: der Dialog', () => {
    expect(andereAntwortArt(antwortArtOptionen([EINLADUNG, KURZ]), 'kurz')).toEqual({ weg: 'dialog' })
  })

  it('die geltende Art steht nicht zur Wahl (Vorgabe ohne Bezeichnung): der Dialog', () => {
    expect(andereAntwortArt(antwortArtOptionen([EINLADUNG]), 'intern')).toEqual({ weg: 'dialog' })
  })

  it('ohne Auswahl kein Knopf', () => {
    expect(andereAntwortArt([], 'intern')).toBeNull()
  })
})
