/** Frage an ein Dokument (22.12.2026): `fileId` muss in Auswahl UND Cache-Hash stehen. */
import { describe, it, expect } from 'vitest'
import { facettenAusAdresse } from '@/lib/chat/facetten-aus-adresse'
import { zaehleFragen } from '@/lib/db/queries-popular'

const defs = [{ metaKey: 'year' }, { metaKey: 'character' }]

describe('facettenAusAdresse', () => {
  it('nimmt Facetten, shortTitle und fileId; Einstellungen und Unbekanntes nicht', () => {
    const p = new URLSearchParams('year=2025&year=2026&fileId=a&shortTitle=x&character=developer&llmModel=m&fremd=1')
    expect(facettenAusAdresse(p, defs)).toEqual({ year: ['2025', '2026'], fileId: ['a'], shortTitle: ['x'] })
  })
})

describe('Meistgestellte Fragen', () => {
  it('zaehlen Fragen an ein einzelnes Dokument nicht mit', () => {
    expect(zaehleFragen([
      { question: 'Worum geht es?', cacheParams: { queryType: 'question', facetsSelected: { fileId: ['a'] } } },
      { question: 'Welche Ziele gibt es?', cacheParams: { queryType: 'question', facetsSelected: {} } },
    ], 5)).toEqual([{ question: 'Welche Ziele gibt es?', count: 1 }])
  })
})
