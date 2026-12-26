/** Loeschweg gegen die echten Provider: „weg“ nur bei echtem Fehlen, nie bei einem Grenzverstoss (storage-contracts §11). */
import * as fs from 'fs/promises'
import * as os from 'os'
import * as path from 'path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Library } from '@/types/library'

const dav = vi.hoisted(() => ({ getDirectoryContents: vi.fn(), stat: vi.fn(), deleteFile: vi.fn() }))
vi.mock('webdav', () => ({ createClient: () => dav }))
const weitere = vi.hoisted(() => vi.fn())
vi.mock('@/lib/quelle-loeschen/weitere-spuren', () => ({ ermittleWeitereSpuren: weitere, nachher: vi.fn(), schonWeg: () => '' }))

import { loescheQuelle } from '@/lib/quelle-loeschen/quelle-loeschen'
import { sammleQuellen } from '@/lib/quelle-loeschen/quellen-sammeln'
import { verlangeFehlendeQuelle } from '@/lib/quelle-loeschen/verwaister-twin'
import { ermittleVorschau } from '@/lib/quelle-loeschen/vorschau'
import { FileSystemProvider } from '@/lib/storage/filesystem-provider'
import { NextcloudProvider } from '@/lib/storage/nextcloud-provider'
import type { StorageProvider } from '@/lib/storage/types'
import { GraphNachbau, verbundenerProvider } from '../storage/onedrive-nachbau'

const kennung = (pfad: string) => Buffer.from(pfad).toString('base64')
const UNSICHER = /nicht sicher, ob die Quelle fehlt.*Nichts gelöscht/
const lauf = (provider: StorageProvider, itemId: string) => ({ library: { id: 'lib' } as Library, userEmail: 'person@example.org', provider, itemId })

beforeEach(() => { for (const m of ['log', 'warn', 'error', 'info', 'debug'] as const) vi.spyOn(console, m).mockImplementation(() => undefined) })
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); weitere.mockReset() })

describe('OneDrive', () => {
  let graph: GraphNachbau
  let provider: StorageProvider
  beforeEach(() => {
    graph = new GraphNachbau([
      { id: 'WURZEL', name: 'root', eltern: null, ordner: true }, { id: 'LIB', name: 'Lib', eltern: 'WURZEL', ordner: true },
      { id: 'SUB', name: 'Sub', eltern: 'LIB', ordner: true }, { id: 'DA', name: 'da.pdf', eltern: 'SUB' }, { id: 'FREMD', name: 'fremd.pdf', eltern: 'WURZEL' },
    ])
    vi.stubGlobal('fetch', graph.fetch)
    provider = verbundenerProvider('/Lib')
  })

  it('weg ist nur, was OneDrive nicht mehr kennt', async () => {
    await expect(verlangeFehlendeQuelle(provider, 'WEG')).resolves.toBeUndefined()
    await expect(verlangeFehlendeQuelle(provider, 'DA')).rejects.toThrow(/noch im Speicher/)
    for (const id of ['FREMD', 'un gueltig', kennung('Ordner/a1.pdf')]) await expect(verlangeFehlendeQuelle(provider, id), id).rejects.toThrow(UNSICHER)
  })

  it('findet der Speicher auch Vorhandenes nicht (Ordner aus einem fremden Laufwerk), ist nichts sicher', async () => {
    vi.spyOn(provider, 'getItemById').mockRejectedValue(Object.assign(new Error('fehlt'), { code: 'NOT_FOUND' }))
    await expect(verlangeFehlendeQuelle(provider, 'WEG')).rejects.toThrow(UNSICHER)
  })

  it('der Library-Ordner unter seiner eigenen Kennung: abgelehnt, bevor Spuren angefasst werden', async () => {
    await expect(loescheQuelle({ ...lauf(provider, 'LIB'), mitloeschen: ['antworten'] })).rejects.toThrow(/Hauptordner/)
    await expect(ermittleVorschau({ ...lauf(provider, ''), itemIds: ['LIB'] })).rejects.toThrow(/Hauptordner/)
    await expect(loescheQuelle(lauf(provider, 'FREMD'))).rejects.toMatchObject({ code: 'OUTSIDE_LIBRARY' })
    expect([weitere.mock.calls, graph.veraendert]).toEqual([[], []])
  })

  it('Ordner: jede Quelle darin wird gefunden, der Ordner laesst sich loeschen', async () => {
    expect(await sammleQuellen(provider, await provider.getItemById('SUB'))).toEqual(['DA'])
    await provider.deleteItem('SUB')
    expect(graph.elemente.has('SUB')).toBe(false)
  })
})

