/**
 * Welle K6: „Datenhaltung im Detail" — Zusammensetzung, Stufen vom Original
 * zum Suchindex, Kennzahlen aus `$collStats` und die Darstellung der Groessen.
 * Was nicht messbar ist, heisst so.
 */
import { describe, expect, it } from 'vitest'
import { formatAnteil, formatBytes } from '@/lib/speicher/format'
import type { LibraryAufschluesselung } from '@/lib/speicher/library-aufschluesseln'
import { sammlungAusCollStats } from '@/lib/speicher/sammlungen-lesen'
import { stufen, zusammensetzung } from '@/lib/speicher/zusammensetzung'

const VOLL: LibraryAufschluesselung = {
  libraryId: 'lib-a',
  vektoren: {
    sammlung: 'doc_meta__lib-a', dimension: 1024,
    arten: [
      { art: 'chunk', dokumente: 400, bytes: 7000, mitEmbedding: 400, embeddingBytes: 5000, textBytes: 1500 },
      { art: 'meta', dokumente: 20, bytes: 800, mitEmbedding: 0, embeddingBytes: 0, textBytes: 0 },
    ],
  },
  quellen: { anzahl: 20, mitGroesse: 15, quellBytes: 90000, twinBytes: 1200 },
  blob: { dateien: 300, bytes: 50000, abgeschnitten: false },
  blobHinweis: null,
}
const LEER: LibraryAufschluesselung = { libraryId: 'lib-b', vektoren: null, quellen: { anzahl: 0, mitGroesse: 0, quellBytes: 0, twinBytes: 0 }, blob: null, blobHinweis: 'Kein Blob-Speicher eingerichtet.' }

describe('zusammensetzung', () => {
  it('teilt in Embeddings, Indizes, Shadow Twins, Text und Metadaten; die Anteile ergeben 1', () => {
    const z = zusammensetzung(VOLL, 1000)
    expect(z?.gesamtBytes).toBe(5000 + 1000 + 1200 + 1500 + 1300)
    expect(z?.teile.map((t) => [t.art, t.bytes])).toEqual([['embeddings', 5000], ['text', 1500], ['metadaten', 1300], ['twins', 1200], ['indizes', 1000]])
    expect(z?.teile.reduce((s, t) => s + t.anteil, 0)).toBeCloseTo(1, 9)
  })
  it('ohne Schnappschuss fehlen die Indizes in der Aufstellung, statt als 0 dazustehen', () => {
    expect(zusammensetzung(VOLL, null)?.teile.map((t) => t.art)).not.toContain('indizes')
  })
  it('ist null, wenn nichts da ist', () => {
    expect(zusammensetzung(LEER, null)).toBeNull()
  })
})

describe('stufen', () => {
  it('nennt die Stufen in der Reihenfolge der Verarbeitung, mit Ort', () => {
    const zeilen = stufen(VOLL, 1000)
    expect(zeilen.map((z) => z.name)).toEqual(['Quelldateien (erschlossen)', 'Bilder und Medien', 'Shadow Twins', 'Dokumente', 'Textbausteine (nur Text)', 'Embeddings', 'Indizes', 'Vektor-Suchindex'])
    expect(zeilen[0]).toMatchObject({ anzahl: 20, bytes: 90000, ohneGroesse: '5 ohne Größenangabe', ort: 'Speicher des Owners — nicht unsere Kosten' })
    expect(zeilen[1]).toMatchObject({ anzahl: 300, bytes: 50000, ort: 'Blob-Speicher' })
    expect(zeilen[3]).toMatchObject({ anzahl: 20, bytes: 800, ort: 'MongoDB' })
    expect(zeilen[4]).toMatchObject({ anzahl: 400, bytes: 1500 })
    expect(zeilen[5]).toMatchObject({ anzahl: 400, bytes: 5000 })
    expect(zeilen[6]).toMatchObject({ bytes: 1000, ohneGroesse: null })
  })
  it('der Vektor-Suchindex ist nicht messbar — keine Zahl, keine 0', () => {
    expect(stufen(VOLL, 1000)[7]).toMatchObject({ anzahl: null, bytes: null, ohneGroesse: 'nicht messbar' })
  })
  it('sagt, was fehlt: kein Blob-Speicher, keine Vektor-Sammlung, kein Schnappschuss, Groesse unbekannt', () => {
    const zeilen = stufen(LEER, null)
    expect(zeilen[0]).toMatchObject({ anzahl: 0, bytes: null, ohneGroesse: 'Größe unbekannt' })
    expect(zeilen[1]).toMatchObject({ anzahl: null, bytes: null, ohneGroesse: 'Kein Blob-Speicher eingerichtet.' })
    expect(zeilen[3]).toMatchObject({ anzahl: null, bytes: null, ohneGroesse: 'keine Vektor-Sammlung' })
    expect(zeilen[6]).toMatchObject({ bytes: null, ohneGroesse: 'kein Schnappschuss' })
    expect(stufen({ ...VOLL, blob: { dateien: 5, bytes: 10, abgeschnitten: true } }, 1)[1].ohneGroesse).toMatch(/Untergrenze/)
  })
})

describe('sammlungAusCollStats', () => {
  it('uebernimmt die Kennzahlen', () => {
    expect(sammlungAusCollStats('queries', { storageStats: { count: 5, size: 900, storageSize: 300, totalIndexSize: 40 } })).toEqual({ name: 'queries', dokumente: 5, datenBytes: 900, speicherBytes: 300, indexBytes: 40 })
  })
  it('wirft, wenn ein Wert fehlt — eine Sammlung ohne Zahl ist nicht 0 Bytes gross', () => {
    expect(() => sammlungAusCollStats('queries', null)).toThrow(/ohne storageStats/)
    expect(() => sammlungAusCollStats('queries', { storageStats: { count: 5, size: 900, storageSize: 300 } })).toThrow(/totalIndexSize/)
    expect(() => sammlungAusCollStats('queries', { storageStats: { count: '5', size: 900, storageSize: 300, totalIndexSize: 1 } })).toThrow(/count/)
  })
})

describe('format', () => {
  it('schreibt Groessen und Anteile lesbar', () => {
    expect(formatBytes(0)).toBe('0 B')
    expect(formatBytes(1536)).toBe('1,5 KB')
    expect(formatBytes(3 * 1024 ** 3)).toBe('3,0 GB')
    expect(formatBytes(250 * 1024 ** 2)).toBe('250 MB')
    expect(formatAnteil(0.1234)).toBe('12,3 %')
    expect(() => formatBytes(-1)).toThrow(/ungültige Größe/)
  })
})
