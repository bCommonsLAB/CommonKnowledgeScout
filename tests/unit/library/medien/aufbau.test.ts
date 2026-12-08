/**
 * Aufbau aus dem Ordner: Medien in die eigene Ablage, Adressen in Einstellungen und Meta-Dokument umschreiben.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ablageDouble, type AblageDouble } from './ablage-double'

const stub = vi.hoisted(() => ({
  website: null as unknown, medien: null as unknown, getMetaByFileId: vi.fn(), setzeMetaFelder: vi.fn(),
  updateLibrary: vi.fn(), getLibrary: vi.fn(), libraryDateiNachSpeichern: vi.fn(),
}))
vi.mock('@/lib/media/create-media-store', () => ({ createWebsiteMediaStore: () => stub.website, createMediaStore: () => stub.medien }))
vi.mock('@/lib/repositories/vector-repo', () => ({ getMetaByFileId: stub.getMetaByFileId }))
vi.mock('@/lib/repositories/index-dokumente-repo', () => ({ setzeMetaFelder: stub.setzeMetaFelder }))
vi.mock('@/lib/services/library-service', () => ({ LibraryService: { getInstance: () => ({ updateLibrary: stub.updateLibrary, getLibrary: stub.getLibrary }) } }))
vi.mock('@/lib/library/library-datei-nachziehen', () => ({ libraryDateiNachSpeichern: stub.libraryDateiNachSpeichern }))

import { erstelleUmschreiber, setzeMedienAdressen } from '@/lib/library/aufbau-medien'
import { baueMedienAuf } from '@/lib/library/aufbau-medien-schritt'
import { listeMedienImOrdner } from '@/lib/library/medien/ordner'
import type { Library } from '@/types/library'
import { speicherDouble, type SpeicherDouble } from '../speicher-double'

const ORT = { libraryId: 'lib-1', sammlung: 'vektoren' }

const AZ = 'https://konto.blob.core.windows.net/c'
const library = { id: 'neu', config: { publicPublishing: { logoUrl: `${AZ}/alt/website/images/logo.png`, hintergrund: `${AZ}/alt/website/images/fehlt.png` } } } as unknown as Library

let speicher: SpeicherDouble
let website: AblageDouble
let medien: AblageDouble

beforeEach(() => {
  vi.clearAllMocks()
  speicher = speicherDouble()
  speicher.lege('.knowledgescout/medien/website/images/logo.png', 'logo')
  speicher.lege('.knowledgescout/medien/books/buch/h1.png', 'h1')
  website = ablageDouble('web')
  medien = ablageDouble('med')
  stub.website = website
  stub.medien = medien
  stub.updateLibrary.mockResolvedValue(true)
  stub.getLibrary.mockImplementation(async () => ({ ...library, config: stub.updateLibrary.mock.calls[0][1].config }))
  stub.libraryDateiNachSpeichern.mockResolvedValue({ geschrieben: true, aktion: 'aktualisiert', pfad: '.knowledgescout/library.json' })
  stub.setzeMetaFelder.mockResolvedValue(true)
})

describe('baueMedienAuf', () => {
  it('prueft: zeigt, was hochzuladen und umzuschreiben waere, ohne zu schreiben', async () => {
    const { ergebnis } = await baueMedienAuf({ library, userEmail: 'o@x', provider: speicher, schreiben: false })
    expect(ergebnis.zaehler).toMatchObject({ hochzuladen: 2, hochgeladen: 0 })
    expect(ergebnis.einstellungen).toMatchObject({ umgeschrieben: 1, ohneKopie: [`${AZ}/alt/website/images/fehlt.png`] })
    expect(website.inhalt.size + medien.inhalt.size).toBe(0)
    expect(stub.updateLibrary).not.toHaveBeenCalled()
  })

  it('schreibt: laedt unter der eigenen Library hoch, schreibt Einstellungen um und zieht library.json nach', async () => {
    const { ergebnis, library: neu } = await baueMedienAuf({ library, userEmail: 'o@x', provider: speicher, schreiben: true })
    expect(ergebnis.zaehler).toMatchObject({ hochgeladen: 2 })
    expect([...website.inhalt.keys()]).toEqual(['neu/website/images/logo.png'])
    expect([...medien.inhalt.keys()]).toEqual(['neu/books/buch/h1.png'])
    expect((neu.config as { publicPublishing: { logoUrl: string } }).publicPublishing.logoUrl).toBe('https://web/neu/website/images/logo.png')
    expect(ergebnis.einstellungen.libraryDatei).toMatchObject({ geschrieben: true })
    const nochmal = await baueMedienAuf({ library: neu, userEmail: 'o@x', provider: speicher, schreiben: true })
    expect(nochmal.ergebnis.zaehler).toMatchObject({ vorhanden: 2, hochgeladen: 0 })
  })
})

describe('setzeMedienAdressen', () => {
  it('schreibt Adressen im Meta-Dokument um, nur geaenderte Felder', async () => {
    website.inhalt.set('neu/website/images/logo.png', { buffer: Buffer.from('l'), contentType: 'image/png' })
    stub.getMetaByFileId.mockResolvedValue({
      _id: 'q1-meta', kind: 'meta', fileId: 'q1', title: 'T', coverImageUrl: `${AZ}/alt/books/buch/h1.png`,
      docMetaJson: { markdown: `![l](${AZ}/alt/website/images/logo.png) ![x](${AZ}/alt/books/andere/h.png)` },
    })
    const umschreiber = erstelleUmschreiber({ id: 'neu', config: {} }, await listeMedienImOrdner(speicher))
    const ergebnis = await setzeMedienAdressen(ORT, 'q1', umschreiber)
    expect(ergebnis).toEqual({ umgeschrieben: 1, ohneKopie: [`${AZ}/alt/books/andere/h.png`], nichtHochgeladen: ['books/buch/h1.png'] })
    expect(stub.setzeMetaFelder).toHaveBeenCalledWith(ORT, 'q1', {
      docMetaJson: { markdown: `![l](https://web/neu/website/images/logo.png) ![x](${AZ}/alt/books/andere/h.png)` },
    })
  })

  it('setzt nichts, wenn nichts umzuschreiben ist', async () => {
    stub.getMetaByFileId.mockResolvedValue({ _id: 'q1-meta', kind: 'meta', fileId: 'q1', title: 'T' })
    expect(await setzeMedienAdressen(ORT, 'q1', erstelleUmschreiber({ id: 'neu', config: {} }, new Map()))).toEqual({ umgeschrieben: 0 })
    expect(stub.setzeMetaFelder).not.toHaveBeenCalled()
  })
})
