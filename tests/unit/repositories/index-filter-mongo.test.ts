/**
 * Welle P6: Die Filter-Beschreibung ergibt unter MongoDB dasselbe Objekt, das
 * Routen und Repos bis P6 selbst gebaut haben. Die Erwartungswerte hier sind
 * die alten Objekte (Formen aus `filters.ts`, `publication-filter.ts`,
 * `docs-suchfilter.ts` und den Routen vor P6).
 */
import { describe, expect, it } from 'vitest'
import { auswahlAlsFilter, f, felderImFilter, rohauswahlAlsFilter } from '@/lib/repositories/index-filter'
import { auswahlInMongo, inMongoFilter } from '@/lib/repositories/index-filter-mongo'

describe('inMongoFilter', () => {
  it('uebersetzt jede Art in den bisherigen Operator', () => {
    expect(inMongoFilter([
      f.gleich('kind', 'meta'),
      f.ungleich('detailViewType', 'website'),
      f.einer('year', [2023, '2024']),
      f.keiner('fileId', ['x']),
      f.vorhanden('docMetaJson.slug', true),
      f.groesser('upsertedAt', '2026-01-01'),
      f.istListe('embedding'),
      f.muster('title', 'ab+c', true),
      f.muster('shortTitle', '^X', false),
    ])).toEqual({
      kind: 'meta',
      detailViewType: { $ne: 'website' },
      year: { $in: [2023, '2024'] },
      fileId: { $nin: ['x'] },
      'docMetaJson.slug': { $exists: true },
      upsertedAt: { $gt: '2026-01-01' },
      embedding: { $type: 'array' },
      title: { $regex: 'ab+c', $options: 'i' },
      shortTitle: { $regex: '^X' },
    })
  })

  it('Zahl als Text wird $expr mit $regexMatch (Suche ueber Zahl-Facetten)', () => {
    expect(inMongoFilter([f.musterAlsText('year', '202')])).toEqual({
      $expr: { $regexMatch: { input: { $toString: { $ifNull: ['$year', ''] } }, regex: '202', options: 'i' } },
    })
  })

  it('oder wird $or, und haengt an $and an', () => {
    expect(inMongoFilter([
      f.oder([f.gleich('a', 1)], [f.gleich('b', 2), f.vorhanden('c', false)]),
      f.und([f.oder([f.gleich('x', 1)], [f.gleich('y', 1)])]),
      f.und([f.ungleich('detailViewType', 'website')], [f.ungleich('docMetaJson.detailViewType', 'website')]),
    ])).toEqual({
      $or: [{ a: 1 }, { b: 2, c: { $exists: false } }],
      $and: [
        { $or: [{ x: 1 }, { y: 1 }] },
        { detailViewType: { $ne: 'website' } },
        { 'docMetaJson.detailViewType': { $ne: 'website' } },
      ],
    })
  })

  it('fuehrt zwei Operatoren an einem Feld zusammen (wie $in + $gt im Verzeichnis-Lauf)', () => {
    expect(inMongoFilter([f.einer('fileId', ['a', 'b']), f.groesser('fileId', 'a')])).toEqual({ fileId: { $in: ['a', 'b'], $gt: 'a' } })
  })

  it('wirft statt still zu ueberschreiben', () => {
    expect(() => inMongoFilter([f.gleich('kind', 'meta'), f.gleich('kind', 'chunk')])).toThrow(/doppelt bedingt/)
    expect(() => inMongoFilter([f.einer('a', [1]), f.einer('a', [2])])).toThrow(/doppelt bedingt/)
    expect(() => inMongoFilter([f.oder([f.gleich('a', 1)]), f.oder([f.gleich('b', 1)])])).toThrow(/doppelt bedingt/)
  })

  it('leer ist {}', () => {
    expect(inMongoFilter([])).toEqual({})
  })
})

describe('Facetten-Auswahl', () => {
  it('Auswahl aus der Adresse: je Feld $in, shortTitle unter docMetaJson', () => {
    expect(inMongoFilter(auswahlAlsFilter({ year: [2024], shortTitle: ['K'] }))).toEqual({
      year: { $in: [2024] },
      'docMetaJson.shortTitle': { $in: ['K'] },
    })
    expect(auswahlInMongo({ region: ['Ost', 'West'] })).toEqual({ region: { $in: ['Ost', 'West'] } })
  })

  it('rohe Auswahl: Listen, { $in } und Einzelwerte wie facetsSelectedToMongoFilter; null wird ausgelassen', () => {
    expect(inMongoFilter(rohauswahlAlsFilter({ a: ['x'], b: { $in: [1, 2] }, c: 'z', d: null, shortTitle: 'K' }))).toEqual({
      a: { $in: ['x'] }, b: { $in: [1, 2] }, c: 'z', 'docMetaJson.shortTitle': 'K',
    })
    expect(rohauswahlAlsFilter(undefined)).toEqual([])
  })

  it('andere Formen sind ein Fehler', () => {
    expect(() => rohauswahlAlsFilter({ a: { $gt: 1 } })).toThrow(/unbekannte Form/)
    expect(() => rohauswahlAlsFilter({ a: [{ x: 1 }] })).toThrow(/Objekte/)
  })

  it('felderImFilter nennt die Felder der obersten Ebene', () => {
    expect(felderImFilter([f.gleich('a', 1), f.oder([f.gleich('b', 1)]), f.einer('c', [])])).toEqual(['a', 'c'])
  })
})
