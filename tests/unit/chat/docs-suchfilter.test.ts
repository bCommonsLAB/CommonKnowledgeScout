/**
 * Welle A — Suchfilter der Galerie-Route und der Bruecke: Titel immer,
 * String-Facetten in beiden Ablagen, Zahl-Facetten per $toString.
 */
import { describe, it, expect } from 'vitest'
import { baueSuchFilter } from '@/lib/chat/docs-suchfilter'
import { inMongoFilter } from '@/lib/repositories/index-filter-mongo'

describe('baueSuchFilter', () => {
  it('sucht in Titel, String-Facetten (beide Ablagen) und Zahl-Facetten als Text', () => {
    const zweige = baueSuchFilter(
      [{ metaKey: 'category', type: 'string' }, { metaKey: 'massnahme_nr', type: 'number' }, { metaKey: 'year', type: 'date' }],
      '38',
    )
    expect(zweige).toHaveLength(7)
    // Welle P6: Filter-Beschreibung; MongoDB bekommt dieselben $or-Zweige wie vorher.
    const r = { $regex: '38', $options: 'i' }
    expect(zweige.map(inMongoFilter)).toEqual([
      { title: r },
      { shortTitle: r },
      { 'docMetaJson.title': r },
      { 'docMetaJson.shortTitle': r },
      { category: r },
      { 'docMetaJson.category': r },
      {
        $expr: {
          $regexMatch: {
            input: { $toString: { $ifNull: ['$docMetaJson.massnahme_nr', ''] } },
            regex: '38',
            options: 'i',
          },
        },
      },
    ])
  })
})
