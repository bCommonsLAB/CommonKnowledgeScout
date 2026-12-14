/**
 * Kennungen des FileSystemProvider (Befund Desktop-Funktionstest 14.12.2026).
 *
 * Der Provider auf dem Server und die Datei-Route des Browsers muessen
 * dieselbe Datei unter derselben Kennung fuehren — sonst schreibt ein Auftrag
 * Twins unter einer Kennung, die das Archiv nicht kennt.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import * as fs from 'fs/promises'
import * as os from 'os'
import * as path from 'path'
import { FileSystemProvider } from '@/lib/storage/filesystem-provider'
import { kennungAusRelativemPfad } from '@/lib/storage/pfad-kennung'
import { StorageError } from '@/lib/storage/types'

let ordner: string
let provider: FileSystemProvider

beforeEach(async () => {
  ordner = await fs.mkdtemp(path.join(os.tmpdir(), 'ks-fs-kennung-'))
  await fs.mkdir(path.join(ordner, '_Bericht äöü.pdf'))
  await fs.writeFile(path.join(ordner, 'Bericht äöü.pdf'), 'pdf')
  await fs.writeFile(path.join(ordner, '_Bericht äöü.pdf', 'Bericht äöü.md'), 'text')
  provider = new FileSystemProvider(ordner)
})

afterEach(async () => {
  await fs.rm(ordner, { recursive: true, force: true })
})

describe('FileSystemProvider: Pfad-Kennung', () => {
  it('listet mit derselben Kennung wie die Datei-Route', async () => {
    const items = await provider.listItemsById('root')
    const datei = items.find((i) => i.metadata.name === 'Bericht äöü.pdf')
    const twin = items.find((i) => i.metadata.name === '_Bericht äöü.pdf')
    expect(datei?.id).toBe(kennungAusRelativemPfad('Bericht äöü.pdf'))
    expect(twin?.id).toBe(kennungAusRelativemPfad('_Bericht äöü.pdf'))

    const imTwin = await provider.listItemsById(twin!.id)
    expect(imTwin[0].id).toBe(kennungAusRelativemPfad('_Bericht äöü.pdf/Bericht äöü.md'))
    expect(imTwin[0].parentId).toBe(twin!.id)
  })

  it('getItemById liefert dieselbe Kennung zurueck, die es bekommen hat', async () => {
    const id = kennungAusRelativemPfad('_Bericht äöü.pdf/Bericht äöü.md')
    const item = await provider.getItemById(id)
    expect(item.id).toBe(id)
  })

  it('Kennung bleibt nach dem Ueberschreiben gleich', async () => {
    const id = kennungAusRelativemPfad('_Bericht äöü.pdf/Bericht äöü.md')
    const vorher = await provider.getItemById(id)
    const ergebnis = await provider.updateFile(id, new Blob(['neuer, laengerer Text']), {
      ifVersion: vorher.metadata.version as string,
    })
    expect(ergebnis.id).toBe(id)
    expect(ergebnis.idChanged).toBeUndefined()
  })

  it('wirft laut fuer eine Kennung ohne Pfad (alte Hash-Kennung)', async () => {
    await expect(provider.getItemById('m9HDcpB6DaFn1caDNVzf-C')).rejects.toMatchObject({ code: 'INVALID_ID' })
  })

  it('wirft FILE_NOT_FOUND fuer eine Pfad-Kennung ohne Datei', async () => {
    const fehler = await provider.getItemById(kennungAusRelativemPfad('fehlt.pdf')).catch((e: unknown) => e)
    expect(fehler).toBeInstanceOf(StorageError)
    expect((fehler as StorageError).code).toBe('FILE_NOT_FOUND')
  })
})
