/**
 * Galerie nach Jahr gruppiert (`findDocsGrouped`): jedes Dokument in GENAU
 * einer Gruppe.
 *
 * Befund 09.12.2026 (Library Demo): Zwei Artikel ohne Jahr standen doppelt da,
 * unter „Jahr null" und „Ohne Jahr". Der eine hatte `year: null`, dem anderen
 * fehlte das Feld ganz; MongoDB machte daraus zwei Schluessel, und die
 * Mitglieder-Filter beider Gruppen trafen beide Artikel. Der Schluessel und
 * die Mitglieder folgen jetzt derselben Regel.
 *
 * Die MongoDB-Seite (`$expr` auf den Schluessel) bildet die Attrappe nicht
 * nach; hier laeuft die SQL-Seite, die dieselbe Regel in Filtern ausdrueckt.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/mongodb-service', async () => (await import('../db/mongo-attrappe')).mongoServiceAttrappe())
vi.mock('@/lib/db/postgres', async (original) => (await import('./pg-zustand')).postgresMitTestDatenbank(await original()))
import '../db/mongo-attrappe-p3'
import '../db/mongo-attrappe-p5'
import '../db/mongo-attrappe-p6'

import { findDocsGrouped, upsertVectorMeta } from '@/lib/repositories/vector-repo'
import type { Library } from '@/types/library'
import { vertragsTreiber } from './vertrag-treiber'

const ORT = { libraryId: 'lib-1', sammlung: 'doc_meta__lib-1' }
const LIB = { id: 'lib-1', config: { chat: { vectorStore: { collectionName: ORT.sammlung } } } } as unknown as Library

/** Je Dokument die Felder oben und in docMetaJson — alle Formen von „kein Jahr" und Abweichungen. */
const DOKUMENTE: Array<[string, Record<string, unknown>, Record<string, unknown>]> = [
  ['mit-jahr', { year: 2026 }, { year: 2026 }],
  ['jahr-nur-innen', {}, { year: 2025 }],
  ['jahr-null', { year: null }, { year: null }],
  ['ohne-feld', {}, {}],
  ['leer', { year: '' }, { year: '' }],
  ['oben-null-innen-jahr', { year: null }, { year: 2026 }],
  ['oben-anders-als-innen', { year: 2025 }, { year: 2026 }],
]

describe.each(vertragsTreiber(['index_dokumente', 'source_user_states', 'source_comments']).filter((t) => !t.name.startsWith('mongodb')))(
  'Galerie nach Jahr gruppiert: $name',
  (treiber) => {
    beforeAll(() => treiber.oeffnen(), 60_000)
    afterAll(() => treiber.schliessen())
    beforeEach(async () => {
      await treiber.leeren()
      for (const [fileId, oben, innen] of DOKUMENTE) {
        await upsertVectorMeta(ORT, {
          libraryId: 'lib-1', user: 'anna@example.org', fileId, title: fileId,
          upsertedAt: '2026-12-01T00:00:00.000Z', ...oben, docMetaJson: { title: fileId, ...innen },
        } as Parameters<typeof upsertVectorMeta>[1], 3, LIB)
      }
    })

    it('jedes Dokument liegt in genau einer Gruppe; alles ohne Jahr unter „Ohne Jahrgang"', async () => {
      const { groups, totalDocs } = await findDocsGrouped(ORT, [], { groupBy: 'year', groupOffset: 0, groupsLimit: 10 })
      const gruppen = Object.fromEntries(groups.map((g) => [String(g.key), g.items.map((i) => i.fileId).sort()]))
      expect(gruppen).toEqual({
        '2026': ['mit-jahr', 'oben-null-innen-jahr'],
        '2025': ['jahr-nur-innen', 'oben-anders-als-innen'],
        'Ohne Jahrgang': ['jahr-null', 'leer', 'ohne-feld'],
      })
      expect(groups.map((g) => g.key)).toEqual([2026, 2025, 'Ohne Jahrgang'])
      expect(groups.flatMap((g) => g.items)).toHaveLength(totalDocs)
    })
  },
)
