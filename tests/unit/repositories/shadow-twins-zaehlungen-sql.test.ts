/**
 * Twin-Index in SQL (Welle P5): die Lesewege, die MongoDB als Aggregation
 * rechnet (`$objectToArray`, `$map`, `$type` …) — Korrektur-Kandidaten,
 * Index-Vermerke, Bestand und Umfang. Die Mongo-Attrappe kennt diese
 * Ausdruecke nicht; die Erwartung ist deshalb das, was die Pipeline in
 * MongoDB liefert (siehe `twinBestandPipeline`, `twinUmfangPipeline`).
 * Nur gegen PGlite (und den Server, wenn `KS_TEST_POSTGRES_URL` gesetzt ist).
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/mongodb-service', async () => (await import('../db/mongo-attrappe')).mongoServiceAttrappe())
vi.mock('@/lib/db/postgres', async (original) => (await import('./pg-zustand')).postgresMitTestDatenbank(await original()))

import { zaehleTwinBestand } from '@/lib/repositories/bestand-zaehlen'
import { findeIndexVermerke } from '@/lib/repositories/shadow-twin-index-vermerk'
import { findKorrekturKandidaten, upsertShadowTwinArtifact, upsertShadowTwinBinaryFragment } from '@/lib/repositories/shadow-twin-repo'
import { setzeSammeldateiQuellen } from '@/lib/repositories/shadow-twin-sammeldatei'
import { zaehleTwinUmfang } from '@/lib/repositories/textumfang-zaehlen'
import { LIB, TABELLEN, kopf, md, transformation, transkript } from './shadow-twins-fixtures'
import { vertragsTreiber } from './vertrag-treiber'

const nurSql = vertragsTreiber(TABELLEN).filter((t) => !t.name.startsWith('mongodb'))

async function bestand() {
  await upsertShadowTwinArtifact({ ...kopf('a', 'a.mp3'), artifactKey: transkript('a'), markdown: md('Hallo Welt', { audio_duration: 90, korrektur_auftrag: 'Namen pruefen' }) })
  await upsertShadowTwinArtifact({ ...kopf('a', 'a.mp3'), artifactKey: transformation('a', 'v1'), markdown: md('X', { indexed: true, llm_model: 'm1', pages: 4 }) })
  await upsertShadowTwinArtifact({ ...kopf('a', 'a.mp3'), artifactKey: transformation('a', 'v1', 'en'), markdown: md('Y', { pages: 2.5 }) })
  await upsertShadowTwinArtifact({ ...kopf('b', 'b.pdf'), artifactKey: transformation('b', 'v2'), markdown: md('Z', { indexed: 'ja', korrektur_auftrag: 'Titel', llm_model: ' m2 ' }) })
  await upsertShadowTwinBinaryFragment(LIB, 'b', { name: 'p1.png', variant: 'page-render', pageNumber: 1 })
  await upsertShadowTwinBinaryFragment(LIB, 'b', { name: 'p7.png', variant: 'page-render', pageNumber: 7 })
  await setzeSammeldateiQuellen({ ...kopf('s', 's.md'), quellenIds: ['a', 'b'] })
}

describe.each(nurSql)('Twin-Index, Auswertungen in SQL: $name', (treiber) => {
  beforeAll(() => treiber.oeffnen(), 60_000)
  afterAll(() => treiber.schliessen())
  beforeEach(async () => { await treiber.leeren(); await bestand() })

  it('Korrektur-Kandidaten: nur Frontmatter, nur Quellen mit Auftrag als Text', async () => {
    const zeilen = await findKorrekturKandidaten(LIB)
    expect(zeilen.map((z) => z.sourceId)).toEqual(['a', 'b'])
    expect(zeilen[0]).toEqual({
      sourceId: 'a', sourceName: 'a.mp3', parentId: 'ordner-1',
      transkript: { title: 'Hallo Welt', audio_duration: 90, korrektur_auftrag: 'Namen pruefen' },
      transformationen: [{ template: 'v1', sprachen: [
        { sprache: 'de', frontmatter: { title: 'X', indexed: true, llm_model: 'm1', pages: 4 } },
        { sprache: 'en', frontmatter: { title: 'Y', pages: 2.5 } },
      ] }],
    })
    expect(zeilen[1].transkript).toBeUndefined()
    expect(zeilen[1]?.transformationen?.[0]?.sprachen[0]?.frontmatter?.korrektur_auftrag).toBe('Titel')
  })

  it('Index-Vermerke: nur `indexed: true`, auf Quellen einschraenkbar', async () => {
    expect(await findeIndexVermerke(LIB)).toEqual([{ sourceId: 'a', sourceName: 'a.mp3', vorlage: 'v1', sprache: 'de' }])
    expect(await findeIndexVermerke(LIB, ['b'])).toEqual([])
    expect(await findeIndexVermerke(LIB, [])).toEqual([])
  })

  it('Bestand: Transkript, Zahl der Transformationen, Seiten aus Bildern vor Frontmatter, Dauer', async () => {
    const zeilen = new Map((await zaehleTwinBestand(LIB)).map((z) => [z.sourceId, z]))
    expect(zeilen.get('a')).toEqual({ sourceId: 'a', sourceName: 'a.mp3', hatTranskript: true, transformationen: 2, seiten: 4, seitenAus: 'transformation', sekunden: 90 })
    expect(zeilen.get('b')).toEqual({ sourceId: 'b', sourceName: 'b.pdf', hatTranskript: false, transformationen: 1, seiten: 7, seitenAus: 'seitenbilder', sekunden: null })
    expect(zeilen.get('s')).toEqual({ sourceId: 's', sourceName: 's.md', hatTranskript: false, transformationen: 0, seiten: null, seitenAus: null, sekunden: null })
  })

  it('Umfang: Zeichen des Transkripts, Sammeldatei, Modelle; leere Liste fragt nicht', async () => {
    const umfang = await zaehleTwinUmfang(LIB, null)
    expect(umfang.get('a')).toEqual({
      sourceId: 'a', sourceName: 'a.mp3', transkriptZeichen: md('Hallo Welt', { audio_duration: 90, korrektur_auftrag: 'Namen pruefen' }).length,
      transkriptAlterAufbau: false, sammeldatei: false, modelle: ['m1'],
    })
    expect(umfang.get('b')).toMatchObject({ transkriptZeichen: null, sammeldatei: false, modelle: ['m2'] })
    expect(umfang.get('s')).toMatchObject({ sammeldatei: true, modelle: [] })
    expect([...(await zaehleTwinUmfang(LIB, ['b'])).keys()]).toEqual(['b'])
    expect((await zaehleTwinUmfang(LIB, [])).size).toBe(0)
  })
})
