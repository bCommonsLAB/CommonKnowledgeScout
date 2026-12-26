/** Lokaler Provider: Jede Methode endet am Library-Ordner, auch ueber Verknuepfungen. */
import * as fs from 'fs/promises'
import * as os from 'os'
import * as path from 'path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FileSystemProvider } from '@/lib/storage/filesystem-provider'

const kennung = (pfad: string) => Buffer.from(pfad).toString('base64')
const datei = (name: string) => new File(['neu'], name)

let oben: string
let basis: string
let provider: FileSystemProvider

beforeEach(async () => {
  vi.spyOn(console, 'log').mockImplementation(() => undefined)
  vi.spyOn(console, 'warn').mockImplementation(() => undefined)
  oben = await fs.mkdtemp(path.join(os.tmpdir(), 'ks-grenze-'))
  basis = path.join(oben, 'lib')
  // Nachbar mit gleichem Namensanfang: ein reiner Textvergleich liesse ihn durch.
  await fs.mkdir(path.join(oben, 'lib-nachbar'))
  await fs.writeFile(path.join(oben, 'lib-nachbar', 'fremd.md'), 'fremd')
  await fs.mkdir(path.join(basis, 'Größe..neu', 'tief'), { recursive: true })
  await fs.writeFile(path.join(basis, 'Teil..2.pdf'), 'pdf')
  await fs.writeFile(path.join(basis, '..Notiz.md'), 'notiz')
  await fs.symlink(path.join(oben, 'lib-nachbar'), path.join(basis, 'link-ordner'))
  await fs.symlink(path.join(oben, 'lib-nachbar', 'fremd.md'), path.join(basis, 'link.md'))
  await fs.symlink(oben, path.join(basis, 'link-oben'))
  await fs.symlink(path.join(oben, 'gibt-es-nicht.md'), path.join(basis, 'link-leer.md'))
  await fs.symlink(path.join(basis, 'Größe..neu'), path.join(basis, 'link-innen'))
  provider = new FileSystemProvider(basis)
})

afterEach(async () => {
  vi.restoreAllMocks()
  await fs.rm(oben, { recursive: true, force: true })
})

const AUSSEN: Array<[string, string]> = [
  ['nach oben', kennung('../lib-nachbar/fremd.md')],
  ['mittendrin nach oben', kennung('Größe..neu/../../lib-nachbar/fremd.md')],
  ['Verknuepfung auf eine Datei', kennung('link.md')],
  ['Datei hinter verknuepftem Ordner', kennung('link-ordner/fremd.md')],
  ['Verknuepfung auf den Elternordner', kennung('link-oben/lib-nachbar/fremd.md')],
  ['Verknuepfung ins Leere', kennung('link-leer.md')],
]

const METHODEN: Array<[string, (id: string) => Promise<unknown>]> = [
  ['listItemsById', (id) => provider.listItemsById(id)],
  ['getItemById', (id) => provider.getItemById(id)],
  ['getBinary', (id) => provider.getBinary(id)],
  ['getPathById', (id) => provider.getPathById(id)],
  ['getPathItemsById', (id) => provider.getPathItemsById(id)],
  ['getStreamingUrl', (id) => provider.getStreamingUrl(id)],
  ['getDownloadUrl', (id) => provider.getDownloadUrl(id)],
  ['createFolder', (id) => provider.createFolder(id, 'neu')],
  ['uploadFile', (id) => provider.uploadFile(id, datei('neu.md'))],
  ['updateFile', (id) => provider.updateFile(id, new Blob(['neu']), { ifVersion: 'x' })],
  ['moveItem (Quelle)', (id) => provider.moveItem(id, 'root')],
  ['moveItem (Ziel)', (id) => provider.moveItem(kennung('Teil..2.pdf'), id)],
  ['renameItem', (id) => provider.renameItem(id, 'neu.md')],
  ['deleteItem', (id) => provider.deleteItem(id)],
]

