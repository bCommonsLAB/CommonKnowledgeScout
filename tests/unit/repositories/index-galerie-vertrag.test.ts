/**
 * Contract-Test Index je Library (Welle P6): Galerie mit Filtern und Facetten.
 *
 * Filter-Abfragen (`findIndexDocsByFilter`, `countMetaDocsByFilter`) laufen
 * gegen MongoDB (Attrappe) und PostgreSQL. Die Galerie-Pipeline (`findDocs`:
 * `$lookup` auf Sterne und Kommentare) und die Facetten (`aggregateFacets`:
 * `$facet`, `$addFields`) bildet die Attrappe NICHT nach; diese Faelle pruefen
 * die SQL-Seite gegen feste Erwartungswerte, die der MongoDB-Pipeline
 * entsprechen (ADR 0012 fuer die Sterne).
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/mongodb-service', async () => (await import('../db/mongo-attrappe')).mongoServiceAttrappe())
vi.mock('@/lib/db/postgres', async (original) => (await import('./pg-zustand')).postgresMitTestDatenbank(await original()))
import '../db/mongo-attrappe-p3'
import '../db/mongo-attrappe-p5'
import '../db/mongo-attrappe-p6'

import { aggregateFacets, distinctViewTypes, findDocs, upsertVectorMeta } from '@/lib/repositories/vector-repo'
import { countMetaDocsByFilter, findIndexDocsByFilter } from '@/lib/repositories/index-meta-lesen'
import { setState } from '@/lib/repositories/source-user-states-repo'
import { f, type IndexFilter } from '@/lib/repositories/index-filter'
import type { Library } from '@/types/library'
import { vertragsTreiber } from './vertrag-treiber'

const ORT = { libraryId: 'lib-1', sammlung: 'doc_meta__lib-1' }
const LIB = { id: 'lib-1', config: { chat: { vectorStore: { collectionName: ORT.sammlung } } } } as unknown as Library
const ANNA = 'anna@example.org'
const BERND = 'bernd@example.org'

interface Quelle { fileId: string; title: string; year?: number; tags?: string[]; region?: string; prio?: number; upsertedAt: string }
const QUELLEN: Quelle[] = [
  { fileId: 'a', title: 'Energie im Tal', year: 2024, tags: ['energie', 'wasser'], region: 'Ost', prio: 2, upsertedAt: '2026-01-01T00:00:00.000Z' },
  { fileId: 'b', title: 'Wasser sparen', year: 2023, tags: ['wasser'], region: 'West', upsertedAt: '2026-02-01T00:00:00.000Z' },
  { fileId: 'c', title: 'Energiewende', year: 2024, tags: [], region: 'Ost', prio: 5, upsertedAt: '2026-03-01T00:00:00.000Z' },
  { fileId: 'd', title: 'Mobilitaet', upsertedAt: '2026-04-01T00:00:00.000Z' },
]

async function befuelle(): Promise<void> {
  for (const q of QUELLEN) {
    const docMetaJson: Record<string, unknown> = { title: q.title, region: q.region }
    if (q.tags) docMetaJson.tags = q.tags
    if (q.prio !== undefined) docMetaJson.prioritaets_index = q.prio
    await upsertVectorMeta(ORT, {
      // Wie der Ingest: Facetten-Felder stehen auch oben im Meta-Dokument.
      libraryId: 'lib-1', user: ANNA, fileId: q.fileId, title: q.title, year: q.year, upsertedAt: q.upsertedAt,
      region: q.region, tags: q.tags, docMetaJson,
    } as Parameters<typeof upsertVectorMeta>[1], 3, LIB)
  }
}

const ids = (zeilen: Array<Record<string, unknown>>) => zeilen.map((z) => String(z.fileId)).sort()

describe.each(vertragsTreiber(['index_dokumente', 'source_user_states']))('Index Galerie-Filter: $name', (treiber) => {
  beforeAll(() => treiber.oeffnen(), 60_000)
  afterAll(() => treiber.schliessen())
  beforeEach(async () => { await treiber.leeren(); await befuelle() })

  const faelle: Array<[string, IndexFilter, string[]]> = [
    ['gleich und einer', [f.gleich('kind', 'meta'), f.einer('year', [2023, 2024])], ['a', 'b', 'c']],
    ['Liste enthaelt Wert', [f.gleich('kind', 'meta'), f.gleich('docMetaJson.tags', 'wasser')], ['a', 'b']],
    ['keiner und ungleich', [f.gleich('kind', 'meta'), f.keiner('docMetaJson.region', ['West']), f.ungleich('fileId', 'd')], ['a', 'c']],
    ['vorhanden', [f.gleich('kind', 'meta'), f.vorhanden('docMetaJson.prioritaets_index', false)], ['b', 'd']],
    ['groesser', [f.gleich('kind', 'meta'), f.groesser('upsertedAt', '2026-02-15')], ['c', 'd']],
    ['oder mit Muster ohne Gross', [f.gleich('kind', 'meta'), f.oder([f.muster('title', '^energie', true)], [f.gleich('year', 2023)])], ['a', 'b', 'c']],
    ['und in oder', [f.gleich('kind', 'meta'), f.oder([f.gleich('docMetaJson.region', 'Ost'), f.gleich('year', 2024)], [f.gleich('fileId', 'd')]), f.und([f.ungleich('fileId', 'a')])], ['c', 'd']],
    ['Zahl als Text', [f.gleich('kind', 'meta'), f.musterAlsText('year', '^202[34]$')], ['a', 'b', 'c']],
  ]

  it.each(faelle)('%s', async (_name, filter, erwartet) => {
    expect(ids(await findIndexDocsByFilter(ORT, filter, { fileId: 1 }))).toEqual(erwartet)
    expect(await countMetaDocsByFilter(ORT, filter.filter((b) => !('feld' in b && b.feld === 'kind')))).toBe(erwartet.length)
  })
})

describe.each(vertragsTreiber(['index_dokumente', 'source_user_states', 'source_comments']).filter((t) => !t.name.startsWith('mongodb')))(
  'Index Galerie und Facetten (SQL gegen feste Werte): $name',
  (treiber) => {
    beforeAll(() => treiber.oeffnen(), 60_000)
    afterAll(() => treiber.schliessen())
    beforeEach(async () => {
      await treiber.leeren()
      await befuelle()
      await setState('lib-1', 'c', ANNA, 'favorite', { userDisplayName: 'Anna A' })
      await setState('lib-1', 'c', BERND, 'favorite', { userDisplayName: 'Bernd B' })
      await setState('lib-1', 'b', BERND, 'favorite', { userDisplayName: 'Bernd B' })
      await setState('lib-1', 'a', BERND, 'favorite', { userDisplayName: 'Bernd B' })
    })

    const STERNE = { favoriteCount: -1 as const, 'docMetaJson.prioritaets_index': -1 as const, upsertedAt: -1 as const }

    it('Mitglied: Sortierung nach Sternen, Prioritaet, Datum; Zahl, Namen, eigener Stern', async () => {
      const { items, total } = await findDocs(ORT, [], { sort: STERNE, userEmail: 'Anna@Example.org' })
      expect(total).toBe(4)
      expect(items.map((i) => i.fileId)).toEqual(['c', 'a', 'b', 'd'])
      expect(items[0]).toMatchObject({ favoriteCount: 2, isFavorite: true })
      expect(items[0].favoriteVoters?.map((v) => v.name).sort()).toEqual(['Anna A', 'Bernd B'])
      expect(items[1]).toMatchObject({ favoriteCount: 1, isFavorite: false })
      expect(items[3]).toMatchObject({ favoriteCount: 0, isFavorite: false })
    })

    it('Gast bei oeffentlicher Zahl: nur die Zahl; ohne Schalter: keine Sterne', async () => {
      const oeffentlich = await findDocs(ORT, [], { sort: STERNE, starCountsPublic: true })
      expect(oeffentlich.items.map((i) => i.fileId)).toEqual(['c', 'a', 'b', 'd'])
      expect(oeffentlich.items[0].favoriteCount).toBe(2)
      expect(oeffentlich.items[0].favoriteVoters).toBeUndefined()
      expect(oeffentlich.items[0].isFavorite).toBeUndefined()
      const privat = await findDocs(ORT, [], { sort: { year: -1, upsertedAt: -1 } })
      expect(privat.items.map((i) => i.fileId)).toEqual(['c', 'a', 'b', 'd'])
      expect(privat.items[0].favoriteCount).toBeUndefined()
    })

    it('Filter, Seiten und Gesamtzahl', async () => {
      const filter = [f.einer('year', [2023, 2024])]
      const seite = await findDocs(ORT, filter, { sort: { upsertedAt: 1 }, skip: 1, limit: 1 })
      expect(seite).toMatchObject({ total: 3, items: [{ fileId: 'b' }] })
    })

    it('Facetten: Werte aufsteigend, Listen einzeln gezaehlt, eigene Auswahl ausgenommen', async () => {
      const defs = [{ metaKey: 'year', type: 'number' }, { metaKey: 'tags', type: 'string[]' }, { metaKey: 'region', type: 'string' }]
      expect(await aggregateFacets(ORT, [], defs)).toEqual({
        year: [{ value: '2023', count: 1 }, { value: '2024', count: 2 }],
        tags: [{ value: 'energie', count: 1 }, { value: 'wasser', count: 2 }],
        region: [{ value: 'Ost', count: 2 }, { value: 'West', count: 1 }],
      })
      const mitAuswahl = await aggregateFacets(ORT, [], defs, { region: ['Ost'] })
      expect(mitAuswahl.region).toEqual([{ value: 'Ost', count: 2 }, { value: 'West', count: 1 }])
      expect(mitAuswahl.tags).toEqual([{ value: 'energie', count: 1 }, { value: 'wasser', count: 1 }])
      expect(await aggregateFacets(ORT, [], [])).toEqual({})
    })

    it('Ansichtstypen: oben oder in docMetaJson, einmal, in Byte-Reihenfolge', async () => {
      // Befund Probe O3: `ORDER BY 1 COLLATE "C"` sortierte nach der Zahl 1 und brach ab.
      const typen: Array<[string, Record<string, unknown>]> = [
        ['e', { detailViewType: 'book' }], ['f', { docMetaJson: { detailViewType: 'Zeta' } }],
        ['g', { detailViewType: 'alpha' }], ['h', { detailViewType: 'book' }],
      ]
      for (const [fileId, felder] of typen) {
        await upsertVectorMeta(ORT, { libraryId: 'lib-1', user: ANNA, fileId, upsertedAt: '2026-05-01T00:00:00.000Z', ...felder } as Parameters<typeof upsertVectorMeta>[1], 3, LIB)
      }
      expect(await distinctViewTypes(ORT)).toEqual(['Zeta', 'alpha', 'book'])
    })
  },
)
