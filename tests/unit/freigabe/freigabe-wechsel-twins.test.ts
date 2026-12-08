/**
 * `schreibeFreigabeInTwins` (E16, Welle F4): Der Wechsel schreibt die neue
 * Freigabe in Transkript UND alle Transformationen, nimmt tote Adressen
 * heraus (Felder und Fragmente) und prueft alle Spiegel, bevor er schreibt.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const stub = vi.hoisted(() => ({ spiegel: vi.fn(), patch: vi.fn(), fragment: vi.fn() }))
vi.mock('@/lib/shadow-twin/curation-patch', () => ({ checkMirrorAndResolveTarget: stub.spiegel }))
vi.mock('@/lib/shadow-twin/shadow-twin-config', () => ({ getShadowTwinConfig: () => ({ persistToFilesystem: true }) }))
vi.mock('@/lib/shadow-twin/store/shadow-twin-service', () => ({
  ShadowTwinService: class { patchArtifactFrontmatter = stub.patch },
}))
vi.mock('@/lib/repositories/shadow-twin-repo', async (original) => ({
  ...(await original<typeof import('@/lib/repositories/shadow-twin-repo')>()),
  upsertShadowTwinBinaryFragment: stub.fragment,
}))

import { schreibeFreigabeInTwins } from '@/lib/freigabe/freigabe-wechsel-twins'

const TOT = 'https://ablage.example/lib/books/q1/cover.jpeg'
const doc = {
  libraryId: 'lib', sourceId: 'q1', sourceName: 'a.pdf', parentId: 'p', userEmail: 'o@x',
  artifacts: {
    transcript: { markdown: '---\ntitle: T\n---\nText', createdAt: 'x', updatedAt: 'x' },
    transformation: { vortrag: { de: { markdown: 'X', frontmatter: { coverImageUrl: TOT, title: 'T' }, createdAt: 'x', updatedAt: 'x' } } },
  },
  binaryFragments: [
    { name: 'cover.jpeg', url: TOT, fileId: 'f1' },
    { name: 'andere.jpeg', url: 'https://andere.example/x.jpeg' },
  ],
}
const args = { library: { id: 'lib', config: {} } as never, userEmail: 'o@x', provider: {} as never, doc: doc as never }

beforeEach(() => {
  for (const f of Object.values(stub)) f.mockReset()
  stub.spiegel.mockResolvedValue({ mirror: 'twin_folder', shadowTwinFolderId: 'ordner', mirrorFile: { fileId: 'm', fileName: 'm.md' } })
  stub.patch.mockResolvedValue({ markdown: '', id: 'x' })
})

describe('schreibeFreigabeInTwins', () => {
  it('intern: Freigabe in Transkript und Transformation, tote Adressen heraus, Fragment ohne url', async () => {
    const r = await schreibeFreigabeInTwins({ ...args, neu: 'intern', tote: new Set([TOT]) })
    expect(stub.patch).toHaveBeenCalledTimes(2)
    expect(stub.patch.mock.calls[0][0]).toMatchObject({ kind: 'transcript', targetLanguage: '', patches: { freigabe: 'intern' }, shadowTwinFolderId: 'ordner' })
    expect(stub.patch.mock.calls[1][0]).toMatchObject({
      kind: 'transformation', templateName: 'vortrag', targetLanguage: 'de', patches: { freigabe: 'intern', coverImageUrl: null },
    })
    expect(stub.fragment).toHaveBeenCalledWith('lib', 'q1', { name: 'cover.jpeg', fileId: 'f1' })
    expect(r.fragmente).toBe(1)
    expect(r.twins.map((t) => t.entfernteFelder)).toEqual([[], ['coverImageUrl']])
  })

  it('oeffentlich ohne tote Adressen: nur das Feld freigabe, keine Fragmente', async () => {
    await schreibeFreigabeInTwins({ ...args, neu: 'oeffentlich', tote: new Set() })
    expect(stub.patch.mock.calls.map((c) => c[0].patches)).toEqual([{ freigabe: 'oeffentlich' }, { freigabe: 'oeffentlich' }])
    expect(stub.fragment).not.toHaveBeenCalled()
  })

  it('Drift an einem Spiegel: kein Twin geschrieben', async () => {
    stub.spiegel.mockResolvedValueOnce({ mirror: 'twin_folder', shadowTwinFolderId: 'o', mirrorFile: null }).mockRejectedValueOnce(new Error('Drift'))
    await expect(schreibeFreigabeInTwins({ ...args, neu: 'intern', tote: new Set([TOT]) })).rejects.toThrow('Drift')
    expect(stub.patch).not.toHaveBeenCalled()
    expect(stub.fragment).not.toHaveBeenCalled()
  })
})
