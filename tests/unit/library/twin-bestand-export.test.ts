/**
 * ADR 0015, Stufe 1: persistToFilesystem ist Pflicht; Bestand mit dem alten
 * Schalter `false` wird ueber die Sync-Engine (Preset export) ins Verzeichnis
 * geschrieben. Der Abschluss ist eine Pruefung, kein Vermerk.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Library } from '@/types/library'

const zustand = vi.hoisted(() => ({
  library: null as unknown,
  gespeichert: [] as unknown[],
  laeufe: [] as Array<Record<string, unknown>>,
  check: { selected: {} as Record<string, number>, errors: 0 },
}))

vi.mock('@/lib/services/library-service', () => ({
  LibraryService: {
    getInstance: () => ({
      getLibrary: vi.fn(async () => zustand.library),
      updateLibrary: vi.fn(async (_email: string, lib: unknown) => { zustand.gespeichert.push(lib); zustand.library = lib; return true }),
    }),
  },
}))
vi.mock('@/lib/shadow-twin/sync-engine/run-library-sync', () => ({
  runLibrarySync: vi.fn(async (args: Record<string, unknown>) => {
    zustand.laeufe.push(args)
    const basis = { totalSources: 3, executed: {}, failed: {}, errors: 0, selected: {} }
    return args.mode === 'check' ? { ...basis, ...zustand.check } : { ...basis, executed: { 'mirror-artifact-to-storage': 2 } }
  }),
}))
vi.mock('@/lib/library/library-datei-nachziehen', () => ({ libraryDateiNachSpeichern: vi.fn(async () => ({ geschrieben: true })) }))

import { exportiereTwinBestand, pruefeTwinBestand, schliesseTwinBestandAb } from '@/lib/library/twin-bestand-export'
import { getShadowTwinConfig, twinBestandExportOffen } from '@/lib/shadow-twin/shadow-twin-config'
import { isFilesystemBacked } from '@/lib/storage/library-capability'

const lib = (persistToFilesystem?: boolean): Library => ({
  id: 'lib-1', label: 'Beispiel', config: { shadowTwin: { mode: 'v2', ...(persistToFilesystem === undefined ? {} : { persistToFilesystem }) } },
} as unknown as Library)
const ARGS = { libraryId: 'lib-1', userEmail: 'owner@example.org' }

beforeEach(() => {
  zustand.library = lib(false)
  zustand.gespeichert = []
  zustand.laeufe = []
  zustand.check = { selected: {}, errors: 0 }
})

describe('persistToFilesystem ist Pflicht', () => {
  it('getShadowTwinConfig liefert true, auch wenn false gespeichert ist', () => {
    expect(getShadowTwinConfig(lib(false)).persistToFilesystem).toBe(true)
    expect(getShadowTwinConfig(lib()).persistToFilesystem).toBe(true)
  })

  it('das gespeicherte false markiert nur noch offenen Bestands-Export', () => {
    expect(twinBestandExportOffen(lib(false))).toBe(true)
    expect(twinBestandExportOffen(lib(true))).toBe(false)
    expect(twinBestandExportOffen(lib())).toBe(false)
    expect(isFilesystemBacked(lib(false))).toBe(false)
    expect(isFilesystemBacked(lib())).toBe(true)
  })
})

describe('Bestands-Export der Twins', () => {
  it('prueft frisch, mit Preset export, ueber die ganze Library', async () => {
    zustand.check = { selected: { 'mirror-artifact-to-storage': 4, 'mirror-image-to-storage': 1 }, errors: 0 }
    const stand = await pruefeTwinBestand(ARGS)
    expect(stand).toMatchObject({ exportOffen: true, offeneOperationen: 5, fehler: 0, quellen: 3 })
    expect(zustand.laeufe[0]).toMatchObject({ mode: 'check', preset: 'export', erzwingen: true })
    expect(zustand.gespeichert).toEqual([])
  })

  it('schliesst nicht ab, solange Operationen offen sind oder Quellen Fehler tragen', async () => {
    zustand.check = { selected: { 'mirror-artifact-to-storage': 1 }, errors: 0 }
    expect((await schliesseTwinBestandAb(ARGS)).abgeschlossen).toBe(false)
    zustand.check = { selected: {}, errors: 2 }
    const ergebnis = await schliesseTwinBestandAb(ARGS)
    expect(ergebnis).toMatchObject({ abgeschlossen: false })
    expect(zustand.gespeichert).toEqual([])
    expect(twinBestandExportOffen(zustand.library as Library)).toBe(true)
  })

  it('setzt den Schalter erst nach sauberer Pruefung auf true', async () => {
    const ergebnis = await schliesseTwinBestandAb(ARGS)
    expect(ergebnis).toMatchObject({ abgeschlossen: true, schalterGesetzt: true })
    expect(twinBestandExportOffen(zustand.library as Library)).toBe(false)
    expect((zustand.library as Library).config?.shadowTwin?.mode).toBe('v2')
  })

  it('Export ueber die ganze Library faehrt repair/export und versucht den Abschluss', async () => {
    const ergebnis = await exportiereTwinBestand(ARGS)
    expect(zustand.laeufe.map((l) => [l.mode, l.preset])).toEqual([['repair', 'export'], ['check', 'export']])
    expect(ergebnis.ausgefuehrt).toEqual({ 'mirror-artifact-to-storage': 2 })
    expect(ergebnis.abschluss).toMatchObject({ abgeschlossen: true })
  })

  it('ein Teilbaum schliesst nichts ab', async () => {
    const ergebnis = await exportiereTwinBestand({ ...ARGS, scope: { folderId: 'ordner-1' } })
    expect(ergebnis.abschluss).toBeNull()
    expect(zustand.gespeichert).toEqual([])
  })
})