describe('lokaler Ordner', () => {
  let oben: string
  let provider: StorageProvider
  beforeEach(async () => {
    oben = await fs.mkdtemp(path.join(os.tmpdir(), 'ks-loeschen-'))
    await fs.mkdir(path.join(oben, 'lib', 'Sub'), { recursive: true })
    await fs.writeFile(path.join(oben, 'lib', 'Sub', 'da.pdf'), 'x')
    await fs.writeFile(path.join(oben, 'fremd.pdf'), 'x')
    await fs.symlink(path.join(oben, 'fremd.pdf'), path.join(oben, 'lib', 'link.pdf'))
    provider = new FileSystemProvider(path.join(oben, 'lib'))
  })
  afterEach(() => fs.rm(oben, { recursive: true, force: true }))

  it('weg ist nur, was unter dem Pfad fehlt', async () => {
    for (const pfad of ['weg.pdf', 'Alter Ordner/weg.pdf']) await expect(verlangeFehlendeQuelle(provider, kennung(pfad)), pfad).resolves.toBeUndefined()
    await expect(verlangeFehlendeQuelle(provider, kennung('Sub/da.pdf'))).rejects.toThrow(/noch im Speicher/)
    for (const id of [kennung('../fremd.pdf'), kennung('link.pdf'), 'ALTE!KENNUNG']) await expect(verlangeFehlendeQuelle(provider, id), id).rejects.toThrow(UNSICHER)
  })

  it('Ordner: Quellen gesammelt und geloescht; ausserhalb bleibt alles', async () => {
    const id = kennung('Sub')
    expect(await sammleQuellen(provider, await provider.getItemById(id))).toEqual([kennung('Sub/da.pdf')])
    await provider.deleteItem(id)
    await expect(fs.access(path.join(oben, 'lib', 'Sub'))).rejects.toThrow()
    await fs.access(path.join(oben, 'fremd.pdf'))
  })
})

describe('Nextcloud', () => {
  const stat = (filename: string, type = 'file') => ({ filename, basename: path.posix.basename(filename), lastmod: '2026-01-01T00:00:00Z', size: 1, type, etag: 'e' })
  it('weg ist nur ein 404 des Servers', async () => {
    dav.getDirectoryContents.mockResolvedValue([stat('/Lib/da.pdf')])
    dav.stat.mockImplementation(async (p: string) => {
      if (p === '/Lib/da.pdf') return stat(p)
      throw Object.assign(new Error('x'), { status: p.includes('gesperrt') ? 403 : 404 })
    })
    const provider = new NextcloudProvider('https://cloud.example.com/dav', 'person', 'x', 'lib', '/Lib')
    await expect(verlangeFehlendeQuelle(provider, kennung('weg.pdf'))).resolves.toBeUndefined()
    await expect(verlangeFehlendeQuelle(provider, kennung('da.pdf'))).rejects.toThrow(/noch im Speicher/)
    for (const id of [kennung('../fremd.pdf'), 'ALTE!KENNUNG', kennung('gesperrt.pdf')]) await expect(verlangeFehlendeQuelle(provider, id), id).rejects.toThrow(UNSICHER)
  })
})