describe.each(METHODEN)('%s', (_name, rufe) => {
  it.each(AUSSEN)('weist ab: %s', async (_fall, id) => {
    const fehler = await rufe(id).then(() => null, (e: unknown) => e as Error & { code: string })
    expect(['OUTSIDE_LIBRARY', 'INVALID_ID']).toContain(fehler?.code)
    expect(fehler?.message).not.toContain(oben)
    // Aussen ist nichts entstanden, veraendert oder verschwunden.
    expect((await fs.readdir(oben)).sort()).toEqual(['lib', 'lib-nachbar'])
    expect(await fs.readdir(path.join(oben, 'lib-nachbar'))).toEqual(['fremd.md'])
    expect(await fs.readFile(path.join(oben, 'lib-nachbar', 'fremd.md'), 'utf8')).toBe('fremd')
    expect(await fs.readFile(path.join(basis, 'Teil..2.pdf'), 'utf8')).toBe('pdf')
  })
})

describe('Namen und Wurzel', () => {
  it.each(['../neu', '..', 'a/b', '%2e%2e%2fneu'])('weist den Namen %s in jeder schreibenden Methode ab', async (name) => {
    const code = { code: 'INVALID_NAME' }
    await expect(provider.createFolder('root', name)).rejects.toMatchObject(code)
    await expect(provider.uploadFile('root', datei(name))).rejects.toMatchObject(code)
    await expect(provider.renameItem(kennung('Teil..2.pdf'), name)).rejects.toMatchObject(code)
  })

  it('schreibt nicht durch eine Verknuepfung gleichen Namens', async () => {
    await expect(provider.uploadFile('root', datei('link.md'))).rejects.toMatchObject({ code: 'OUTSIDE_LIBRARY' })
    await expect(provider.uploadFile('root', datei('link-leer.md'))).rejects.toMatchObject({ code: 'OUTSIDE_LIBRARY' })
    await expect(provider.createFolder('root', 'link-ordner')).rejects.toMatchObject({ code: 'OUTSIDE_LIBRARY' })
  })

  it('loescht, verschiebt und benennt den Library-Ordner nie um', async () => {
    const code = { code: 'ROOT_PROTECTED' }
    await expect(provider.deleteItem('root')).rejects.toMatchObject(code)
    await expect(provider.moveItem('root', kennung('Größe..neu'))).rejects.toMatchObject(code)
    await expect(provider.renameItem('root', 'x')).rejects.toMatchObject(code)
  })

  it('ohne eingetragenen Ordner gibt es keinen Zugriff', async () => {
    const leer = new FileSystemProvider('')
    await expect(leer.listItemsById('root')).rejects.toMatchObject({ code: 'INVALID_PATH' })
    expect((await leer.validateConfiguration()).isValid).toBe(false)
  })
})

describe('normale Faelle', () => {
  it('listet alles ausser Verknuepfungen nach aussen', async () => {
    const namen = (await provider.listItemsById('root')).map((i) => i.metadata.name).sort()
    expect(namen).toEqual(['..Notiz.md', 'Größe..neu', 'Teil..2.pdf', 'link-innen'].sort())
  })

  it('liest, schreibt, verschiebt und benennt um — auch mit Umlauten und Punkten im Namen', async () => {
    const ordner = await provider.createFolder(kennung('Größe..neu/tief'), 'Übung 1..2')
    const neu = await provider.uploadFile(ordner.id, datei('Teil..3 & mehr.md'))
    expect(await provider.getPathById(neu.id)).toBe('/Größe..neu/tief/Übung 1..2/Teil..3 & mehr.md')
    await provider.moveItem(neu.id, 'root')
    const umbenannt = await provider.renameItem(kennung('Teil..3 & mehr.md'), '..x.md')
    expect(await (await provider.getBinary(umbenannt.id)).blob.text()).toBe('neu')
    await provider.deleteItem(umbenannt.id)
    expect((await provider.getItemById(kennung('..Notiz.md'))).metadata.name).toBe('..Notiz.md')
    expect(await provider.listItemsById(kennung('link-innen'))).toHaveLength(1)
  })

  it('der Library-Ordner selbst darf eine Verknuepfung sein', async () => {
    await fs.symlink(basis, path.join(oben, 'alias'))
    const ueberAlias = new FileSystemProvider(path.join(oben, 'alias'))
    expect((await ueberAlias.getItemById(kennung('Teil..2.pdf'))).metadata.name).toBe('Teil..2.pdf')
    await expect(ueberAlias.getItemById(kennung('link.md'))).rejects.toMatchObject({ code: 'OUTSIDE_LIBRARY' })
  })
})
