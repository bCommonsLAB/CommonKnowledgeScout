/**
 * Uebersetzungs-Dateien aus dem Index: Abgleich mit dem Twin-Ordner (pruefen und schreiben),
 * und der Aufbau-Teil (Datei lesen, an den Index-Eintrag setzen).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const repo = vi.hoisted(() => ({
  listeIndexDokumente: vi.fn(), ladeIndexUebersetzungen: vi.fn(), getShadowTwinsBySourceIds: vi.fn(), patchDocMetaJson: vi.fn(),
}))
vi.mock('@/lib/repositories/index-dokumente-repo', () => ({
  listeIndexDokumente: repo.listeIndexDokumente, ladeIndexUebersetzungen: repo.ladeIndexUebersetzungen,
}))
vi.mock('@/lib/repositories/shadow-twin-repo', () => ({ getShadowTwinsBySourceIds: repo.getShadowTwinsBySourceIds }))
vi.mock('@/lib/repositories/index-ort', () => ({ indexOrtFuer: (lib: { id: string }) => ({ libraryId: lib.id, sammlung: 'vektoren' }) }))
vi.mock('@/lib/repositories/doc-translation-overrides-repo', () => ({ patchDocMetaJson: repo.patchDocMetaJson }))
vi.mock('@/lib/storage/shadow-twin', () => ({ findShadowTwinFolder: vi.fn(async () => null) }))

import { setzeUebersetzungen, uebersetzungenImOrdner } from '@/lib/library/aufbau-uebersetzungen'
import { gleicheUebersetzungenAb } from '@/lib/library/uebersetzungen-bestand'
import { UEBERSETZUNGEN_DATEI_NAME, leseUebersetzungenDatei } from '@/lib/library/uebersetzungen/format'
import type { ShadowTwinDocument } from '@/lib/repositories/shadow-twin-repo'
import type { Library } from '@/types/library'
import { speicherDouble, type SpeicherDouble } from '../speicher-double'

const ORT = { libraryId: 'lib-1', sammlung: 'vektoren' }

const library = { id: 'lib-1', config: {} } as unknown as Library
const UEBERSETZT = { translations: { gallery: { en: { title: 'Talk' } } }, translationStatus: { en: 'done' } }

function twinDoc(ordnerId: string): ShadowTwinDocument {
  return {
    libraryId: 'lib-1', sourceId: 'q1', sourceName: 'vortrag.pdf', parentId: 'eltern', userEmail: 'owner@example.org',
    artifacts: { transformation: { 'session-de': { de: { markdown: 'Text', createdAt: 't', updatedAt: 't' } } } },
    filesystemSync: { enabled: true, shadowTwinFolderId: ordnerId },
    createdAt: 't', updatedAt: 't',
  } as unknown as ShadowTwinDocument
}

let speicher: SpeicherDouble
let ordnerId: string

beforeEach(async () => {
  vi.clearAllMocks()
  speicher = speicherDouble()
  ordnerId = (await speicher.createFolder('root', '_vortrag.pdf')).id
  repo.listeIndexDokumente.mockResolvedValue({
    dokumente: [{ fileId: 'q1', fileName: 'vortrag.pdf', upsertedAt: null, vorlage: 'session-de', sprache: 'de', publication: null }],
    weiterAb: null,
  })
  repo.getShadowTwinsBySourceIds.mockResolvedValue(new Map([['q1', twinDoc(ordnerId)]]))
  repo.patchDocMetaJson.mockResolvedValue(true)
})

const lauf = (schreiben: boolean) => gleicheUebersetzungenAb({ library, provider: speicher, schreiben, anzahl: 25 })
const dateiText = () => speicher.text(`_vortrag.pdf/${UEBERSETZUNGEN_DATEI_NAME}`)

describe('gleicheUebersetzungenAb', () => {
  it('keine: weder Datenbank noch Datei', async () => {
    repo.ladeIndexUebersetzungen.mockResolvedValue({})
    expect((await lauf(true)).zeilen[0]).toMatchObject({ stand: 'keine' })
    expect(speicher.schreibzugriffe).toBe(1)
  })

  it('fehlt → schreibt die Datei; danach aktuell', async () => {
    repo.ladeIndexUebersetzungen.mockResolvedValue(UEBERSETZT)
    expect((await lauf(false)).zeilen[0]).toMatchObject({ stand: 'fehlt', sprachen: ['en'] })
    expect(dateiText()).toBeNull()
    expect((await lauf(true)).zeilen[0]).toMatchObject({ stand: 'fehlt', aktion: 'geschrieben' })
    const datei = leseUebersetzungenDatei(dateiText() ?? '')
    expect(datei.twin).toEqual({ art: 'transformation', vorlage: 'session-de', sprache: 'de' })
    expect(datei.sprachen.en).toEqual({ status: 'done', galerie: { title: 'Talk' } })
    expect((await lauf(false)).zeilen[0]).toMatchObject({ stand: 'aktuell' })
  })

  it('abweichend → ersetzt; unlesbare Datei nennt den Grund', async () => {
    speicher.lege(`_vortrag.pdf/${UEBERSETZUNGEN_DATEI_NAME}`, '{ kaputt')
    repo.ladeIndexUebersetzungen.mockResolvedValue(UEBERSETZT)
    const zeile = (await lauf(true)).zeilen[0]
    expect(zeile).toMatchObject({ stand: 'abweichend', aktion: 'ersetzt' })
    expect(zeile.grund).toMatch(/nicht lesbar/)
    expect(leseUebersetzungenDatei(dateiText() ?? '').sprachen.en.status).toBe('done')
  })

  it('nur-datei: loescht nichts', async () => {
    speicher.lege(`_vortrag.pdf/${UEBERSETZUNGEN_DATEI_NAME}`, '{}')
    repo.ladeIndexUebersetzungen.mockResolvedValue({})
    const vorher = speicher.schreibzugriffe
    expect((await lauf(true)).zeilen[0]).toMatchObject({ stand: 'nur-datei' })
    expect(speicher.schreibzugriffe).toBe(vorher)
  })

  it('ohne Twin-Ordner: nicht-zuordenbar', async () => {
    repo.getShadowTwinsBySourceIds.mockResolvedValue(new Map([['q1', { ...twinDoc(ordnerId), filesystemSync: { enabled: true, shadowTwinFolderId: null } }]]))
    repo.ladeIndexUebersetzungen.mockResolvedValue(UEBERSETZT)
    expect((await lauf(true)).zeilen[0]).toMatchObject({ stand: 'nicht-zuordenbar' })
  })
})

describe('Aufbau: uebersetzungenImOrdner und setzeUebersetzungen', () => {
  const twin = { vorlage: 'session-de', sprache: 'de' }
  const inhalt = () => speicher.listItemsById(ordnerId)

  it('liest die Datei und setzt sie an den Index-Eintrag', async () => {
    repo.ladeIndexUebersetzungen.mockResolvedValue(UEBERSETZT)
    await lauf(true)
    const imOrdner = await uebersetzungenImOrdner({ inhalt: await inhalt(), provider: speicher, twin })
    expect(imOrdner.stand).toBe('vorhanden')
    expect(await setzeUebersetzungen(ORT, 'q1', imOrdner)).toEqual({ stand: 'uebernommen', sprachen: ['en'] })
    const patch = repo.patchDocMetaJson.mock.calls[0][2]
    expect(patch.set).toEqual({ translations: UEBERSETZT.translations, translationStatus: UEBERSETZT.translationStatus })
  })

  it('keine Datei: entfernt, was der Eintrag fuehrte', async () => {
    const imOrdner = await uebersetzungenImOrdner({ inhalt: await inhalt(), provider: speicher, twin })
    expect(await setzeUebersetzungen(ORT, 'q1', imOrdner)).toEqual({ stand: 'keine-datei' })
    expect(repo.patchDocMetaJson.mock.calls[0][2].unset).toContain('translations')
  })

  it('Datei einer anderen Transformation wird nicht uebernommen', async () => {
    repo.ladeIndexUebersetzungen.mockResolvedValue(UEBERSETZT)
    await lauf(true)
    const imOrdner = await uebersetzungenImOrdner({ inhalt: await inhalt(), provider: speicher, twin: { vorlage: 'artikel-de', sprache: 'de' } })
    const zeile = await setzeUebersetzungen(ORT, 'q1', imOrdner)
    expect(zeile.stand).toBe('anderer-twin')
    expect(repo.patchDocMetaJson).not.toHaveBeenCalled()
  })
})
