/**
 * Embedding-Datei: Zahlentypen, Name, Kopf und Vektoren
 * (Contract docs/contracts/embedding-datei-format.md).
 */
import { describe, expect, it } from 'vitest'
import {
  EMBEDDING_DATEI_FORMAT, EMBEDDING_DATEI_KENNUNG, EMBEDDING_DATEI_VERSION, EmbeddingDateiFehler,
  embeddingDateiGleich, leseEmbeddingDatei, leseEmbeddingKopf, serialisiereEmbeddingDatei, twinFingerabdruck,
  type EmbeddingDatei,
} from '@/lib/library/embeddings/format'
import { anbieterFuerModell, embeddingDateiName, istEmbeddingDateiName } from '@/lib/library/embeddings/name'
import { nachFloat16, vonFloat16 } from '@/lib/library/embeddings/zahlen'

function datei(aenderung: Partial<EmbeddingDatei['kopf']> = {}): EmbeddingDatei {
  return {
    kopf: {
      format: EMBEDDING_DATEI_FORMAT, formatVersion: EMBEDDING_DATEI_VERSION, geschriebenAm: '2026-12-05T10:00:00.000Z',
      anbieter: 'voyage', modell: 'voyage-3-large', dimension: 3, zahlentyp: 'float16',
      twin: { art: 'transformation', vorlage: 'session-de', sprache: 'de', fingerabdruck: twinFingerabdruck('Text') },
      abschnitte: [
        { id: '0', art: 'abschnitt', text: 'Erster Abschnitt mit Umlaut ä', start: 0, ende: 28, seite: 2 },
        { id: 'dokument', art: 'dokument' },
      ],
      ...aenderung,
    },
    vektoren: [[0.5, -0.25, 0.125], [1, 0, -1]],
  }
}

describe('float16', () => {
  it('kodiert bekannte Werte nach IEEE 754 binary16', () => {
    expect(nachFloat16(1)).toBe(0x3c00)
    expect(nachFloat16(-2)).toBe(0xc000)
    expect(nachFloat16(0)).toBe(0)
    expect(vonFloat16(0x3c00)).toBe(1)
    expect(vonFloat16(0x7c00)).toBe(Number.POSITIVE_INFINITY)
  })

  it('haelt Werte im Bereich normierter Embeddings auf vier Stellen genau', () => {
    for (const wert of [0.1, -0.0317, 0.00042, 0.9999, -0.5]) {
      expect(Math.abs(vonFloat16(nachFloat16(wert)) - wert)).toBeLessThan(Math.abs(wert) * 1e-3)
    }
  })
})

describe('Name und Anbieter', () => {
  it('baut den Namen nur aus Anbieter und Modell', () => {
    expect(embeddingDateiName('voyage', 'voyage-3-large')).toBe('emb-voyage-voyage-3-large.bin')
    expect(embeddingDateiName('Ollama', 'nomic-embed-text:v1.5', 'en')).toBe('emb-ollama-nomic-embed-text-v1-5-en.bin')
    expect(istEmbeddingDateiName('emb-voyage-voyage-3-large.bin')).toBe(true)
    expect(istEmbeddingDateiName('bericht.bin')).toBe(false)
  })

  it('nimmt den Anbieter aus der Konfiguration, sonst aus der Tabelle, und raet nie', () => {
    expect(anbieterFuerModell('voyage-3-large', undefined)).toEqual({ anbieter: 'voyage', herkunft: 'tabelle' })
    expect(anbieterFuerModell('text-embedding-3-large', undefined).anbieter).toBe('openai')
    expect(anbieterFuerModell('bge-m3', 'ollama')).toEqual({ anbieter: 'ollama', herkunft: 'konfiguration' })
    expect(() => anbieterFuerModell('bge-m3', undefined)).toThrow(/embeddingProvider/)
    expect(() => anbieterFuerModell('voyage-3-large', '  ')).toThrow(/kein Text/)
  })
})

