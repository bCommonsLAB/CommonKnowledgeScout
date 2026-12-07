/**
 * Filter-Beschreibung eines Geraets (Welle H3): Die Web-Instanz nimmt nur die
 * eigene Beschreibung aus P6 an, nie einen MongoDB-Filter oder Operator.
 */
import { describe, expect, it } from 'vitest'
import { FernArgumentFehler } from '@/lib/geraete/fern-argumente'
import { pruefeIndexFilter } from '@/lib/geraete/fern-index-filter'
import { f } from '@/lib/repositories/index-filter'

const pruefe = (filter: unknown) => pruefeIndexFilter({ filter })

describe('Filter-Beschreibung', () => {
  it('nimmt jede Art der Beschreibung an, unveraendert', () => {
    const filter = [
      f.gleich('kind', 'meta'), f.ungleich('docMetaJson.status', null), f.einer('year', [2024, 2025]), f.keiner('tags', ['x']),
      f.vorhanden('docMetaJson.slug', true), f.groesser('upsertedAt', '2026'), f.istListe('authors'),
      f.muster('docMetaJson.title', '^Kli', true), f.musterAlsText('region', 'tirol'),
      f.oder([f.gleich('a', 1)], [f.gleich('b', true)]), f.und([f.gleich('c', 'd')]),
    ]
    expect(pruefe(filter)).toEqual(filter)
  })

  it.each([
    ['roher MongoDB-Filter', { kind: 'meta' }],
    ['Operator als Wert', [{ art: 'gleich', feld: 'year', wert: { $gt: 2000 } }]],
    ['Operator als Schluessel', [{ art: 'gleich', feld: 'year', wert: 1, $where: 'x' }]],
    ['Operator in einer Liste', [{ art: 'einer', feld: 'year', werte: [{ $ne: 1 }] }]],
    ['Operator als Feldname', [{ art: 'gleich', feld: '$where', wert: 1 }]],
    ['unbekannte Art', [{ art: 'regex', feld: 'a', wert: 'x' }]],
    ['fremder Schluessel', [{ art: 'istListe', feld: 'a', extra: 1 }]],
    ['Feldname mit Leerzeichen', [{ art: 'gleich', feld: 'a b', wert: 1 }]],
    ['ungueltiges Muster', [{ art: 'muster', feld: 'a', muster: '(', ohneGross: false }]],
    ['zu langes Muster', [{ art: 'musterAlsText', feld: 'a', muster: 'x'.repeat(201) }]],
    ['zu tief', Array.from({ length: 10 }).reduce<unknown>((inner) => [{ art: 'und', teile: [inner] }], [])],
    ['kein Filter', undefined],
  ])('lehnt ab: %s', (_name, filter) => {
    expect(() => pruefe(filter)).toThrow(FernArgumentFehler)
  })
})
