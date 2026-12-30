/** Feldpflege: erst die Quelldatei mit Versionsschutz, dann Twin, dann Galerie. */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { StorageVersionConflictError } from '@/lib/storage/types'
import type { Library } from '@/types/library'

const h = vi.hoisted(() => ({
  text: '', schritte: [] as string[], provider: {} as Record<string, unknown>, meta: vi.fn(), twins: vi.fn(),
  abgleich: vi.fn(), upsert: vi.fn(), patchMeta: vi.fn(), patchChunks: vi.fn(),
}))
vi.mock('@/lib/storage/server-provider', () => ({ getServerProvider: async () => h.provider }))
vi.mock('@/lib/repositories/index-ort', () => ({ indexOrtFuer: () => ({ libraryId: 'lib', sammlung: 's' }) }))
vi.mock('@/lib/repositories/vector-repo', () => ({ getMetaByFileId: h.meta, aggregateFacets: async () => ({ standort: [{ value: 'Lager Nord', count: 2 }] }) }))
vi.mock('@/lib/repositories/shadow-twin-repo', () => ({ getShadowTwinsBySourceIds: h.twins, readTranscriptRecord: () => null }))
vi.mock('@/lib/repositories/doc-meta-felder', () => ({ patchMetaDokumentFelder: h.patchMeta, patchChunkFelder: h.patchChunks }))
vi.mock('@/lib/external-jobs/eins-zu-eins-kopie', () => ({ gleicheEinsZuEinsKopieAb: h.abgleich, istEinsZuEinsKopie: (n: string) => n === 'markdown-page' }))
vi.mock('@/lib/shadow-twin/store/shadow-twin-service', () => ({ ShadowTwinService: class { upsertMarkdown = h.upsert } }))
vi.mock('@/lib/storage/shadow-twin', () => ({ ensureShadowTwinFolder: async () => ({ id: 'ordner' }) }))

import { lesePflegeFelder, speicherePflegeFelder } from '@/lib/feldpflege/speichern'

const library = { id: 'lib', label: 'L', type: 'local', config: { chat: { gallery: { facets: [
  { metaKey: 'status', label: 'Status', type: 'string', pflege: 'auswahl', werte: [{ wert: 'frei', label: 'frei' }, { wert: 'weg', label: 'weg' }] },
  { metaKey: 'standort', label: 'Standort', type: 'string', pflege: 'auswahl-und-neu' },
  { metaKey: 'modell', label: 'Modell', type: 'string' },
] } } } } as unknown as Library
const DATEI = '---\ntitle: Gerät 1\nstatus: frei\n# Notiz\nstandort: Lager Nord\n---\n\n# Text\nstatus: bleibt\n'
const twin = (templateName: string, markdown = DATEI) => new Map([['f1', { sourceId: 'f1', sourceName: 'S.md', parentId: 'p', artifacts: { transformation: { [templateName]: { de: { markdown, updatedAt: '1' } } } } }]])
const speichere = (felder: Record<string, { bisher: string; neu: string }>) => speicherePflegeFelder(library, 'f1', felder, 'owner@example.org')
let name = 'S.md'

beforeEach(() => {
  vi.clearAllMocks()
  h.text = DATEI; h.schritte = []; name = 'S.md'
  h.meta.mockResolvedValue({ docMetaJson: {} })
  h.twins.mockResolvedValue(twin('markdown-page'))
  h.abgleich.mockImplementation(async () => { h.schritte.push('twin') })
  h.upsert.mockImplementation(async () => { h.schritte.push('twin') })
  h.patchMeta.mockImplementation(async () => { h.schritte.push('galerie'); return true })
  h.patchChunks.mockResolvedValue(3)
  h.provider = {
    name: 'P',
    getItemById: async () => ({ id: 'f1', type: 'file', parentId: 'p', metadata: { name, version: 'v1' } }),
    getBinary: async () => ({ blob: new Blob([h.text]) }),
    updateFile: vi.fn(async (id: string, blob: Blob) => { h.text = await blob.text(); h.schritte.push('datei'); return { id, version: 'v2' } }),
  }
})

