/**
 * Was die Web-Instanz prueft, bevor Vektoren eines Geraets in ihren Index
 * gehen (Welle H4b-4, E17 a): Modell und Dimension der Library, Freigabe wie
 * beim Ingest an der Web-Instanz (Mindest-Freigabe, keine Adressen bei „intern“).
 */
import { describe, expect, it } from 'vitest'
import { FernArgumentFehler } from '@/lib/geraete/fern-argumente'
import { IndexAngabeFehler, pruefeEinbettungDerLibrary, pruefeFreigabeImIndex, STATUS_VOM_GERAET } from '@/lib/geraete/fern-index-pruefen'

describe('pruefeEinbettungDerLibrary', () => {
  const library = { modell: 'voyage-3-large', dimension: 2048 }

  it('gleiches Modell, gleiche Dimension: geht', () => {
    expect(() => pruefeEinbettungDerLibrary({ ...library }, library)).not.toThrow()
  })

  it('anderes Modell oder andere Dimension: 400-Fehler mit Klartext', () => {
    expect(() => pruefeEinbettungDerLibrary({ modell: 'voyage-3', dimension: 2048 }, library)).toThrow(/voyage-3.*voyage-3-large/)
    expect(() => pruefeEinbettungDerLibrary({ modell: 'voyage-3-large', dimension: 1024 }, library)).toThrow(/1024.*2048/)
    try {
      pruefeEinbettungDerLibrary({ modell: 'x', dimension: 2048 }, library)
    } catch (error) {
      expect(error).toBeInstanceOf(IndexAngabeFehler)
      expect(error).toBeInstanceOf(FernArgumentFehler)
    }
  })
})

describe('pruefeFreigabeImIndex', () => {
  it('ohne Feld gilt die Bestandsregel „oeffentlich“; Adressen sind dann erlaubt', () => {
    expect(pruefeFreigabeImIndex({ url: 'https://blob.example.org/a.pdf' }, {})).toBe('oeffentlich')
    expect(pruefeFreigabeImIndex({ freigabe: 'oeffentlich' }, undefined)).toBe('oeffentlich')
  })

  it('intern: keine Adresse in url, attachments_url, coverThumbnailUrl; Dateinamen gehen', () => {
    expect(pruefeFreigabeImIndex({ freigabe: 'intern', url: 'a.pdf', attachments_url: ['b.pdf'] }, {})).toBe('intern')
    expect(() => pruefeFreigabeImIndex({ freigabe: 'intern', url: 'https://blob.example.org/a.pdf' }, {})).toThrow(/url/)
    expect(() => pruefeFreigabeImIndex({ freigabe: 'intern', attachments_url: ['x.pdf', 'HTTP://b'] }, {})).toThrow(/attachments_url/)
    expect(() => pruefeFreigabeImIndex({ freigabe: 'intern', coverThumbnailUrl: ' https://t' }, {})).toThrow(/coverThumbnailUrl/)
  })

  it('Mindest-Freigabe der Library „intern“: ein öffentliches oder ungekennzeichnetes Dokument geht nicht', () => {
    const config = { mindestFreigabe: 'intern' }
    expect(() => pruefeFreigabeImIndex({ freigabe: 'oeffentlich' }, config)).toThrow(/mindestens/)
    expect(() => pruefeFreigabeImIndex({}, config)).toThrow(/mindestens/)
    expect(pruefeFreigabeImIndex({ freigabe: 'intern' }, config)).toBe('intern')
  })

  it('unbekannte Werte und fehlende Lesersicht: 400-Fehler, kein Ersatz', () => {
    expect(() => pruefeFreigabeImIndex({ freigabe: 'geheim' }, {})).toThrow(IndexAngabeFehler)
    expect(() => pruefeFreigabeImIndex({}, { mindestFreigabe: 'halb' })).toThrow(IndexAngabeFehler)
    expect(() => pruefeFreigabeImIndex(undefined, {})).toThrow(/Lesersicht/)
    expect(() => pruefeFreigabeImIndex([], {})).toThrow(/Lesersicht/)
  })

  it('Abschnitte vom Geraet kommen als Entwurf an', () => {
    expect(STATUS_VOM_GERAET).toBe('draft')
  })
})