describe('Embedding-Datei', () => {
  it('schreibt Kennung, Kopf und Vektoren und liest sie wieder', () => {
    const bytes = serialisiereEmbeddingDatei(datei())
    expect(new TextDecoder().decode(bytes.subarray(0, 8))).toBe(EMBEDDING_DATEI_KENNUNG)
    const { kopf, vektorenAb } = leseEmbeddingKopf(bytes)
    expect(vektorenAb % 8).toBe(0)
    expect(bytes.length).toBe(vektorenAb + 2 * 3 * 2)
    expect(kopf.abschnitte[0].text).toBe('Erster Abschnitt mit Umlaut ä')
    expect(leseEmbeddingDatei(bytes).vektoren).toEqual([[0.5, -0.25, 0.125], [1, 0, -1]])
  })

  it('liest auch float32', () => {
    const bytes = serialisiereEmbeddingDatei(datei({ zahlentyp: 'float32' }))
    expect(leseEmbeddingDatei(bytes).vektoren[0][0]).toBe(0.5)
  })

  it('weist ab, statt zu raten', () => {
    const bytes = serialisiereEmbeddingDatei(datei())
    expect(() => leseEmbeddingKopf(new TextEncoder().encode('irgendwas anderes'))).toThrow(EmbeddingDateiFehler)
    expect(() => leseEmbeddingKopf(bytes.subarray(0, bytes.length - 2))).toThrow(/Dateilaenge/)
    expect(() => serialisiereEmbeddingDatei(datei({ formatVersion: 1, dimension: 0 }))).toThrow(/dimension/)
    expect(() => serialisiereEmbeddingDatei(datei({ abschnitte: [{ id: '0', art: 'abschnitt', text: 'a' }, { id: '0', art: 'abschnitt', text: 'b' }] }))).toThrow(/doppelt/)
    expect(() => serialisiereEmbeddingDatei(datei({ abschnitte: [{ id: '0', art: 'abschnitt' }, { id: 'dokument', art: 'dokument' }] }))).toThrow(/text fehlt/)
    expect(() => serialisiereEmbeddingDatei({ ...datei(), vektoren: [[1, 2, 3]] })).toThrow(/2 Abschnitte, aber 1 Vektoren/)
    expect(() => serialisiereEmbeddingDatei({ ...datei(), vektoren: [[1, 2, Number.NaN], [1, 0, -1]] })).toThrow(/nicht endlich/)
  })

  it('liest keine neuere Formatversion mit alten Regeln', () => {
    const neuer = serialisiereEmbeddingDatei(datei({ formatVersion: EMBEDDING_DATEI_VERSION + 1 }))
    expect(() => leseEmbeddingKopf(neuer)).toThrow(/Anwendung aktualisieren/)
  })

  it('vergleicht ohne geschriebenAm', () => {
    const bytes = serialisiereEmbeddingDatei(datei())
    expect(embeddingDateiGleich(bytes, datei({ geschriebenAm: '2027-01-01T00:00:00.000Z' }))).toBe(true)
    expect(embeddingDateiGleich(bytes, datei({ modell: 'voyage-4' }))).toBe(false)
    expect(embeddingDateiGleich(bytes, { ...datei(), vektoren: [[0.5, -0.25, 0.25], [1, 0, -1]] })).toBe(false)
  })
})

describe('twinFingerabdruck', () => {
  it('haengt nur am Text: Frontmatter, Zeilenenden und Rand-Leerraum zaehlen nicht', () => {
    const basis = twinFingerabdruck('Erste Zeile\nZweite Zeile')
    expect(basis).toMatch(/^sha256:[0-9a-f]{64}$/)
    expect(twinFingerabdruck('---\ntitle: A\ntwin_status: stable\n---\nErste Zeile\r\nZweite Zeile\n\n')).toBe(basis)
    expect(twinFingerabdruck('---\ntitle: B\n---\n\nErste Zeile\nZweite Zeile')).toBe(basis)
    expect(twinFingerabdruck('Erste Zeile\nZweite Zeile!')).not.toBe(basis)
  })
})
