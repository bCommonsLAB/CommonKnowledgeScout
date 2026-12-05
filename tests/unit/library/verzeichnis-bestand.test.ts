/**
 * ADR 0015, Stufe 1: eine Bedienstelle fuer Library-Datei, Vorlagen und Twins
 * im Verzeichnis. Speicher im Arbeitsspeicher, Datenbank und Sync-Engine gemockt.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Library } from '@/types/library'
import { speicherDouble, type SpeicherDouble } from './speicher-double'

const zustand = vi.hoisted(() => ({
  library: null as unknown,
  speicher: null as unknown,
  laeufe: [] as Array<Record<string, unknown>>,
  offen: 0,
}))

vi.mock('@/lib/services/library-service', () => ({
  LibraryService: {
    getInstance: () => ({
      getLibrary: vi.fn(async () => zustand.library),
      updateLibrary: vi.fn(async (_email: string, lib: unknown) => { zustand.library = lib; return true }),
    }),
  },
}))
vi.mock('@/lib/storage/server-provider', () => ({ getServerProvider: vi.fn(async () => zustand.speicher) }))
vi.mock('@/lib/repositories/template-repo', () => ({
  TemplateRepository: { findByLibraryId: vi.fn(async () => []) },
}))
vi.mock('@/lib/shadow-twin/sync-engine/run-library-sync', () => ({
  runLibrarySync: vi.fn(async (args: Record<string, unknown>) => {
    zustand.laeufe.push(args)
    const selected = zustand.offen > 0 ? { 'mirror-artifact-to-storage': zustand.offen } : {}
    if (args.mode === 'repair') zustand.offen = 0
    return { totalSources: 2, executed: {}, failed: {}, errors: 0, selected }
  }),
}))

import { pruefeAuftrag, pruefeVerzeichnis, schreibeVerzeichnis } from '@/lib/library/verzeichnis-bestand'

const ZIEL = { libraryId: 'lib-1', userEmail: 'owner@example.org' }
const lib = (persistToFilesystem?: boolean): Library => ({
  id: 'lib-1', label: 'Beispiel', isEnabled: true, transcription: 'shadowTwin', path: '/x', type: 'local',
  config: { shadowTwin: { mode: 'v2', ...(persistToFilesystem === undefined ? {} : { persistToFilesystem }) } },
} as unknown as Library)
const speicher = (): SpeicherDouble => zustand.speicher as SpeicherDouble

beforeEach(() => {
  zustand.library = lib()
  zustand.speicher = speicherDouble()
  zustand.laeufe = []
  zustand.offen = 0
})

describe('pruefeAuftrag', () => {
  it('weist einen leeren Auftrag ab', () => {
    expect(() => pruefeAuftrag({ ...ZIEL })).toThrow(/Nichts zu tun/)
  })
  it('laesst die Dokument-Auswahl nur mit einem Schritt am Index zu', () => {
    expect(() => pruefeAuftrag({ ...ZIEL, libraryDatei: true, anzahl: 5 })).toThrow(/nur zusammen mit embeddings, veroeffentlichung, uebersetzungen, medien oder altResteAufraeumen/)
    expect(() => pruefeAuftrag({ ...ZIEL, embeddings: true, ab: 'q1' })).not.toThrow()
    expect(() => pruefeAuftrag({ ...ZIEL, veroeffentlichung: true, fileIds: ['q1'] })).not.toThrow()
  })
  it('laesst Alt-Reste nur allein zu (eigene Seiten)', () => {
    expect(() => pruefeAuftrag({ ...ZIEL, altResteAufraeumen: true, ab: 'q1' })).not.toThrow()
    expect(() => pruefeAuftrag({ ...ZIEL, altResteAufraeumen: true, embeddings: true })).toThrow(/eigene Seiten/)
  })
  it('weist Vorlagen-Angaben ohne vorlagen ab', () => {
    expect(() => pruefeAuftrag({ ...ZIEL, libraryDatei: true, ueberschreiben: true })).toThrow(/nur zusammen mit vorlagen/)
    expect(() => pruefeAuftrag({ ...ZIEL, libraryDatei: true, vorlagenNamen: ['a'] })).toThrow(/nur zusammen mit vorlagen/)
  })
  it('weist einen Teilbaum ohne twins: exportieren ab', () => {
    expect(() => pruefeAuftrag({ ...ZIEL, twins: 'abschliessen', scope: { folderId: 'f' } })).toThrow(/Teilbaum/)
    expect(() => pruefeAuftrag({ ...ZIEL, twins: 'exportieren', scope: { folderId: 'f' } })).not.toThrow()
  })
})

describe('pruefeVerzeichnis', () => {
  it('meldet eine fehlende Library-Datei und ist dann nicht vollstaendig', async () => {
    const stand = await pruefeVerzeichnis(ZIEL)
    expect(stand.libraryDatei.stand).toBe('fehlt')
    expect(stand.vollstaendig).toBe(false)
    expect(stand.twins).toEqual({ exportOffen: false, pruefung: null })
    expect(speicher().schreibzugriffe).toBe(0)
    expect(zustand.laeufe).toHaveLength(0)
  })

  it('ist vollstaendig, wenn die Library-Datei aktuell ist und nichts offen bleibt', async () => {
    await schreibeVerzeichnis({ ...ZIEL, libraryDatei: true })
    const stand = await pruefeVerzeichnis(ZIEL)
    expect(stand.libraryDatei.stand).toBe('aktuell')
    expect(stand.vollstaendig).toBe(true)
  })

  it('zeigt den offenen Twin-Export und zaehlt mit twinsPruefen die Operationen', async () => {
    zustand.library = lib(false)
    zustand.offen = 4
    await schreibeVerzeichnis({ ...ZIEL, libraryDatei: true })
    const stand = await pruefeVerzeichnis({ ...ZIEL, twinsPruefen: true })
    expect(stand.twins.exportOffen).toBe(true)
    expect(stand.twins.pruefung?.offeneOperationen).toBe(4)
    expect(stand.vollstaendig).toBe(false)
    expect(zustand.laeufe.every((l) => l.mode === 'check')).toBe(true)
  })
})

describe('schreibeVerzeichnis', () => {
  it('schreibt die Library-Datei ohne Instanz-Angaben', async () => {
    const ergebnis = await schreibeVerzeichnis({ ...ZIEL, libraryDatei: true })
    expect(ergebnis.libraryDatei?.aktion).toBe('angelegt')
    const text = speicher().text('.knowledgescout/library.json')
    expect(text).toContain('"format": "knowledgescout.library"')
    expect(text).not.toContain('"path"')
  })

  it('Twin-Export ueber die ganze Library schliesst ab; die Library-Datei traegt den Stand danach', async () => {
    zustand.library = lib(false)
    zustand.offen = 3
    const ergebnis = await schreibeVerzeichnis({ ...ZIEL, twins: 'exportieren', libraryDatei: true })
    expect(ergebnis.twins?.schritt).toBe('exportieren')
    if (ergebnis.twins?.schritt !== 'exportieren') throw new Error('unerwartet')
    expect(ergebnis.twins.lauf.abschluss?.abgeschlossen).toBe(true)
    expect(speicher().text('.knowledgescout/library.json')).toContain('"persistToFilesystem": true')
    expect((await pruefeVerzeichnis(ZIEL)).vollstaendig).toBe(true)
  })

  it('ein Teilbaum schliesst nichts ab', async () => {
    zustand.library = lib(false)
    const ergebnis = await schreibeVerzeichnis({ ...ZIEL, twins: 'exportieren', scope: { folderId: 'ordner-1' } })
    if (ergebnis.twins?.schritt !== 'exportieren') throw new Error('unerwartet')
    expect(ergebnis.twins.lauf.abschluss).toBeNull()
    expect((await pruefeVerzeichnis(ZIEL)).twins.exportOffen).toBe(true)
  })

  it('abschliessen verweigert bei offenen Operationen', async () => {
    zustand.library = lib(false)
    zustand.offen = 2
    const ergebnis = await schreibeVerzeichnis({ ...ZIEL, twins: 'abschliessen' })
    if (ergebnis.twins?.schritt !== 'abschliessen') throw new Error('unerwartet')
    expect(ergebnis.twins.abschluss.abgeschlossen).toBe(false)
    expect((await pruefeVerzeichnis(ZIEL)).twins.exportOffen).toBe(true)
  })
})
