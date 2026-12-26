/**
 * Characterization Tests: StorageFactory.getProvider — Provider-Auswahl
 *
 * Welle 1, Schritt 3.
 *
 * Fixiert die in `.cursor/rules/storage-contracts.mdc` §2 + §4 verankerten
 * Vertraege:
 * - `library.type === 'local'` -> LocalStorageProvider (Display-Name "Local Filesystem")
 * - `library.type === 'onedrive'` -> OneDriveProvider (Display-Name "Microsoft OneDrive")
 * - `library.type === 'nextcloud'` (Client-Kontext) -> NextcloudClientProvider (Display-Name "Nextcloud (WebDAV)")
 * - Unbekannter Typ -> wirft mit `errorCode='UNSUPPORTED_LIBRARY_TYPE'` (kein silent fallback)
 * - Unbekannte libraryId -> wirft mit `errorCode='LIBRARY_NOT_FOUND'`
 * - Cache: zweiter Aufruf mit gleicher libraryId liefert dieselbe Instanz
 *
 * Wichtig: `StorageFactory` ist Singleton -> jeder Test setzt eine eigene
 * Library-Liste, damit kein Cross-Test-Bleed entsteht.
 */

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { StorageFactory } from '@/lib/storage/storage-factory'
import { serverStorageDrivers } from '@/lib/storage/storage-factory-server'
import type { ClientLibrary, StorageProviderType } from '@/types/library'

function makeLibrary(id: string, type: StorageProviderType, overrides: Partial<ClientLibrary> = {}): ClientLibrary {
  return {
    id,
    label: `Library ${id}`,
    type,
    path: '',
    isEnabled: true,
    config: {},
    ...overrides,
  }
}

interface FactoryInternals {
  providers: Map<string, unknown>
  libraries: ClientLibrary[]
  serverDrivers: unknown
  userEmail: string | null
  apiBaseUrl: string | null
}

function resetSingleton(): void {
  const factory = StorageFactory.getInstance() as unknown as FactoryInternals
  factory.providers.clear()
  factory.libraries = []
  factory.serverDrivers = null
  factory.userEmail = null
  factory.apiBaseUrl = null
}

beforeEach(resetSingleton)
afterEach(resetSingleton)

