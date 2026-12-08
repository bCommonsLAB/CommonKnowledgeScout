/**
 * Einzeln freigegebene Bilder einer internen Datei (E16, Welle F3): Feld
 * `freigegebene_bilder` lesen, Vereinigung ueber die Twins, Pruefung je Bild.
 */
import { describe, expect, it } from 'vitest'
import { FreigabeFehler } from '@/lib/freigabe/freigabe'
import {
  bildDateiname,
  darfBildInMedienablage,
  freigegebeneBilderAusFrontmattern,
  leseFreigegebeneBilder,
} from '@/lib/freigabe/freigegebene-bilder'

describe('leseFreigegebeneBilder', () => {
  it('fehlendes Feld: leere Liste', () => {
    expect(leseFreigegebeneBilder(undefined, 'x')).toEqual([])
    expect(leseFreigegebeneBilder('', 'x')).toEqual([])
  })

  it('Liste oder JSON-Text, Namen ohne Ordner', () => {
    expect(leseFreigegebeneBilder(['_a.pdf/img-0.jpeg', 'b.png'], 'x')).toEqual(['img-0.jpeg', 'b.png'])
    expect(leseFreigegebeneBilder('["img-1.jpeg"]', 'x')).toEqual(['img-1.jpeg'])
  })

  it('unlesbar ist ein Fehler, keine leere Liste', () => {
    expect(() => leseFreigegebeneBilder('img-0.jpeg', 'Transkript')).toThrow(FreigabeFehler)
    expect(() => leseFreigegebeneBilder({ a: 1 }, 'x')).toThrow(/Liste von Dateinamen/)
    expect(() => leseFreigegebeneBilder(['ok.jpeg', 3], 'x')).toThrow(FreigabeFehler)
    expect(() => leseFreigegebeneBilder(['ordner/'], 'x')).toThrow(FreigabeFehler)
  })
})

describe('freigegebeneBilderAusFrontmattern', () => {
  it('vereinigt die Listen aller Twins', () => {
    const namen = freigegebeneBilderAusFrontmattern([
      { wo: 'Transkript', frontmatter: { freigegebene_bilder: '["a.jpeg"]' } },
      { wo: 'Transformation', frontmatter: { freigegebene_bilder: ['b.jpeg', 'a.jpeg'] } },
      { wo: 'ohne', frontmatter: {} },
    ])
    expect([...namen].sort()).toEqual(['a.jpeg', 'b.jpeg'])
  })
})

describe('darfBildInMedienablage', () => {
  it('oeffentlich: jedes Bild', () => {
    expect(darfBildInMedienablage({ freigabe: 'oeffentlich', freigegebeneBilder: new Set() }, 'x.jpeg')).toBe(true)
  })

  it('intern: nur freigegebene, Vergleich ueber den Dateinamen', () => {
    const medien = { freigabe: 'intern' as const, freigegebeneBilder: new Set(['img-0.jpeg']) }
    expect(darfBildInMedienablage(medien, '_Folien.pdf/img-0.jpeg')).toBe(true)
    expect(darfBildInMedienablage(medien, 'img-1.jpeg')).toBe(false)
  })

  it('bildDateiname entfernt Ordner und Abfrage', () => {
    expect(bildDateiname('_a.pdf\\img-0.jpeg?x=1')).toBe('img-0.jpeg')
  })
})
