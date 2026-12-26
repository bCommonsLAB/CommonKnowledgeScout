/** OneDrive-Provider: Jede Methode endet am Library-Ordner (nachgebautes Graph). */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { OneDriveProvider } from '@/lib/storage/onedrive-provider'
import { BESTAETIGT_MS } from '@/lib/storage/onedrive/grenze'
import { relativerPfad } from '@/lib/storage/onedrive/relativer-pfad'
import { GraphNachbau, verbundenerProvider } from './onedrive-nachbau'

let graph: GraphNachbau
let provider: OneDriveProvider

const datei = (name: string) => new File(['neu'], name)
const b64 = (pfad: string) => Buffer.from(pfad).toString('base64')

beforeEach(() => {
  for (const m of ['log', 'warn', 'error', 'info', 'debug'] as const) vi.spyOn(console, m).mockImplementation(() => undefined)
  graph = new GraphNachbau([
    { id: 'WURZEL', name: 'root', eltern: null, ordner: true },
    { id: 'ABLAGE', name: 'Ablage', eltern: 'WURZEL', ordner: true },
    { id: 'LIB', name: 'Lib', eltern: 'ABLAGE', ordner: true },
    { id: 'SUB', name: 'Größe..neu', eltern: 'LIB', ordner: true },
    { id: 'TIEF', name: 'tief', eltern: 'SUB', ordner: true },
    { id: 'INNEN', name: 'Teil..2.pdf', eltern: 'TIEF' },
    { id: 'NACHBAR', name: 'Lib-alt', eltern: 'ABLAGE', ordner: true },
    { id: 'FREMD', name: 'fremd.md', eltern: 'NACHBAR' },
    { id: 'GETEILT', name: 'geteilt.md', eltern: 'LIB', laufwerk: 'laufwerk-anderes' },
    { id: 'VERWAIST', name: 'v.md', eltern: 'UNBEKANNT' },
    { id: 'HINTERSPERRE', name: 'h.md', eltern: 'GESPERRT' },
    { id: 'GESPERRT', name: 'g', eltern: 'LIB', ordner: true },
  ])
  graph.gesperrt.add('GESPERRT')
  vi.stubGlobal('fetch', graph.fetch)
  provider = verbundenerProvider('/Ablage/Lib')
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const METHODEN: Array<[string, (id: string) => Promise<unknown>]> = [
  ['listItemsById', (id) => provider.listItemsById(id)],
  ['getItemById', (id) => provider.getItemById(id)],
  ['getBinary', (id) => provider.getBinary(id)],
  ['getPathById', (id) => provider.getPathById(id)],
  ['getPathItemsById', (id) => provider.getPathItemsById(id)],
  ['getDownloadUrl', (id) => provider.getDownloadUrl(id)],
  ['createFolder', (id) => provider.createFolder(id, 'neu')],
  ['uploadFile', (id) => provider.uploadFile(id, datei('neu.md'))],
  ['updateFile', (id) => provider.updateFile(id, new Blob(['neu']), { ifVersion: 'v1' })],
  ['moveItem (Quelle)', (id) => provider.moveItem(id, 'root')],
  ['moveItem (Ziel)', (id) => provider.moveItem('INNEN', id)],
  ['renameItem', (id) => provider.renameItem(id, 'neu.md')],
  ['deleteItem', (id) => provider.deleteItem(id)],
]

describe.each(METHODEN)('%s', (_name, rufe) => {
  it.each(['FREMD', 'NACHBAR', 'ABLAGE', 'WURZEL', 'GETEILT', 'VERWAIST'])('weist %s ab', async (id) => {
    await expect(rufe(id)).rejects.toMatchObject({ code: 'OUTSIDE_LIBRARY', status: 403 })
    expect(graph.veraendert).toEqual([])
  })

  it('lehnt ab, wenn sich die Zugehoerigkeit nicht klaeren laesst', async () => {
    await expect(rufe('HINTERSPERRE')).rejects.toThrow()
    expect(graph.veraendert).toEqual([])
  })

  it.each(['..', '../root', 'a/b', 'LIB/children', 'x?y', ''])('setzt %j nicht in eine Adresse ein', async (id) => {
    await expect(rufe(id)).rejects.toThrow()
    expect(graph.aufrufe.every((a) => /^\/(root|items\/(LIB|SUB|TIEF|INNEN)|root:\/Ablage\/Lib)(\/children)?$/.test(a.pfad))).toBe(true)
    expect(graph.veraendert).toEqual([])
  })
})

describe('Pfad-Kennung, Namen und Wurzel', () => {
  it.each(['../Lib-alt/fremd.md', 'Größe..neu/../../Lib-alt/fremd.md', '%2e%2e/Lib-alt/fremd.md'])('getBinary weist den Pfad %s ab', async (pfad) => {
    await expect(provider.getBinary(b64(pfad))).rejects.toThrow()
    expect(graph.aufrufe.some((a) => a.pfad.includes('alt'))).toBe(false)
  })

  it.each(['../neu', '..', 'a/b', 'x:/content/../y', '%2e%2e%2fneu'])('weist den Namen %s ab', async (name) => {
    const code = { code: 'INVALID_NAME' }
    await expect(provider.createFolder('root', name)).rejects.toMatchObject(code)
    await expect(provider.uploadFile('root', datei(name))).rejects.toMatchObject(code)
    await expect(provider.renameItem('INNEN', name)).rejects.toMatchObject(code)
    expect(graph.veraendert).toEqual([])
  })

  it('der Library-Ordner selbst bleibt, auch unter seiner echten Kennung', async () => {
    const code = { code: 'ROOT_PROTECTED' }
    await expect(provider.deleteItem('LIB')).rejects.toMatchObject(code)
    await expect(provider.moveItem('LIB', 'SUB')).rejects.toMatchObject(code)
    await expect(provider.renameItem('LIB', 'x')).rejects.toMatchObject(code)
    expect(graph.veraendert).toEqual([])
  })

  it('nimmt keinen eingetragenen Ordner, der nach oben fuehrt', async () => {
    await expect(verbundenerProvider('/Ablage/../Privat').listItemsById('root')).rejects.toMatchObject({ code: 'OUTSIDE_LIBRARY' })
  })
})

describe('normale Faelle', () => {
  it("getItemById('root') liefert den Library-Ordner ohne Weg nach oben", async () => {
    expect(await provider.getItemById('root')).toMatchObject({ id: 'LIB', parentId: '', metadata: { name: 'Lib' } })
    expect(await provider.getItemById('LIB')).toMatchObject({ id: 'LIB', parentId: '' })
    expect((await provider.listItemsById('LIB')).length).toBeGreaterThan(0)
  })

  it('liest, legt an, benennt um, verschiebt und loescht', async () => {
    expect(await (await provider.getBinary('INNEN')).blob.text()).toBe('abc')
    expect(await (await provider.getBinary(b64('Größe..neu/tief/Teil..2.pdf'))).blob.text()).toBe('abc')
    expect(await provider.getPathById('INNEN')).toBe('/Größe..neu/tief/Teil..2.pdf')
    expect((await provider.getPathItemsById('TIEF')).at(-1)?.id).toBe('TIEF')
    const ordner = await provider.createFolder('TIEF', 'Übung 1..2')
    const neu = await provider.uploadFile(ordner.id, datei('100 % #1 & Teil..3.md'))
    expect(neu.metadata.name).toBe('100 % #1 & Teil..3.md')
    expect((await provider.renameItem(neu.id, '..x.md')).metadata.name).toBe('..x.md')
    await provider.deleteItem(neu.id)
    expect(graph.elemente.has(neu.id)).toBe(false)
  })

  it("Verschieben nach 'root' landet im Library-Ordner, nicht in der Laufwerkswurzel", async () => {
    await provider.moveItem('INNEN', 'root')
    expect(graph.elemente.get('INNEN')?.eltern).toBe('LIB')
  })

  it('ohne eingetragenen Ordner ist das eigene Laufwerk die Library', async () => {
    provider = verbundenerProvider('')
    expect((await provider.getItemById('FREMD')).id).toBe('FREMD')
    await provider.moveItem('FREMD', 'root')
    expect(graph.elemente.get('FREMD')?.eltern).toBe('WURZEL')
    await expect(provider.getItemById('GETEILT')).rejects.toMatchObject({ code: 'OUTSIDE_LIBRARY' })
    await expect(provider.deleteItem('WURZEL')).rejects.toMatchObject({ code: 'ROOT_PROTECTED' })
  })

  it('gilt weiter, wenn der Library-Ordner umbenannt und verschoben wird', async () => {
    await provider.listItemsById('root')
    Object.assign(graph.elemente.get('LIB')!, { name: 'Neuer Name', eltern: 'WURZEL' })
    expect(await provider.getPathById('INNEN')).toBe('/Größe..neu/tief/Teil..2.pdf')
    await expect(provider.getItemById('FREMD')).rejects.toMatchObject({ code: 'OUTSIDE_LIBRARY' })
  })
})

describe('Verknuepfungen auf fremde Laufwerke', () => {
  it('stehen nicht als Inhalt in der Liste und fuehren nicht hinaus', async () => {
    graph.elemente.set('KURZWEG', { id: 'KURZWEG', name: 'Geteilt', eltern: 'LIB', ordner: true, ziel: 'laufwerk-anderes' })
    const namen = (await provider.listItemsById('root')).map((i) => i.id)
    expect(namen).toContain('KURZWEG')
    expect(namen).not.toContain('GETEILT')
    await expect(provider.listItemsById('KURZWEG')).rejects.toMatchObject({ code: 'OUTSIDE_LIBRARY' })
    await expect(provider.uploadFile('KURZWEG', datei('x.md'))).rejects.toMatchObject({ code: 'OUTSIDE_LIBRARY' })
    expect(graph.veraendert).toEqual([])
  })
})

describe('kurzes Merken', () => {
  it('gelistete Elemente brauchen keine zusaetzliche Abfrage', async () => {
    await provider.listItemsById('root')
    await provider.listItemsById('SUB')
    const vorher = graph.aufrufe.length
    await provider.listItemsById('TIEF')
    expect(graph.aufrufe.length - vorher).toBe(1)
  })

  it('viele gleichzeitige Zugriffe fragen jeden Elternordner nur einmal ab', async () => {
    for (let i = 0; i < 10; i += 1) graph.elemente.set(`BILD${i}`, { id: `BILD${i}`, name: `${i}.png`, eltern: 'TIEF' })
    await Promise.all(Array.from({ length: 10 }, (_, i) => provider.getItemById(`BILD${i}`)))
    expect(graph.aufrufe.filter((a) => a.pfad === '/items/TIEF')).toHaveLength(1)
    expect(graph.aufrufe.filter((a) => a.pfad === '/items/SUB')).toHaveLength(1)
  })

  it('Loeschen, Verschieben und Umbenennen pruefen trotzdem frisch', async () => {
    await provider.listItemsById('TIEF')
    graph.elemente.get('INNEN')!.eltern = 'NACHBAR'
    for (const lauf of [() => provider.deleteItem('INNEN'), () => provider.moveItem('INNEN', 'root'), () => provider.renameItem('INNEN', 'x.md')]) {
      await expect(lauf()).rejects.toMatchObject({ code: 'OUTSIDE_LIBRARY' })
    }
    graph.elemente.get('TIEF')!.eltern = 'NACHBAR'
    graph.elemente.get('INNEN')!.eltern = 'SUB'
    await expect(provider.moveItem('INNEN', 'TIEF')).rejects.toMatchObject({ code: 'OUTSIDE_LIBRARY' })
    expect(graph.veraendert).toEqual([])
  })

  it('nach Ablauf der Zeit wird neu geprueft', async () => {
    await provider.listItemsById('TIEF')
    graph.elemente.get('INNEN')!.eltern = 'NACHBAR'
    const jetzt = Date.now()
    vi.spyOn(Date, 'now').mockReturnValue(jetzt + BESTAETIGT_MS + 1)
    await expect(provider.getBinary('INNEN')).rejects.toMatchObject({ code: 'OUTSIDE_LIBRARY' })
  })
})

describe('relativerPfad', () => {
  it.each([
    ['/drive/root:/Ablage/Lib/sub', '/Ablage/Lib', '/sub/x.md'],
    ['/drive/root:/Ablage/Lib', '/ablage/lib', '/x.md'],
    ['/drive/root:/Gr%C3%B6%C3%9Fe/sub', '/Größe', '/sub/x.md'],
    ['/drive/root:/100 %/sub', '/100 %', '/sub/x.md'],
    ['/drive/root:', '', '/x.md'],
    ['/drive/root:/Ablage/Lib-alt', '/Ablage/Lib', null],
    ['/drive/root:/Anderes', '/Ablage/Lib', null],
  ])('%s in %j', (eltern, basis, erwartet) => {
    expect(relativerPfad(eltern, 'x.md', basis)).toBe(erwartet)
  })
})
