/**
 * Bilder einer internen Datei: im Twin-Ordner finden, Pfade umschreiben,
 * Fragmente ohne Adresse (E16, Welle F2).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const stub = vi.hoisted(() => ({ finde: vi.fn() }))
vi.mock('@/lib/storage/shadow-twin', async (original) => ({
  ...(await original<typeof import('@/lib/storage/shadow-twin')>()),
  findShadowTwinImageFromAnchorContext: stub.finde,
}))

import { darfInMedienablage } from '@/lib/freigabe/freigabe'
import { FreigabeFehler } from '@/lib/freigabe/freigabe'
import { freigabeAusFrontmattern } from '@/lib/freigabe/freigabe-twin'
import {
  alsInterneFragmente, findeInterneBilder, relativeBildpfade, schreibeInterneBildpfade, type InternesBild,
} from '@/lib/freigabe/interne-bilder'
import type { StorageItem, StorageProvider } from '@/lib/storage/types'

const quelle = { id: 'q1', parentId: 'root', type: 'file', metadata: { name: 'Bericht.pdf', size: 1, modifiedAt: new Date(), mimeType: 'application/pdf' } } as StorageItem
const provider = {} as StorageProvider

function bildItem(id: string, name: string): StorageItem {
  return { id, parentId: 'twin', type: 'file', metadata: { name, size: 42, modifiedAt: new Date(), mimeType: 'image/jpeg' } } as StorageItem
}

beforeEach(() => vi.clearAllMocks())

describe('darfInMedienablage', () => {
  it('nur oeffentliche Dateien gehen in die Medienablage', () => {
    expect(darfInMedienablage('oeffentlich')).toBe(true)
    expect(darfInMedienablage('intern')).toBe(false)
  })
})

describe('freigabeAusFrontmattern', () => {
  it('ohne Twins: null; ohne Feld: Bestandsregel; Widerspruch: Fehler', () => {
    expect(freigabeAusFrontmattern([], 'a.pdf')).toBeNull()
    expect(freigabeAusFrontmattern([{ wo: 't', frontmatter: {} }], 'a.pdf')).toEqual({ freigabe: 'oeffentlich', ausBestandsregel: true })
    expect(freigabeAusFrontmattern([{ wo: 't', frontmatter: { freigabe: 'intern' } }], 'a.pdf')?.freigabe).toBe('intern')
    expect(() => freigabeAusFrontmattern([
      { wo: 'de', frontmatter: { freigabe: 'intern' } }, { wo: 'en', frontmatter: { freigabe: 'oeffentlich' } },
    ], 'a.pdf')).toThrow(FreigabeFehler)
  })
})

describe('relativeBildpfade', () => {
  it('findet Markdown- und HTML-Bilder, laesst Adressen, data: und App-Routen aus', () => {
    const md = [
      '![a](img-0.jpeg)', '![b](https://x/y.png)', '![c](data:image/png;base64,AA)', '![d](/api/storage/x)',
      '<img src="page_001.png" alt="p">', '![a2](img-0.jpeg)',
    ].join('\n')
    expect(relativeBildpfade(md)).toEqual(['img-0.jpeg', 'page_001.png'])
  })
})

describe('findeInterneBilder', () => {
  it('registriert gefundene Bilder, meldet fehlende und Pfade mit ..', async () => {
    stub.finde.mockImplementation(async (_q: StorageItem, pfad: string) => (pfad === 'img-0.jpeg' ? bildItem('f-0', 'img-0.jpeg') : null))
    const { bilder, fehler } = await findeInterneBilder({
      markdown: '![a](img-0.jpeg) ![b](fehlt.png) ![c](../geheim.png)', provider, sourceItem: quelle, shadowTwinFolderId: 'twin',
    })
    expect(bilder).toEqual([{ pfadImText: 'img-0.jpeg', name: 'img-0.jpeg', fileId: 'f-0', mimeType: 'image/jpeg', size: 42 }])
    expect(fehler.map((f) => f.imagePath)).toEqual(['fehlt.png', '../geheim.png'])
    expect(stub.finde).toHaveBeenCalledTimes(2)
    expect(stub.finde).toHaveBeenCalledWith(quelle, 'img-0.jpeg', provider, 'twin')
  })
})

describe('schreibeInterneBildpfade', () => {
  const bilder: InternesBild[] = [{ pfadImText: 'img-0.jpeg', name: 'img-0.jpeg', fileId: 'f-0' }]

  it('schreibt nur gefundene Bilder auf den Twin-Ordner um, nur in Bild-Syntax', () => {
    const md = 'Siehe img-0.jpeg.\n![a](img-0.jpeg)\n<img src="img-0.jpeg" alt="x">\n![b](fehlt.png)'
    expect(schreibeInterneBildpfade(md, bilder, 'Bericht.pdf')).toBe(
      'Siehe img-0.jpeg.\n![a](_Bericht.pdf/img-0.jpeg)\n<img src="_Bericht.pdf/img-0.jpeg" alt="x">\n![b](fehlt.png)',
    )
  })
})

describe('alsInterneFragmente', () => {
  it('Fragmente mit fileId und ohne url, je Name einmal', () => {
    const fragmente = alsInterneFragmente([
      { pfadImText: 'img-0.jpeg', name: 'img-0.jpeg', fileId: 'f-0', mimeType: 'image/jpeg', size: 3 },
      { pfadImText: './img-0.jpeg', name: 'img-0.jpeg', fileId: 'f-0' },
    ], '2026-12-08T00:00:00.000Z')
    expect(fragmente).toEqual([{ name: 'img-0.jpeg', fileId: 'f-0', kind: 'image', mimeType: 'image/jpeg', size: 3, createdAt: '2026-12-08T00:00:00.000Z' }])
    expect(fragmente[0]).not.toHaveProperty('url')
  })
})
