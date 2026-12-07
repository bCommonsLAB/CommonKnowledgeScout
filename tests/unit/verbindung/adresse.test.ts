/**
 * Adresse einer Web-Instanz (Welle O4): https, http nur fuer das eigene
 * Geraet, keine Zugangsdaten, kein stilles Ergaenzen.
 */
import { describe, expect, it } from 'vitest'
import { AdressFehler, normalisiereAdresse } from '@/lib/verbindung/adresse'

describe('normalisiereAdresse', () => {
  it('liefert den Ursprung ohne Pfad', () => {
    expect(normalisiereAdresse(' https://web.example.org/library?x=1 ')).toBe('https://web.example.org')
    expect(normalisiereAdresse('http://localhost:3000/')).toBe('http://localhost:3000')
    expect(normalisiereAdresse('http://127.0.0.1:3000')).toBe('http://127.0.0.1:3000')
  })

  it.each([
    [''],
    ['web.example.org'],
    ['http://web.example.org'],
    ['ftp://web.example.org'],
    ['https://name:wort@web.example.org'],
    [42],
  ])('lehnt %s ab', (roh) => {
    expect(() => normalisiereAdresse(roh)).toThrow(AdressFehler)
  })
})
