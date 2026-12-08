/**
 * Messung der exakten Vektorsuche auf PGlite (Welle P6, Plan §11.10).
 * Laeuft nur mit `KS_P6_MESSUNG=1` (dauert Minuten, braucht ~1 GB Speicher):
 *
 *   KS_P6_MESSUNG=1 npx vitest run tests/unit/repositories/index-vektoren-messung.test.ts
 *
 * Fuellt eine Library mit 2.048-dimensionalen Abschnitten (zufaellig, fester
 * Startwert) und misst `queryVectors` (topK 20) ohne Filter und mit Filter
 * (Facette + Entwurfs-Ausschluss), je Groesse den Median aus 5 Laeufen.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/mongodb-service', async () => (await import('../db/mongo-attrappe')).mongoServiceAttrappe())
vi.mock('@/lib/db/postgres', async (original) => (await import('./pg-zustand')).postgresMitTestDatenbank(await original()))

import { queryVectors, upsertVectors } from '@/lib/repositories/vector-repo'
import { f } from '@/lib/repositories/index-filter'
import { publicationVisibilityFilter } from '@/lib/chat/publication-filter'
import type { Library } from '@/types/library'
import { vertragsTreiber } from './vertrag-treiber'

const ORT = { libraryId: 'lib-m', sammlung: 'doc_meta__lib-m' }
const LIB = { id: 'lib-m', config: { chat: { vectorStore: { collectionName: ORT.sammlung } } } } as unknown as Library
const DIM = 2048
const GROESSEN = [5000, 10000, 20000]
const REGIONEN = ['Ost', 'West', 'Nord', 'Sued']

function zufall(start: number): () => number {
  let s = start
  return () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296 - 0.5 }
}

function median(werte: number[]): number {
  const s = [...werte].sort((a, b) => a - b)
  return s[Math.floor(s.length / 2)]
}

const pglite = vertragsTreiber(['index_dokumente']).find((t) => t.name.startsWith('PGlite'))

describe.skipIf(!process.env.KS_P6_MESSUNG || !pglite)('Messung exakte Vektorsuche (PGlite, 2048 Dimensionen)', () => {
  beforeAll(() => pglite!.oeffnen(), 60_000)
  afterAll(() => pglite!.schliessen())

  it('Median je Groesse, ohne und mit Filter', async () => {
    const r = zufall(42)
    const vektor = () => Array.from({ length: DIM }, r)
    const anfrage = vektor()
    const filter = [f.gleich('region', 'Ost'), ...publicationVisibilityFilter()]
    let vorhanden = 0
    for (const ziel of GROESSEN) {
      const t0 = performance.now()
      for (let start = vorhanden; start < ziel; start += 500) {
        const docs = Array.from({ length: Math.min(500, ziel - start) }, (_, i) => {
          const n = start + i
          return {
            _id: `f${Math.floor(n / 20)}-${n % 20}`, kind: 'chunk' as const, libraryId: 'lib-m', user: 'm@example.org',
            fileId: `f${Math.floor(n / 20)}`, chunkIndex: n % 20, region: REGIONEN[n % 4], text: `Abschnitt ${n}`, embedding: vektor(),
          }
        })
        await upsertVectors(ORT, docs, DIM, LIB)
      }
      const schreiben = performance.now() - t0
      vorhanden = ziel
      const ohne: number[] = []
      const mit: number[] = []
      for (let i = 0; i < 5; i++) {
        let t = performance.now()
        expect(await queryVectors(ORT, anfrage, 20, [], DIM, LIB)).toHaveLength(20)
        ohne.push(performance.now() - t)
        t = performance.now()
        expect(await queryVectors(ORT, anfrage, 20, filter, DIM, LIB)).toHaveLength(20)
        mit.push(performance.now() - t)
      }
      console.log(
        `[P6-Messung] ${ziel} Abschnitte: Schreiben ${Math.round(schreiben)} ms (neu ${ziel - (ziel === GROESSEN[0] ? 0 : GROESSEN[GROESSEN.indexOf(ziel) - 1])}), ` +
          `Suche ohne Filter ${Math.round(median(ohne))} ms, mit Filter ${Math.round(median(mit))} ms`,
      )
    }
  }, 3_600_000)
})
