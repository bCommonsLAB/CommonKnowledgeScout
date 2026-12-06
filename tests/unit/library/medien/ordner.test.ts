/**
 * Medien-Kopien unter `.knowledgescout/medien/` ablegen und auflisten.
 */
import { describe, expect, it } from 'vitest'
import { legeMedienDateiAb, listeMedienImOrdner } from '@/lib/library/medien/ordner'
import { speicherDouble } from '../speicher-double'

describe('Medien im Ordner', () => {
  it('legt Ordner an, listet rekursiv und ueberschreibt nur mit ersetzen', async () => {
    const speicher = speicherDouble()
    expect((await listeMedienImOrdner(speicher)).size).toBe(0)
    const ablegen = (text: string, ersetzen?: boolean) =>
      legeMedienDateiAb({ provider: speicher, pfad: 'books/owner/h.png', buffer: Buffer.from(text), contentType: 'image/png', ersetzen })
    expect(await ablegen('eins')).toBe('abgelegt')
    expect(await ablegen('zwei')).toBe('vorhanden')
    expect(speicher.text('.knowledgescout/medien/books/owner/h.png')).toBe('eins')
    expect(await ablegen('drei', true)).toBe('ersetzt')
    expect(speicher.text('.knowledgescout/medien/books/owner/h.png')).toBe('drei')
    await legeMedienDateiAb({ provider: speicher, pfad: 'website/images/logo.png', buffer: Buffer.from('l'), contentType: 'image/png' })
    expect([...(await listeMedienImOrdner(speicher)).keys()].sort()).toEqual(['books/owner/h.png', 'website/images/logo.png'])
  })

  it('weist ungueltige Pfade ab', async () => {
    await expect(legeMedienDateiAb({ provider: speicherDouble(), pfad: 'books/../x.png', buffer: Buffer.from(''), contentType: 'image/png' })).rejects.toThrow(/Kein gueltiger Medien-Pfad/)
  })
})
