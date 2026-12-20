/**
 * Sicherheitswelle „Rollen-Rest" (20.12.2026), Befund aus PR #635:
 * `migrateLibraryConfig` speicherte eine nicht migrierte Library unter der
 * E-Mail der BESUCHENDEN Person; `updateLibrary` haengte sie dort an, und die
 * Person galt danach als Owner. Jetzt speichert die Migration nur im Konto
 * des Owners. Rechte und Konten laufen echt gegen die Mongo-Attrappe.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/mongodb-service', async () => (await import('../db/mongo-attrappe')).mongoServiceAttrappe())

const h = vi.hoisted(() => ({ nachSpeichern: vi.fn(), ohneOwner: false }))
vi.mock('@/lib/library/library-datei-nachziehen', () => ({ libraryDateiNachSpeichern: h.nachSpeichern }))
vi.mock('@/lib/repositories/libraries-repo', async (original) => {
  const echt = await original<typeof import('@/lib/repositories/libraries-repo')>()
  return { ...echt, findOwnerEmailByLibraryId: (id: string) => (h.ohneOwner ? Promise.resolve(null) : echt.findOwnerEmailByLibraryId(id)) }
})

import { LibraryService } from '@/lib/services/library-service'
import { isLibraryOwner } from '@/lib/repositories/library-members-repo'
import { invalidateLibraryContextCache, loadLibraryChatContext, loadPublicLibraryById } from '@/lib/chat/loader'
import { CO, LESERIN, LIB, OWNER, rollenAnlegen } from '../api/rollen-routen.fixtures'

/** Oeffentlich mit Anmeldepflicht, Chat-Konfiguration NICHT migriert. */
const NICHT_MIGRIERT = {
  publicPublishing: { isPublic: true, requiresAuth: true, slugName: 'lib-a', publicName: 'Lib A' },
}

async function libraryIm(email: string) {
  return (await LibraryService.getInstance().getUserLibraries(email)).find(l => l.id === LIB)
}

beforeEach(async () => {
  vi.stubEnv('KS_DB_MODE', 'mongodb')
  vi.restoreAllMocks()
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.clearAllMocks()
  h.ohneOwner = false
  invalidateLibraryContextCache(LIB)
  await rollenAnlegen({}, NICHT_MIGRIERT)
})

describe('migrateLibraryConfig speichert nur im Owner-Konto', () => {
  it.each([LESERIN, CO])('%s laedt die Library ueber die oeffentliche Route: wird nicht Owner', async (email) => {
    const kontext = await loadPublicLibraryById(LIB, email)
    expect(kontext?.library.config?.chat?.vectorStore?.collectionName).toBe('doc_meta__lib-a')

    expect(await libraryIm(email)).toBeUndefined()
    expect(await isLibraryOwner(LIB, email)).toBe(false)
    const beimOwner = await libraryIm(OWNER)
    expect(beimOwner?.config?.chat?.vectorStore?.collectionName).toBe('doc_meta__lib-a')
    expect(beimOwner?.config?.chat?.embeddings?.dimensions).toBeGreaterThan(0)
    expect(h.nachSpeichern).toHaveBeenCalledWith(OWNER, LIB)
  })

  it('Co-Creator laedt ueber den geteilten Zugang: kein Eintrag in seinem Konto', async () => {
    expect(await loadLibraryChatContext(CO, LIB)).not.toBeNull()
    expect(await libraryIm(CO)).toBeUndefined()
    expect(await isLibraryOwner(LIB, CO)).toBe(false)
    expect(await isLibraryOwner(LIB, OWNER)).toBe(true)
  })

  it('ohne ermittelbaren Owner: laut melden, nichts speichern', async () => {
    h.ohneOwner = true
    const fehler = vi.spyOn(console, 'error').mockImplementation(() => {})
    const speichern = vi.spyOn(LibraryService.prototype, 'updateLibrary')

    expect(await loadPublicLibraryById(LIB, LESERIN)).not.toBeNull()
    expect(speichern).not.toHaveBeenCalled()
    expect(h.nachSpeichern).not.toHaveBeenCalled()
    expect(fehler).toHaveBeenCalledWith(expect.stringContaining('NICHT gespeichert'), LIB, expect.anything())
    expect(await libraryIm(LESERIN)).toBeUndefined()
  })
})
