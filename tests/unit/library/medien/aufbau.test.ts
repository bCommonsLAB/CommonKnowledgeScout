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
import type { ShadowTwinDocument } from '@/lib/repositories/shadow-twin-repo'
import type { Library } from '@/types/library'
import { speicherDouble, type SpeicherDouble } from '../speicher-double'

const ORT = { libraryId: 'lib-1', sammlung: 'vektoren' }

const AZ = 'https://konto.blob.core.windows.net/c'
const library = { id: 'neu', config: { publicPublishing: { logoUrl: `${AZ}/alt/website/images/logo.png`, hintergrund: `${AZ}/alt/website/images/fehlt.png` } } } as unknown as Library

const keineTwins = async (): Promise<ShadowTwinDocument[]> => []

/** Twin mit Transkript; `buch` ist die bereinigte Kennung der Quelle `Buch`. */
function twin(sourceId: string, freigabe?: string): ShadowTwinDocument {
  const frontmatter = freigabe === undefined ? { type: 'transcript' } : { freigabe }
  return {
    libraryId: 'neu', sourceId, sourceName: `${sourceId}.pdf`, parentId: 'root', userEmail: 'o@x',
    artifacts: { transcript: { markdown: 'Text', frontmatter, createdAt: 'x', updatedAt: 'x' } }, createdAt: 'x', updatedAt: 'x',
  }
}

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
    const { ergebnis } = await baueMedienAuf({ library, userEmail: 'o@x', provider: speicher, schreiben: false, ladeTwins: keineTwins })
    expect(ergebnis.zaehler).toMatchObject({ hochzuladen: 2, hochgeladen: 0 })
    expect(ergebnis.einstellungen).toMatchObject({ umgeschrieben: 1, ohneKopie: [`${AZ}/alt/website/images/fehlt.png`] })
    expect(website.inhalt.size + medien.inhalt.size).toBe(0)
    expect(stub.updateLibrary).not.toHaveBeenCalled()
  })

  it('schreibt: laedt unter der eigenen Library hoch, schreibt Einstellungen um und zieht library.json nach', async () => {
    const { ergebnis, library: neu } = await baueMedienAuf({ library, userEmail: 'o@x', provider: speicher, schreiben: true, ladeTwins: keineTwins })
    expect(ergebnis.zaehler).toMatchObject({ hochgeladen: 2 })
    expect([...website.inhalt.keys()]).toEqual(['neu/website/images/logo.png'])
    expect([...medien.inhalt.keys()]).toEqual(['neu/books/buch/h1.png'])
    expect((neu.config as { publicPublishing: { logoUrl: string } }).publicPublishing.logoUrl).toBe('https://web/neu/website/images/logo.png')
    expect(ergebnis.einstellungen.libraryDatei).toMatchObject({ geschrieben: true })
    const nochmal = await baueMedienAuf({ library: neu, userEmail: 'o@x', provider: speicher, schreiben: true, ladeTwins: keineTwins })
    expect(nochmal.ergebnis.zaehler).toMatchObject({ vorhanden: 2, hochgeladen: 0 })
    // Kein Twin zur Quelle `buch` bekannt: geladen, aber sichtbar gezaehlt.
    expect(ergebnis.ohneBekannteFreigabe).toBe(1)
  })

  it('Kopie einer internen Datei (E16, F2): bleibt im Ordner, nichts in der Medienablage', async () => {
    const ladeTwins = vi.fn(async () => [twin('Buch', 'intern')])
    const { ergebnis } = await baueMedienAuf({ library, userEmail: 'o@x', provider: speicher, schreiben: true, ladeTwins })
    expect(ergebnis.zeilen.find((z) => z.pfad === 'books/buch/h1.png')).toMatchObject({ stand: 'nicht-freigegeben' })
    expect(ergebnis.zaehler).toMatchObject({ hochgeladen: 1, 'nicht-freigegeben': 1 })
    expect([...medien.inhalt.keys()]).toEqual([])
    expect([...website.inhalt.keys()]).toEqual(['neu/website/images/logo.png'])
    expect(ergebnis.ohneBekannteFreigabe).toBe(0)
  })

  it('oeffentliche Datei und Bestandsregel: Kopie wird hochgeladen', async () => {
    for (const wert of ['oeffentlich', undefined]) {
      medien.inhalt.clear()
      const { ergebnis } = await baueMedienAuf({ library, userEmail: 'o@x', provider: speicher, schreiben: true, ladeTwins: async () => [twin('buch', wert)] })
      expect(ergebnis.zeilen.find((z) => z.pfad === 'books/buch/h1.png')).toMatchObject({ stand: 'hochgeladen' })
      expect([...medien.inhalt.keys()]).toEqual(['neu/books/buch/h1.png'])
    }
  })

  it('teilen sich zwei Quellen die bereinigte Kennung, gilt die strengere Freigabe', async () => {
    const ladeTwins = async () => [twin('buch', 'oeffentlich'), twin('BUCH', 'intern')]
    const { ergebnis } = await baueMedienAuf({ library, userEmail: 'o@x', provider: speicher, schreiben: false, ladeTwins })
    expect(ergebnis.zaehler).toMatchObject({ 'nicht-freigegeben': 1, hochzuladen: 1 })
  })

  it('unlesbare Freigabe: Zeile mit Fehler, nicht hochgeladen', async () => {
    const { ergebnis } = await baueMedienAuf({ library, userEmail: 'o@x', provider: speicher, schreiben: true, ladeTwins: async () => [twin('buch', 'geheim')] })
    expect(ergebnis.zeilen.find((z) => z.pfad === 'books/buch/h1.png')).toMatchObject({ stand: 'fehler' })
    expect([...medien.inhalt.keys()]).toEqual([])
  })

  it('nur Website-Bilder: Twins werden gar nicht geladen', async () => {
    speicher = speicherDouble()
    speicher.lege('.knowledgescout/medien/website/images/logo.png', 'logo')
    const ladeTwins = vi.fn(keineTwins)
    await baueMedienAuf({ library, userEmail: 'o@x', provider: speicher, schreiben: false, ladeTwins })
    expect(ladeTwins).not.toHaveBeenCalled()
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
