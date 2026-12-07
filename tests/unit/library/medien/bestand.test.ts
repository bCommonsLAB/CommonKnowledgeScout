/**
 * Medien-Kopien je Dokument im Index und fuer die Einstellungen (verzeichnis_pruefen / verzeichnis_schreiben).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ablageDouble, type AblageDouble } from './ablage-double'

const stub = vi.hoisted(() => ({
  listeIndexDokumente: vi.fn(), getShadowTwinsBySourceIds: vi.fn(), createMediaStore: vi.fn(), website: null as unknown, medien: null as unknown,
}))
vi.mock('@/lib/repositories/index-dokumente-repo', () => ({ listeIndexDokumente: stub.listeIndexDokumente }))
vi.mock('@/lib/repositories/shadow-twin-repo', () => ({ getShadowTwinsBySourceIds: stub.getShadowTwinsBySourceIds }))
vi.mock('@/lib/repositories/index-ort', () => ({ indexOrtFuer: (lib: { id: string }) => ({ libraryId: lib.id, sammlung: 'vektoren' }) }))
vi.mock('@/lib/media/create-media-store', () => ({ createWebsiteMediaStore: () => stub.website, createMediaStore: stub.createMediaStore }))

import { gleicheMedienAb } from '@/lib/library/medien-bestand'
import type { Library } from '@/types/library'
import { speicherDouble, type SpeicherDouble } from '../speicher-double'

const AZ = 'https://konto.blob.core.windows.net/c'
const library = { id: 'lib-a', config: { publicPublishing: { logoUrl: `${AZ}/lib-a/website/images/logo.png` } } } as unknown as Library

function twin(markdown: string) {
  return {
    sourceId: 'q1', sourceName: 'buch.md', parentId: 'eltern',
    artifacts: { transformation: { 'buch-de': { de: { markdown, createdAt: 't', updatedAt: 't' } } } },
  }
}

let speicher: SpeicherDouble
let website: AblageDouble
let medien: AblageDouble

beforeEach(() => {
  vi.clearAllMocks()
  speicher = speicherDouble()
  website = ablageDouble('web')
  medien = ablageDouble('med')
  stub.website = website
  stub.medien = medien
  stub.createMediaStore.mockImplementation(() => medien)
  stub.listeIndexDokumente.mockResolvedValue({
    dokumente: [{ fileId: 'q1', fileName: 'buch.md', upsertedAt: null, vorlage: 'buch-de', sprache: 'de', publication: null }], weiterAb: null,
  })
  stub.getShadowTwinsBySourceIds.mockResolvedValue(new Map([['q1', twin(
    `---\ncoverImageUrl: ${AZ}/lib-a/books/buch/h1.png\nfremd: ${AZ}/lib-b/books/x/h.png\n---\n![a](${AZ}/lib-a/website/images/titel.jpg)\n![b](${AZ}/lib-a/books/buch/weg.png)`,
  )]]))
  website.inhalt.set('lib-a/website/images/logo.png', { buffer: Buffer.from('logo'), contentType: 'image/png' })
  website.inhalt.set('lib-a/website/images/titel.jpg', { buffer: Buffer.from('titel'), contentType: 'image/jpeg' })
  medien.inhalt.set('lib-a/books/buch/h1.png', { buffer: Buffer.from('h1'), contentType: 'image/png' })
})

const lauf = (schreiben: boolean, extra: { fileIds?: string[] } = {}) =>
  gleicheMedienAb({ library, provider: speicher, schreiben, anzahl: 25, ...extra })

describe('gleicheMedienAb', () => {
  it('prueft Einstellungen und Dokumente, ohne zu schreiben', async () => {
    const { zeilen, zaehler } = await lauf(false)
    expect(zeilen[0]).toMatchObject({ fileId: null, stand: 'fehlt', verweise: 1, fehlt: ['website/images/logo.png'] })
    expect(zeilen[1]).toMatchObject({
      fileId: 'q1', stand: 'medium-fehlt', verweise: 3,
      fehlt: ['books/buch/h1.png', 'website/images/titel.jpg'], mediumFehlt: ['books/buch/weg.png'],
      fremd: [`${AZ}/lib-b/books/x/h.png`],
    })
    expect(zaehler).toMatchObject({ fehlt: 1, 'medium-fehlt': 1 })
    expect(speicher.schreibzugriffe).toBe(0)
    // Wie der Ingest: die Ablage aus den Einstellungen der Library (eigene Ablage moeglich)
    expect(stub.createMediaStore).toHaveBeenCalledWith(library.config)
  })

  it('legt fehlende Kopien ab; danach aktuell, was es gibt', async () => {
    const erster = await lauf(true)
    expect(erster.abgelegt).toBe(3)
    expect(speicher.text('.knowledgescout/medien/website/images/logo.png')).toBe('logo')
    expect(speicher.text('.knowledgescout/medien/books/buch/h1.png')).toBe('h1')
    const zweiter = await lauf(false)
    expect(zweiter.zeilen[0]).toMatchObject({ stand: 'aktuell' })
    expect(zweiter.zeilen[1]).toMatchObject({ stand: 'medium-fehlt', mediumFehlt: ['books/buch/weg.png'] })
    expect(zweiter.zeilen[1].fehlt).toBeUndefined()
  })

  it('Nachzug einzelner Dokumente laesst die Einstellungen aus', async () => {
    const { zeilen } = await lauf(false, { fileIds: ['q1'] })
    expect(zeilen.map((z) => z.fileId)).toEqual(['q1'])
  })
})
