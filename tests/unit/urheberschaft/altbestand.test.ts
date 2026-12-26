/**
 * Welle Z1, Teil D: Altbestand dem Besitzer zuordnen. Twins und Index liegen in
 * der Mongo-Attrappe, die Twin-Dateien im Test-Speicher; Personen sind erfunden.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/mongodb-service', async () => (await import('../db/mongo-attrappe')).mongoServiceAttrappe())
const h = vi.hoisted(() => ({ ziel: vi.fn(), patch: vi.fn() }))
vi.mock('@/lib/shadow-twin/curation-patch', () => ({ checkMirrorAndResolveTarget: h.ziel }))
vi.mock('@/lib/shadow-twin/store/shadow-twin-service', () => ({
  ShadowTwinService: class { constructor(private o: { sourceId: string }) {} patchArtifactFrontmatter = (a: unknown) => h.patch(this.o.sourceId, a) },
}))

import type { ObjectId } from 'mongodb'
import { getCollection } from '@/lib/mongodb-service'
import { parseFrontmatter } from '@/lib/markdown/frontmatter'
import { patchFrontmatter } from '@/lib/markdown/frontmatter-patch'
import { indexOrtFuer } from '@/lib/repositories/index-ort'
import type { StorageProvider } from '@/lib/storage/types'
import { trageAltbestandNach } from '@/lib/urheberschaft/altbestand'
import { aufbereiterAus } from '@/lib/urheberschaft/personen'
import type { Library } from '@/types/library'

const OWNER = 'owner@example.org'
const LIB = { id: 'lib-alt', label: 'Alt', config: { chat: { vectorStore: { collectionName: 'vektoren_alt' } } } } as unknown as Library
const T = '2026-01-01T00:00:00.000Z'
const ALT = '---\ntitle: "Alt"\n---\nText'
const NEU = '---\ntitle: "Neu"\nerstellt_von: "co@example.org"\n---\nText'
const twins = () => getCollection<Record<string, unknown>>(`shadow_twins__${LIB.id}`)
const index = () => getCollection<Record<string, unknown>>('vektoren_alt')
const lauf = (schreiben: boolean) => trageAltbestandNach({ library: LIB, ort: indexOrtFuer(LIB), owner: OWNER, provider: {} as StorageProvider, schreiben })
const alles = async () => JSON.stringify([await (await twins()).find({}).toArray(), await (await index()).find({}).toArray()])

beforeEach(async () => {
  vi.stubEnv('KS_DB_MODE', 'mongodb')
  vi.clearAllMocks()
  await (await twins()).deleteMany({})
  await (await index()).deleteMany({})
  for (const [sourceId, markdown] of [['alt', ALT], ['neu', NEU]]) {
    const record = { markdown, createdAt: T, updatedAt: T }
    await (await twins()).insertOne({ libraryId: LIB.id, sourceId, sourceName: `${sourceId}.pdf`, parentId: 'root', userEmail: OWNER, artifacts: { transformation: { t: { de: record } } }, createdAt: T, updatedAt: T })
    await (await index()).insertOne({ _id: `${sourceId}-meta` as unknown as ObjectId, kind: 'meta', libraryId: LIB.id, fileId: sourceId, fileName: `${sourceId}.pdf`, docMetaJson: { title: sourceId } })
  }
  h.ziel.mockResolvedValue({ mirror: 'twin_folder', shadowTwinFolderId: 'f', mirrorFile: { fileId: 'd', fileName: 'd.md' } })
  h.patch.mockImplementation(async (sourceId: string, a: { patches: Record<string, unknown> }) => {
    await (await twins()).updateOne({ sourceId }, { $set: { 'artifacts.transformation.t.de.markdown': patchFrontmatter(ALT, a.patches) } })
  })
})

describe('trageAltbestandNach', () => {
  it('Probelauf nennt die offenen Stuecke und schreibt nichts', async () => {
    const vorher = await alles()
    const { schonDa, zeilen } = await lauf(false)
    expect(zeilen.map((z) => [z.art, z.sourceId, z.stand])).toEqual([['twin', 'alt', 'offen'], ['index', 'alt', 'offen'], ['index', 'neu', 'offen']])
    expect(schonDa).toBe(1)
    expect(h.patch).not.toHaveBeenCalled()
    expect(await alles()).toBe(vorher)
  })

  it('ordnet dem Besitzer zu, laesst echte Personen stehen, ist wiederholbar', async () => {
    await lauf(true)
    const eintrag = async (fileId: string) => (await index()).findOne({ fileId })
    expect(await eintrag('alt')).toMatchObject({ erstellt_von: OWNER, urheber_nachgetragen: true, docMetaJson: { title: 'alt' } })
    expect(await eintrag('neu')).toMatchObject({ erstellt_von: 'co@example.org', urheber_nachgetragen: null })
    const twin = await (await twins()).findOne({ sourceId: 'alt' }) as unknown as { artifacts: { transformation: { t: { de: { markdown: string } } } } }
    const { meta } = parseFrontmatter(twin.artifacts.transformation.t.de.markdown)
    expect(meta).toEqual({ title: 'Alt', erstellt_von: OWNER, urheber_nachgetragen: true })
    // Zugeordnet ist nicht „hat es gemacht“: Die Anzeige nennt niemanden.
    expect(aufbereiterAus([{ wo: '', frontmatter: meta }])).toBeNull()

    const nachher = await alles()
    expect((await lauf(true)).zeilen).toEqual([])
    expect(await alles()).toBe(nachher)
  })

  it.each([
    ['ohne Twin-Ordner', () => h.ziel.mockResolvedValue({ mirror: 'skipped_no_folder' }), 'uebersprungen'],
    ['ohne Twin-Datei', () => h.ziel.mockResolvedValue({ mirror: 'twin_folder', shadowTwinFolderId: 'f', mirrorFile: null }), 'uebersprungen'],
    ['Datei weicht ab', () => h.ziel.mockRejectedValue(new Error('Drift')), 'fehler'],
  ])('%s: Twin bleibt unveraendert, der Grund steht da', async (_name, stelle, stand) => {
    stelle()
    const { zeilen } = await lauf(true)
    expect(zeilen[0]).toMatchObject({ art: 'twin', sourceId: 'alt', stand, grund: expect.any(String) })
    expect(h.patch).not.toHaveBeenCalled()
    // Der Index laeuft der Datei nicht voraus.
    expect((await (await index()).findOne({ fileId: 'alt' }))?.erstellt_von).toBeUndefined()
  })
})