describe('StorageFactory.getProvider — Provider-Auswahl je library.type', () => {
  it('liefert LocalStorageProvider fuer library.type="local"', async () => {
    const factory = StorageFactory.getInstance()
    factory.setLibraries([makeLibrary('lib-local', 'local')])

    const provider = await factory.getProvider('lib-local')

    expect(provider.name).toBe('Local Filesystem')
    expect(provider.id).toBe('lib-local')
    expect(provider.isAuthenticated()).toBe(true)
  })

  it('haengt keine E-Mail an Adressen: wer anfragt, sagt die Sitzung', async () => {
    const factory = StorageFactory.getInstance()
    factory.setUserEmail('person@example.org')
    factory.setLibraries([makeLibrary('lib-local', 'local'), makeLibrary('lib-nc', 'nextcloud')])

    for (const id of ['lib-local', 'lib-nc']) {
      const url = await (await factory.getProvider(id)).getStreamingUrl('ZGF0ZWk=')
      expect(url).toContain(`libraryId=${id}`)
      expect(url).not.toContain('email')
    }
  })

  it('liefert OneDriveProvider fuer library.type="onedrive"', async () => {
    const factory = StorageFactory.getInstance()
    factory.setLibraries([makeLibrary('lib-onedrive', 'onedrive')])

    const provider = await factory.getProvider('lib-onedrive')

    expect(provider.name).toBe('Microsoft OneDrive')
    expect(provider.id).toBe('lib-onedrive')
  })

  it('liefert NextcloudClientProvider im Client-Kontext fuer library.type="nextcloud"', async () => {
    const factory = StorageFactory.getInstance()
    factory.setLibraries([makeLibrary('lib-nextcloud', 'nextcloud')])

    const provider = await factory.getProvider('lib-nextcloud')

    expect(provider.name).toBe('Nextcloud (WebDAV)')
    expect(provider.id).toBe('lib-nextcloud')
  })

  it('liefert InboxBlobProvider fuer library.type="inbox" im Server-Kontext', async () => {
    const factory = StorageFactory.getInstance()
    factory.setServerDrivers(serverStorageDrivers)
    factory.setLibraries([makeLibrary('lib-inbox', 'inbox')])

    const provider = await factory.getProvider('lib-inbox')

    expect(provider.name).toBe('Inbox (Azure Blob)')
    expect(provider.id).toBe('lib-inbox')
  })

  it('wirft fuer library.type="inbox" ohne Server-Kontext (kein Client-Proxy)', async () => {
    const factory = StorageFactory.getInstance()
    factory.setLibraries([makeLibrary('lib-inbox-client', 'inbox')])

    await expect(factory.getProvider('lib-inbox-client')).rejects.toThrow(/Server-Kontext/)
  })

  it('cached die Provider-Instanz pro libraryId', async () => {
    const factory = StorageFactory.getInstance()
    factory.setLibraries([makeLibrary('lib-cached', 'local')])

    const a = await factory.getProvider('lib-cached')
    const b = await factory.getProvider('lib-cached')

    expect(a).toBe(b)
  })

  it('verwendet den Cache bei gleicher Config wieder, baut bei geaenderter Config neu', async () => {
    const factory = StorageFactory.getInstance()

    const cfg = (appPassword: string) => ({ nextcloud: { webdavUrl: 'https://nc.test', username: 'u', appPassword } })

    factory.setLibraries([makeLibrary('lib-cfg', 'nextcloud', { config: cfg('secret-1') })])
    const a = await factory.getProvider('lib-cfg')

    // Gleiche Config (neues Objekt, gleicher Inhalt) -> selbe Instanz
    factory.setLibraries([makeLibrary('lib-cfg', 'nextcloud', { config: cfg('secret-1') })])
    expect(await factory.getProvider('lib-cfg')).toBe(a)

    // Geaenderte Credentials -> Config-Key weicht ab -> neue Instanz
    factory.setLibraries([makeLibrary('lib-cfg', 'nextcloud', { config: cfg('secret-2') })])
    expect(await factory.getProvider('lib-cfg')).not.toBe(a)
  })

  it('wirft LibraryNotFoundError mit errorCode bei unbekannter libraryId', async () => {
    const factory = StorageFactory.getInstance()
    factory.setLibraries([makeLibrary('lib-known', 'local')])

    let caught: unknown
    try {
      await factory.getProvider('lib-unknown')
    } catch (error) {
      caught = error
    }

    expect(caught).toBeInstanceOf(Error)
    expect(caught).toMatchObject({
      name: 'LibraryNotFoundError',
      errorCode: 'LIBRARY_NOT_FOUND',
      libraryId: 'lib-unknown',
    })
  })

  it('wirft UnsupportedLibraryTypeError statt einen stillen Fallback zu nehmen', async () => {
    const factory = StorageFactory.getInstance()
    const exotic = makeLibrary('lib-exotic', 'local')
    ;(exotic as unknown as { type: string }).type = 'gdrive'
    factory.setLibraries([exotic])

    let caught: unknown
    try {
      await factory.getProvider('lib-exotic')
    } catch (error) {
      caught = error
    }

    expect(caught).toBeInstanceOf(Error)
    expect(caught).toMatchObject({
      name: 'UnsupportedLibraryTypeError',
      errorCode: 'UNSUPPORTED_LIBRARY_TYPE',
      libraryType: 'gdrive',
      libraryId: 'lib-exotic',
    })
  })

  it('setLibraries([]) loescht den Provider-Cache NICHT (dokumentierter Sonderfall)', async () => {
    const factory = StorageFactory.getInstance()
    factory.setLibraries([makeLibrary('lib-keep', 'local')])
    const before = await factory.getProvider('lib-keep')

    factory.setLibraries([])
    const after = await factory.getProvider('lib-keep')

    expect(after).toBe(before)
  })
})