describe('speicherePflegeFelder', () => {
  it('ändert nur die Zeile in der Datei, dann Twin, dann Galerie mit Filterfeld', async () => {
    const ergebnis = await speichere({ status: { bisher: 'frei', neu: 'weg' } })
    expect(h.text).toBe(DATEI.replace('status: frei', 'status: weg'))
    expect(h.schritte).toEqual(['datei', 'twin', 'galerie'])
    expect(h.provider.updateFile).toHaveBeenCalledWith('f1', expect.anything(), { ifVersion: 'v1' })
    expect(h.patchMeta).toHaveBeenCalledWith(expect.anything(), 'f1', { status: 'weg' }, ['status'])
    expect(ergebnis).toEqual({ felder: [{ key: 'status', vorher: 'frei', nachher: 'weg' }], datei: 'geschrieben', twin: 'aktualisiert', abschnitte: 3 })
  })

  it('Vorlage: Feld fehlt in der Datei, gilt aus der Transformation und wird an beiden Stellen gesetzt', async () => {
    h.text = '---\ntitle: Gerät 1\n---\nText'
    h.twins.mockResolvedValue(twin('steckbrief'))
    await speichere({ status: { bisher: 'frei', neu: 'weg' } })
    expect(h.text).toContain('status: weg')
    expect(h.upsert).toHaveBeenCalledWith(expect.objectContaining({ templateName: 'steckbrief', shadowTwinFolderId: 'ordner', markdown: DATEI.replace('status: frei', 'status: weg') }))
  })

  it.each([
    ['anderer Stand', { status: { bisher: 'weg', neu: '' } }, 'konflikt'],
    ['nicht freigegeben', { modell: { bisher: '', neu: 'x' } }, 'ungueltig'],
    ['nicht in der Auswahl', { status: { bisher: 'frei', neu: 'kaputt' } }, 'ungueltig'],
  ])('%s: nichts geschrieben', async (_n, felder, code) => {
    await expect(speichere(felder)).rejects.toMatchObject({ code })
    expect(h.schritte).toEqual([])
  })

  it('Datei gleichzeitig geändert: Konflikt, Galerie bleibt', async () => {
    h.provider.updateFile = async () => { throw new StorageVersionConflictError('x', 'v1', 'v9', 'P') }
    await expect(speichere({ status: { bisher: 'frei', neu: 'weg' } })).rejects.toMatchObject({ code: 'konflikt', status: 409 })
    expect(h.schritte).toEqual([])
  })

  it('Galerie scheitert: klarer Fehler; noch einmal speichern holt sie nach, ohne die Datei neu zu schreiben', async () => {
    h.patchMeta.mockRejectedValueOnce(new Error('db'))
    const aenderung = { status: { bisher: 'frei', neu: 'weg' } }
    await expect(speichere(aenderung)).rejects.toMatchObject({ code: 'galerie_offen' })
    expect(await speichere(aenderung)).toMatchObject({ datei: 'unveraendert' })
    expect(h.schritte).toEqual(['datei', 'twin', 'twin', 'galerie'])
  })

  it.each([
    ['keine Textdatei', () => { name = 'S.pdf' }, 'nur_lesen'],
    ['ohne Dateikopf', () => { h.text = '# Nur Text' }, 'nur_lesen'],
    ['nicht in der Galerie', () => { h.meta.mockResolvedValue(null) }, 'nicht_gefunden'],
    ['Datei weg', () => { h.provider.getItemById = async () => { throw Object.assign(new Error('weg'), { status: 404 }) } }, 'nicht_gefunden'],
  ])('%s', async (_n, vorbereiten, code) => {
    vorbereiten()
    await expect(speichere({ status: { bisher: 'frei', neu: 'weg' } })).rejects.toMatchObject({ code })
    expect(h.schritte).toEqual([])
  })
})

it('lesePflegeFelder: Werte aus der Datei mit Auswahllisten', async () => {
  expect(await lesePflegeFelder(library, 'f1', 'owner@example.org')).toEqual([
    { key: 'status', label: 'Status', wert: 'frei', aenderbar: true, neueWerteErlaubt: false, optionen: [{ wert: 'frei', label: 'frei' }, { wert: 'weg', label: 'weg' }] },
    { key: 'standort', label: 'Standort', wert: 'Lager Nord', aenderbar: true, neueWerteErlaubt: true, optionen: [{ wert: 'Lager Nord', label: 'Lager Nord' }] },
  ])
})
