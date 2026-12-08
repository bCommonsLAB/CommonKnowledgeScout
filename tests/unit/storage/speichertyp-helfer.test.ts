/**
 * Welle H3b, Baustein 1: Speichertyp „Dateien bei den Helfern“ (`helfer`).
 * Im Browser derselbe HTTP-Proxy wie bei `local`; auf dem Server ruft die
 * Fabrik den Treiber `helfer`, der an der Web-Instanz laut wirft. Die
 * Einstellungen pruefen den Typ auf dem Server: unbekannt und `inbox` nein,
 * `helfer` nur an einer Instanz mit mehreren Nutzern.
 */
import { afterEach, describe, expect, it } from 'vitest'
import { StorageFactory, type ServerStorageDrivers } from '@/lib/storage/storage-factory'
import { grundGegenSpeichertyp, isSupportedLibraryType } from '@/lib/storage/supported-types'
import type { StorageProvider } from '@/lib/storage/types'

interface FactoryInternals { providers: Map<string, unknown>; libraries: unknown[]; serverDrivers: unknown }

function zuruecksetzen(): void {
  const f = StorageFactory.getInstance() as unknown as FactoryInternals
  f.providers.clear()
  f.libraries = []
  f.serverDrivers = null
}

afterEach(zuruecksetzen)

const HELFER = { id: 'buero', label: 'Büro', type: 'helfer' as const, path: 'vom-steckbrief', isEnabled: true, config: {} }

describe('Fabrik', () => {
  it('im Browser: HTTP-Proxy der Datei-Route', async () => {
    zuruecksetzen()
    const factory = StorageFactory.getInstance()
    factory.setLibraries([HELFER])
    expect((await factory.getProvider('buero')).name).toBe('Local Filesystem')
  })

  it('auf dem Server: Treiber `helfer`, sein Fehler kommt laut durch', async () => {
    zuruecksetzen()
    const factory = StorageFactory.getInstance()
    const fehler = async (): Promise<StorageProvider> => { throw new Error('liest sie nicht selbst') }
    factory.setServerDrivers({ helfer: fehler } as unknown as ServerStorageDrivers)
    factory.setLibraries([HELFER])
    await expect(factory.getProvider('buero')).rejects.toThrow(/liest sie nicht selbst/)
  })
})

describe('Speichertyp in den Einstellungen', () => {
  it('bekannte Typen; helfer nur mit mehreren Nutzern; inbox und Unbekanntes nein', () => {
    expect(isSupportedLibraryType('helfer')).toBe(true)
    expect(grundGegenSpeichertyp('local', false)).toBeNull()
    expect(grundGegenSpeichertyp('helfer', true)).toBeNull()
    expect(grundGegenSpeichertyp('helfer', false)).toMatch(/nur an einer Web-Instanz/)
    expect(grundGegenSpeichertyp('inbox', true)).toMatch(/intern/)
    expect(grundGegenSpeichertyp('gdrive', true)).toMatch(/Unbekannter Speichertyp/)
    expect(grundGegenSpeichertyp(undefined, true)).toMatch(/Unbekannter Speichertyp/)
  })
})
