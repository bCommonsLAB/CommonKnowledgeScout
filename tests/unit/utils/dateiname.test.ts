/**
 * @fileoverview Unit-Tests: Dateiname in Stamm und Endung, Endungs-Schutz beim Umbenennen.
 */

import { describe, it, expect } from 'vitest'
import { teileDateiname, pruefeEndungUnveraendert } from '@/lib/utils/dateiname'

describe('teileDateiname', () => {
  it('trennt am letzten Punkt', () => {
    expect(teileDateiname('Bericht.pdf')).toEqual({ stamm: 'Bericht', endung: '.pdf' })
    expect(teileDateiname('Bericht v1.2.final.docx')).toEqual({ stamm: 'Bericht v1.2.final', endung: '.docx' })
  })

  it('kennt Dateien ohne Endung, Punkt-Dateien und Punkt am Ende', () => {
    expect(teileDateiname('README')).toEqual({ stamm: 'README', endung: '' })
    expect(teileDateiname('.env')).toEqual({ stamm: '.env', endung: '' })
    expect(teileDateiname('name.')).toEqual({ stamm: 'name.', endung: '' })
  })
})

describe('pruefeEndungUnveraendert', () => {
  it('laesst gleiche Endung und andere Schreibweise durch', () => {
    expect(() => pruefeEndungUnveraendert('a.pdf', 'b.pdf')).not.toThrow()
    expect(() => pruefeEndungUnveraendert('a.PDF', 'b.pdf')).not.toThrow()
    expect(() => pruefeEndungUnveraendert('README', 'LIESMICH')).not.toThrow()
  })

  it('wirft bei geaenderter, entfernter oder hinzugefuegter Endung', () => {
    expect(() => pruefeEndungUnveraendert('a.pdf', 'a.docx')).toThrow(/Dateityp/)
    expect(() => pruefeEndungUnveraendert('a.pdf', 'a')).toThrow(/keine Endung/)
    expect(() => pruefeEndungUnveraendert('README', 'README.md')).toThrow(/Dateityp/)
  })
})
