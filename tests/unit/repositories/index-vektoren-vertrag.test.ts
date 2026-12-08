/**
 * Contract-Test Index je Library (Welle P6, Teil B): Fragen mit Vektorsuche.
 *
 * Nur die SQL-Seite (PGlite, optional Server) gegen feste Erwartungswerte:
 * Die MongoDB-Attrappe bildet Atlas `$vectorSearch` nicht nach. Die Mongo-
 * Seite bleibt unveraendert; was sie an Atlas schickt, belegen
 * `vector-search-filter.test.ts` (Filter) und `index-filter-mongo.test.ts`.
 *
 * Erwartung wie Atlas bei `similarity: 'cosine'`: Score = (1 + Kosinus) / 2,
 * ohne `kind` nur Abschnitte und Kapitel, Rueckgabe absteigend nach Score.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/mongodb-service', async () => (await import('../db/mongo-attrappe')).mongoServiceAttrappe())
vi.mock('@/lib/db/postgres', async (original) => (await import('./pg-zustand')).postgresMitTestDatenbank(await original()))

import { queryDocuments, queryVectors, upsertVectorMeta, upsertVectors } from '@/lib/repositories/vector-repo'
import { f } from '@/lib/repositories/index-filter'
import { publicationVisibilityFilter } from '@/lib/chat/publication-filter'
import { dropVectorIndex, ensureVectorIndex, vektorSuchArt } from '@/lib/repositories/vector-index-verwaltung'
import type { Library } from '@/types/library'
import { vertragsTreiber } from './vertrag-treiber'

const ORT = { libraryId: 'lib-1', sammlung: 'doc_meta__lib-1' }
const LIB = { id: 'lib-1', config: { chat: { vectorStore: { collectionName: ORT.sammlung } } } } as unknown as Library
const DIM = 3
const basis = { libraryId: 'lib-1', user: 'anna@example.org' }

async function befuelle(): Promise<void> {
  const metas: Array<[string, number[], string, string | undefined]> = [
    ['f1', [1, 0, 0], 'Ost', 'published'],
    ['f2', [0, 1, 0], 'West', 'draft'],
    ['f3', [0.6, 0.8, 0], 'Ost', undefined],
  ]
  for (const [fileId, embedding, region, status] of metas) {
    await upsertVectorMeta(ORT, {
      ...basis, fileId, region, embedding,
      docMetaJson: status ? { publication: { status } } : {},
    } as Parameters<typeof upsertVectorMeta>[1], DIM, LIB)
  }
  await upsertVectors(ORT, [
    { _id: 'f1-0', kind: 'chunk', ...basis, fileId: 'f1', chunkIndex: 0, region: 'Ost', embedding: [1, 0, 0] },
    { _id: 'f1-1', kind: 'chunk', ...basis, fileId: 'f1', chunkIndex: 1, region: 'Ost', embedding: [-1, 0, 0] },
    { _id: 'f2-0', kind: 'chunk', ...basis, fileId: 'f2', chunkIndex: 0, region: 'West', embedding: [0, 1, 0] },
    { _id: 'f3-k', kind: 'chapterSummary', ...basis, fileId: 'f3', chunkIndex: 0, region: 'Ost', embedding: [0.6, 0.8, 0] },
  ] as Parameters<typeof upsertVectors>[1], DIM, LIB)
}

describe.each(vertragsTreiber(['index_dokumente']).filter((t) => !t.name.startsWith('mongodb')))(
  'Index Vektorsuche (SQL gegen feste Werte): $name',
  (treiber) => {
    beforeAll(() => treiber.oeffnen(), 60_000)
    afterAll(() => treiber.schliessen())
    beforeEach(async () => { await treiber.leeren(); await befuelle() })

    it('Abschnitte und Kapitel nach Kosinus, Score wie Atlas', async () => {
      const treffer = await queryVectors(ORT, [1, 0, 0], 10, [], DIM, LIB)
      expect(treffer.map((t) => t.id)).toEqual(['f1-0', 'f3-k', 'f2-0', 'f1-1'])
      expect(treffer.map((t) => t.score)).toEqual([1, expect.closeTo(0.8, 6), 0.5, 0])
      expect(treffer[1].metadata).toMatchObject({ fileId: 'f3', kind: 'chapterSummary', region: 'Ost' })
      expect(await queryVectors(ORT, [1, 0, 0], 2, [], DIM, LIB)).toHaveLength(2)
    })

    it('Filter: Facette, Art und Entwurfs-Ausschluss', async () => {
      const ost = await queryVectors(ORT, [0, 1, 0], 10, [f.gleich('region', 'Ost'), f.gleich('kind', 'chunk')], DIM, LIB)
      expect(ost.map((t) => t.id)).toEqual(['f1-0', 'f1-1'])
      const oder = await queryVectors(ORT, [0, 1, 0], 10, [f.oder([f.gleich('fileId', 'f2')], [f.gleich('kind', 'chapterSummary')])], DIM, LIB)
      expect(oder.map((t) => t.id)).toEqual(['f2-0', 'f3-k'])
    })

    it('Dokumentsuche: nur Meta-Dokumente, eine kind-Bedingung wird ersetzt', async () => {
      const docs = await queryDocuments(ORT, [0, 1, 0], 10, [f.gleich('kind', 'chunk'), ...publicationVisibilityFilter()], DIM, LIB)
      expect(docs.map((d) => d.metadata.fileId)).toEqual(['f3', 'f1'])
      expect(docs[0].score).toBeCloseTo(0.9, 6)
    })

    it('laut statt still: falsche Laengen und fremde Dimensionen', async () => {
      await expect(queryVectors(ORT, [1, 0], 5, [], DIM, LIB)).rejects.toThrow(/Anfrage hat 2 Werte, die Library erwartet 3/)
      await expect(upsertVectors(ORT, [{ _id: 'x-0', kind: 'chunk', ...basis, fileId: 'x', embedding: [1, 2] }] as Parameters<typeof upsertVectors>[1], DIM, LIB))
        .rejects.toThrow(/Vektor x-0: 2 Werte, die Library erwartet 3/)
      await upsertVectors(ORT, [{ _id: 'y-0', kind: 'chunk', ...basis, fileId: 'y', embedding: [1, 0, 0, 0] }] as Parameters<typeof upsertVectors>[1], 4, LIB)
      await expect(queryVectors(ORT, [1, 0, 0], 5, [], DIM, LIB)).rejects.toThrow(/Vektoren mit 4 Werten, die Anfrage hat 3/)
    })

    it('Index-Verwaltung: kein Suchindex anzulegen oder zu loeschen (die Attrappe wuerde sonst werfen)', async () => {
      expect(await vektorSuchArt()).toBe('exakt')
      await ensureVectorIndex(ORT.sammlung, DIM, LIB)
      await dropVectorIndex(ORT.sammlung)
    })
  },
)
