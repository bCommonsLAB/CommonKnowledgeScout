/**
 * Contract-Test Twin-Index (Welle P5): Aufbau aus dem Ordner (Preset `import`)
 * und Erschliessen eines neuen Twins — dieselben Faelle ueber die Fassaden,
 * gegen MongoDB (Attrappe) und PostgreSQL (PGlite, optional Server).
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import '../db/mongo-attrappe-p5'

vi.mock('@/lib/mongodb-service', async () => (await import('../db/mongo-attrappe')).mongoServiceAttrappe())
vi.mock('@/lib/db/postgres', async (original) => (await import('./pg-zustand')).postgresMitTestDatenbank(await original()))

import { clearCheckStand, setCheckStand } from '@/lib/repositories/shadow-twin-check-stand'
import {
  deleteArtifactsByLanguage, deleteShadowTwinArtifact, deleteShadowTwinBySourceId, findBinaryFragmentInLibraryByLookupName,
  getAllArtifacts, getAllShadowTwins, getShadowTwinArtifact, getShadowTwinBinaryFragments, getShadowTwinsBySourceIds,
  setzeQuellkennung, updateShadowTwinArtifactMarkdown, upsertShadowTwinArtifact, upsertShadowTwinBinaryFragment,
} from '@/lib/repositories/shadow-twin-repo'
import { listeTwinFamilien } from '@/lib/repositories/twin-familien-seite'
import { LIB, TABELLEN, kopf, md, ohneId, transformation, transkript, uhr } from './shadow-twins-fixtures'
import { vertragsTreiber } from './vertrag-treiber'

async function twin(sourceId: string) {
  return ohneId((await getShadowTwinsBySourceIds({ libraryId: LIB, sourceIds: [sourceId] })).get(sourceId) ?? null)
}

const SPIEGEL = { enabled: false, shadowTwinFolderId: null, lastSyncedAt: null }
const BILD = { name: 'img-0.jpeg', url: 'https://blob.example/abc.jpeg', hash: 'a1b2c3d4e5f6a7b8', kind: 'image', variant: 'original' as const }

describe.each(vertragsTreiber(TABELLEN))('Twin-Index, Aufbau und Erschliessen: $name', (treiber) => {
  beforeAll(() => treiber.oeffnen(), 60_000)
  afterAll(() => { vi.useRealTimers(); return treiber.schliessen() })
  beforeEach(async () => { vi.useFakeTimers({ toFake: ['Date'] }); await treiber.leeren() })

  it('legt einen Twin mit Transkript an und ergaenzt eine Transformation, ohne das Transkript anzufassen', async () => {
    const t0 = uhr(0)
    await upsertShadowTwinArtifact({ ...kopf('q1'), artifactKey: transkript('q1'), markdown: md('Rohtext') })
    const t1 = uhr(1)
    await upsertShadowTwinArtifact({ ...kopf('q1', 'q1-neu.pdf', 'ordner-2'), artifactKey: transformation('q1', 'zusammenfassung'), markdown: md('Kurz', { pages: 3 }) })
    expect(await twin('q1')).toEqual({
      libraryId: LIB, userEmail: 'owner@example.org', sourceId: 'q1', sourceName: 'q1-neu.pdf', parentId: 'ordner-2',
      createdAt: t0, updatedAt: t1, filesystemSync: SPIEGEL,
      artifacts: {
        transcript: { markdown: md('Rohtext'), frontmatter: { title: 'Rohtext' }, createdAt: t0, updatedAt: t0 },
        transformation: { zusammenfassung: { de: { markdown: md('Kurz', { pages: 3 }), frontmatter: { title: 'Kurz', pages: 3 }, createdAt: t1, updatedAt: t1 } } },
      },
    })
    expect((await getShadowTwinArtifact({ libraryId: LIB, sourceId: 'q1', artifactKey: transformation('q1', 'zusammenfassung') }))?.markdown).toBe(md('Kurz', { pages: 3 }))
    expect(await getShadowTwinArtifact({ libraryId: LIB, sourceId: 'q1', artifactKey: transformation('q1', 'zusammenfassung', 'en') })).toBeNull()
    expect(await getShadowTwinArtifact({ libraryId: LIB, sourceId: 'fehlt', artifactKey: transkript('fehlt') })).toBeNull()
  })

  it('lehnt leeres Markdown ab, ohne etwas anzulegen', async () => {
    await expect(upsertShadowTwinArtifact({ ...kopf('q1'), artifactKey: transkript('q1'), markdown: '  ' })).rejects.toThrow(/Leeres Markdown/)
    expect(await getAllShadowTwins(LIB)).toEqual([])
  })

  it('Import: gleicher Text laesst updatedAt stehen, neuer Text ersetzt nur dieses Artefakt', async () => {
    const t0 = uhr(0)
    await upsertShadowTwinArtifact({ ...kopf('q1'), artifactKey: transkript('q1'), markdown: md('Alt') })
    await upsertShadowTwinArtifact({ ...kopf('q1'), artifactKey: transformation('q1', 'vorlage'), markdown: md('Form') })
    uhr(5)
    await updateShadowTwinArtifactMarkdown({ libraryId: LIB, sourceId: 'q1', artifactKey: transkript('q1'), markdown: md('Alt') })
    expect((await twin('q1'))?.updatedAt).toBe(t0)
    const t6 = uhr(6)
    await updateShadowTwinArtifactMarkdown({ libraryId: LIB, sourceId: 'q1', artifactKey: transkript('q1'), markdown: md('Neu') })
    const doc = await twin('q1')
    expect(doc?.updatedAt).toBe(t6)
    expect(doc?.artifacts.transcript).toEqual({ markdown: md('Neu'), frontmatter: { title: 'Neu' }, createdAt: t0, updatedAt: t6 })
    expect(doc?.artifacts.transformation?.vorlage.de.markdown).toBe(md('Form'))
    // Ohne Twin legt der Import-Weg nichts an.
    await updateShadowTwinArtifactMarkdown({ libraryId: LIB, sourceId: 'fehlt', artifactKey: transkript('fehlt'), markdown: md('X') })
    expect((await getAllShadowTwins(LIB)).map((d) => d.sourceId)).toEqual(['q1'])
  })

  it('Merker des Fingerabdruck-Tors setzt und loescht, ohne updatedAt zu aendern', async () => {
    const t0 = uhr(0)
    await upsertShadowTwinArtifact({ ...kopf('q1'), artifactKey: transkript('q1'), markdown: md('T') })
    uhr(3)
    const checkStand = { fingerabdruck: 'f', dateien: 2, mongoUpdatedAt: t0, engineVersion: '1', parentPathLength: null, geprueftAm: t0, zeile: { sourceId: 'q1' } }
    await setCheckStand({ libraryId: LIB, sourceId: 'q1', checkStand: checkStand as never })
    expect(await twin('q1')).toMatchObject({ checkStand, updatedAt: t0 })
    await clearCheckStand({ libraryId: LIB, sourceId: 'q1' })
    const doc = await twin('q1')
    expect(doc?.checkStand).toBeUndefined()
    expect(doc?.updatedAt).toBe(t0)
  })

  it('blaettert Familien nach sourceId, ohne Bild-Fragmente', async () => {
    for (const id of ['c', 'a', 'd', 'b']) await upsertShadowTwinArtifact({ ...kopf(id), artifactKey: transkript(id), markdown: md(id), binaryFragments: [BILD] })
    const erste = await listeTwinFamilien({ libraryId: LIB, anzahl: 3 })
    expect(erste.familien.map((f) => f.sourceId)).toEqual(['a', 'b', 'c'])
    expect(erste.weiterAb).toBe('c')
    expect(erste.familien[0].binaryFragments).toBeUndefined()
    expect(await listeTwinFamilien({ libraryId: LIB, ab: 'c', anzahl: 3 })).toMatchObject({ familien: [{ sourceId: 'd' }], weiterAb: null })
    expect((await listeTwinFamilien({ libraryId: LIB, sourceIds: ['d', 'b'], anzahl: 5 })).familien.map((f) => f.sourceId)).toEqual(['b', 'd'])
  })

  it('Erschliessen: Bild-Fragmente ersetzen gleichnamige, haengen neue an und legen bei Bedarf den Twin an', async () => {
    const t0 = uhr(0)
    await upsertShadowTwinBinaryFragment(LIB, 'q2', BILD)
    expect(await twin('q2')).toEqual({ libraryId: LIB, sourceId: 'q2', artifacts: {}, filesystemSync: SPIEGEL, createdAt: t0, updatedAt: t0, binaryFragments: [BILD] })
    uhr(1)
    await upsertShadowTwinBinaryFragment(LIB, 'q2', { name: 'page-1.png', fileId: 'f1', variant: 'page-render', pageNumber: 1 })
    await upsertShadowTwinBinaryFragment(LIB, 'q2', { ...BILD, url: 'https://blob.example/neu.jpeg' })
    const fragmente = await getShadowTwinBinaryFragments(LIB, 'q2')
    expect(fragmente?.map((f) => [f.name, f.url ?? f.fileId])).toEqual([['page-1.png', 'f1'], ['img-0.jpeg', 'https://blob.example/neu.jpeg']])
    expect(fragmente?.[0].pageNumber).toBe(1)
    expect(await getShadowTwinBinaryFragments(LIB, 'fehlt')).toBeNull()
  })

  it('findet Fragmente der Library nach Name, Originalname oder Hash, ohne Gross-/Kleinschreibung', async () => {
    await upsertShadowTwinArtifact({ ...kopf('q1'), artifactKey: transkript('q1'), markdown: md('T'), binaryFragments: [{ ...BILD, originalName: 'Foto.JPG' }] })
    expect((await findBinaryFragmentInLibraryByLookupName(LIB, 'IMG-0.jpeg'))?.url).toBe(BILD.url)
    expect((await findBinaryFragmentInLibraryByLookupName(LIB, 'foto.jpg'))?.name).toBe('img-0.jpeg')
    expect((await findBinaryFragmentInLibraryByLookupName(LIB, 'A1B2C3D4E5F6A7B8.png'))?.name).toBe('img-0.jpeg')
    expect(await findBinaryFragmentInLibraryByLookupName(LIB, 'img-0.jpe')).toBeNull()
    expect(await findBinaryFragmentInLibraryByLookupName(LIB, 'img.0.jpeg')).toBeNull()
  })

  it('setzt die Quellkennung nur an einem vorhandenen Twin', async () => {
    await upsertShadowTwinArtifact({ ...kopf('q1'), artifactKey: transkript('q1'), markdown: md('T') })
    const quellkennung = { sourceContentHash: 'ab'.repeat(32), sourceSize: 12345, sourceHashedAt: uhr(9) }
    expect(await setzeQuellkennung({ libraryId: LIB, sourceId: 'q1', quellkennung })).toEqual({ gesetzt: true })
    expect(await twin('q1')).toMatchObject({ ...quellkennung, updatedAt: quellkennung.sourceHashedAt })
    expect(await setzeQuellkennung({ libraryId: LIB, sourceId: 'fehlt', quellkennung })).toEqual({ gesetzt: false })
    expect(await getAllShadowTwins(LIB)).toHaveLength(1)
  })

  it('listet und loescht Artefakte einzeln, je Sprache und ganze Twins', async () => {
    uhr(0)
    await upsertShadowTwinArtifact({ ...kopf('q1'), artifactKey: transkript('q1'), markdown: md('T') })
    await upsertShadowTwinArtifact({ ...kopf('q1'), artifactKey: transformation('q1', 'a', 'en'), markdown: md('A') })
    uhr(1)
    await upsertShadowTwinArtifact({ ...kopf('q1'), artifactKey: transformation('q1', 'b', 'en'), markdown: md('B') })
    await upsertShadowTwinArtifact({ ...kopf('q2'), artifactKey: transformation('q2', 'a', 'de'), markdown: md('C') })
    expect((await getAllArtifacts({ libraryId: LIB, sourceId: 'q1' })).map((a) => `${a.kind}:${a.templateName ?? ''}:${a.targetLanguage}`))
      .toEqual(['transformation:b:en', 'transcript::', 'transformation:a:en'])

    const probe = await deleteArtifactsByLanguage({ libraryId: LIB, targetLanguage: 'EN', dryRun: true })
    expect(probe.totalArtifacts).toBe(2)
    expect((await getAllArtifacts({ libraryId: LIB, sourceId: 'q1' }))).toHaveLength(3)
    const t5 = uhr(5)
    expect((await deleteArtifactsByLanguage({ libraryId: LIB, targetLanguage: 'en', dryRun: false })).affectedFiles.map((f) => f.sourceId)).toEqual(['q1'])
    const doc = await twin('q1')
    expect(doc?.artifacts.transformation).toEqual({ a: {}, b: {} })
    expect(doc?.updatedAt).toBe(t5)

    expect(await deleteShadowTwinArtifact({ libraryId: LIB, sourceId: 'q1', artifactKey: transkript('q1') })).toBe(true)
    expect(await deleteShadowTwinArtifact({ libraryId: LIB, sourceId: 'q1', artifactKey: transkript('q1') })).toBe(false)
    await deleteShadowTwinBySourceId(LIB, 'q1')
    expect((await getAllShadowTwins(LIB)).map((d) => d.sourceId)).toEqual(['q2'])
  })
})
