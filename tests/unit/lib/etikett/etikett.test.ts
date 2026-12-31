import { describe, expect, it } from 'vitest'
import { etikettAdresse, nurAufDiesemRechner } from '@/lib/etikett/etikett-adresse'
import { ETIKETT_FORMATE, druckRegeln } from '@/lib/etikett/etikett-formate'

describe('etikettAdresse', () => {
  it('zeigt auf die öffentliche Seite des Eintrags', () => {
    expect(etikettAdresse({ origin: 'https://example.org', librarySlug: 'geraete', docSlug: 'pc 17' })).toBe('https://example.org/explore/geraete?doc=pc%2017')
  })
  it('ohne Library-Adresse oder Eintrag gibt es keine', () => {
    expect(etikettAdresse({ origin: 'https://example.org', librarySlug: undefined, docSlug: 'pc' })).toBeNull()
    expect(etikettAdresse({ origin: 'https://example.org', librarySlug: 'geraete', docSlug: null })).toBeNull()
    expect(etikettAdresse({ origin: '', librarySlug: 'geraete', docSlug: 'pc' })).toBeNull()
  })
  it('erkennt Adressen, die nur auf diesem Rechner gelten', () => {
    expect(nurAufDiesemRechner('http://localhost:3000/explore/a')).toBe(true)
    expect(nurAufDiesemRechner('https://example.org/explore/a')).toBe(false)
  })
})

describe('druckRegeln', () => {
  it('nimmt die Etikettengröße als Seite, beim normalen Papier das Papier', () => {
    expect(druckRegeln(ETIKETT_FORMATE[0])).toContain('size: 62mm 40mm; margin: 0;')
    expect(druckRegeln({ id: 'x', breite: 62, hoehe: 40, papier: 'A4' })).toContain('size: A4; margin: 10mm;')
  })
})
