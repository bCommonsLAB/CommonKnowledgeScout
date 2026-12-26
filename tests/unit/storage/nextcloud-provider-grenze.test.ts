/** Nextcloud-Provider: Jede Methode endet am Library-Ordner (nachgebauter Server). */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const client = vi.hoisted(() => ({
  getDirectoryContents: vi.fn(), stat: vi.fn(), createDirectory: vi.fn(), deleteFile: vi.fn(),
  moveFile: vi.fn(), putFileContents: vi.fn(), getFileContents: vi.fn(),
}))
vi.mock('webdav', () => ({ createClient: () => client }))

import { NextcloudProvider } from '@/lib/storage/nextcloud-provider'

const kennung = (pfad: string) => Buffer.from(pfad).toString('base64')
const datei = (name: string) => new File(['neu'], name)
const baue = (basis?: string) => new NextcloudProvider('https://cloud.example.com/dav', 'person', 'x', 'lib', basis)
const stat = (pfad: string, type: 'file' | 'directory' = 'file') => ({
  filename: pfad, basename: pfad.split('/').pop(), lastmod: '2026-01-01T00:00:00Z', size: 1, type, etag: 'e1',
})
const provider = baue('/Ablage/Lib')

beforeEach(() => {
  for (const fn of Object.values(client)) fn.mockReset()
  client.stat.mockImplementation(async (pfad: string) => stat(pfad))
  client.getDirectoryContents.mockImplementation(async (pfad: string) => [stat(pfad, 'directory'), stat(`${pfad}/Teil..2.pdf`)])
  client.getFileContents.mockResolvedValue(Buffer.from('inhalt'))
})

const keinAufruf = () => Object.values(client).forEach((fn) => expect(fn).not.toHaveBeenCalled())

const METHODEN: Array<[string, (id: string) => Promise<unknown>]> = [
  ['listItemsById', (id) => provider.listItemsById(id)],
  ['getItemById', (id) => provider.getItemById(id)],
  ['getBinary', (id) => provider.getBinary(id)],
  ['getBinaryRange', (id) => provider.getBinaryRange(id, 'bytes=0-1')],
  ['getPathById', (id) => provider.getPathById(id)],
  ['getPathItemsById', (id) => provider.getPathItemsById(id)],
  ['getStreamingUrl', (id) => provider.getStreamingUrl(id)],
  ['getDownloadUrl', (id) => provider.getDownloadUrl(id)],
  ['createFolder', (id) => provider.createFolder(id, 'neu')],
  ['uploadFile', (id) => provider.uploadFile(id, datei('neu.md'))],
  ['updateFile', (id) => provider.updateFile(id, new Blob(['neu']), { ifVersion: 'e1' })],
  ['moveItem (Quelle)', (id) => provider.moveItem(id, 'root')],
  ['moveItem (Ziel)', (id) => provider.moveItem(kennung('a.md'), id)],
  ['renameItem', (id) => provider.renameItem(id, 'neu.md')],
  ['deleteItem', (id) => provider.deleteItem(id)],
]

describe.each(METHODEN)('%s', (_name, rufe) => {
  it.each(['..', '../fremd.md', 'a/../../../fremd.md', '%2e%2e/fremd.md', 'a\\..\\..\\..\\fremd.md', '/fremd.md'])(
    'weist %s ab, ohne den Server zu fragen', async (pfad) => {
      const fehler = await rufe(kennung(pfad)).then(() => null, (e: unknown) => e as Error & { status: number })
      expect([400, 403]).toContain(fehler?.status)
      expect(fehler?.message).not.toContain('Ablage')
      keinAufruf()
    })

  it('weist eine Kennung ohne Pfad ab', async () => {
    await expect(rufe('')).rejects.toMatchObject({ code: 'INVALID_ID' })
    keinAufruf()
  })
})

describe('Namen, Wurzel und Basisordner', () => {
  it.each(['../neu', '..', 'a/b', 'a\\b', '%2e%2e%2fneu'])('weist den Namen %s ab', async (name) => {
    const code = { code: 'INVALID_NAME' }
    await expect(provider.createFolder('root', name)).rejects.toMatchObject(code)
    await expect(provider.uploadFile('root', datei(name))).rejects.toMatchObject(code)
    await expect(provider.renameItem(kennung('a.md'), name)).rejects.toMatchObject(code)
    keinAufruf()
  })

  it('loescht, verschiebt und benennt den Library-Ordner nie um', async () => {
    const code = { code: 'ROOT_PROTECTED' }
    await expect(provider.deleteItem('root')).rejects.toMatchObject(code)
    await expect(provider.moveItem('root', kennung('a'))).rejects.toMatchObject(code)
    await expect(provider.renameItem('root', 'x')).rejects.toMatchObject(code)
    keinAufruf()
  })

  it('nimmt keinen Basisordner, der nach oben fuehrt', () => {
    expect(() => baue('/Ablage/../Privat')).toThrow()
  })
})

describe('normale Faelle', () => {
  it('Umlaute, Punkte im Namen und tiefe Pfade', async () => {
    const pfad = 'Größe..neu/a/b/c/d/e/Übung & Teil..2.pdf'
    await provider.getItemById(kennung(pfad))
    expect(client.stat).toHaveBeenCalledWith(`/Ablage/Lib/${pfad}`)
    expect(await provider.getPathById(kennung(pfad))).toBe(`/${pfad}`)
    await provider.moveItem(kennung(pfad), 'root')
    expect(client.moveFile).toHaveBeenCalledWith(`/Ablage/Lib/${pfad}`, '/Ablage/Lib/Übung & Teil..2.pdf')
    await provider.uploadFile(kennung('Größe..neu'), datei('Teil..3.md'))
    expect(client.putFileContents.mock.calls[0][0]).toBe('/Ablage/Lib/Größe..neu/Teil..3.md')
  })

  it.each([undefined, '', '/', 'Lib', '/Teil..2/'])('Basisordner %j', async (basis) => {
    const [item] = await baue(basis).listItemsById('root')
    expect(await baue(basis).getPathById(item.id)).toBe('/Teil..2.pdf')
  })
})
