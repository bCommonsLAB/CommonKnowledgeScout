/**
 * Sicherheitswelle `isModeratorOrOwner` (Vorhaben 5, Befund 20.12.2026):
 * Der Owner-Teil prueft echte Eigentuemerschaft (`isLibraryOwner`), nicht
 * Lesen (`getLibrary`). Owner und aktive Moderation duerfen; Leserinnen mit
 * freigegebener Zugriffsanfrage, Co-Creators, Mitwirkende, offene Einladungen
 * und fremde Personen nicht. Lesen bleibt fuer alle mit Zugang offen.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/mongodb-service', async () => (await import('../db/mongo-attrappe')).mongoServiceAttrappe())

import { LibraryService } from '@/lib/services/library-service'
import { isModeratorOrOwner } from '@/lib/repositories/library-members-repo'
import { attrappe } from '../db/mongo-attrappe'
import { BESITZER, library, oeffentlich } from './libraries-fixtures'

const service = LibraryService.getInstance()
const LIB = 'lib-a'
const CO = 'co@example.org'
const LESERIN = 'leserin@example.org'
const MODERATION = 'moderation@example.org'
const ERFASSEN = 'erfassen@example.org'
const EINGELADEN = 'eingeladen@example.org'
const FREMD = 'fremd@example.org'

async function mitglied(userEmail: string, role: string, status?: string): Promise<void> {
  await attrappe.sammlung('library_members').insertOne({ libraryId: LIB, userEmail, role, ...(status ? { status } : {}) })
}

beforeEach(async () => {
  vi.stubEnv('KS_DB_MODE', 'mongodb')
  vi.spyOn(console, 'log').mockImplementation(() => {})
  attrappe.leeren()
  await service.updateUserLibraries(BESITZER, [library(LIB)], 'Owner')
  await mitglied(CO, 'co-creator', 'active')
  await mitglied(MODERATION, 'moderator', 'active')
  await mitglied(ERFASSEN, 'contributor', 'active')
  await mitglied(EINGELADEN, 'moderator', 'pending')
  await attrappe.sammlung('library_access_requests').insertOne({ libraryId: LIB, userEmail: LESERIN, status: 'approved' })
})

describe('isModeratorOrOwner (Owner-Teil = Eigentuemerschaft)', () => {
  it('Owner darf', async () => {
    expect(await isModeratorOrOwner(LIB, BESITZER)).toBe(true)
  })

  it('aktive Moderation darf, auch als Alt-Eintrag ohne Status und mit anderer Schreibweise', async () => {
    expect(await isModeratorOrOwner(LIB, MODERATION)).toBe(true)
    await mitglied('Alt.Mod@Example.org', 'moderator')
    expect(await isModeratorOrOwner(LIB, 'alt.mod@example.org')).toBe(true)
  })

  it('Leserin mit freigegebener Zugriffsanfrage darf lesen, aber nicht moderieren', async () => {
    expect(await service.getLibrary(LESERIN, LIB)).not.toBeNull()
    expect(await isModeratorOrOwner(LIB, LESERIN)).toBe(false)
  })

  it('Co-Creator und Mitwirkende duerfen lesen, sind aber keine Moderation', async () => {
    for (const email of [CO, ERFASSEN]) {
      expect(await service.getLibrary(email, LIB)).not.toBeNull()
      expect(await isModeratorOrOwner(LIB, email)).toBe(false)
    }
  })

  it('eingeladene, noch nicht aktive Moderation darf nicht', async () => {
    expect(await isModeratorOrOwner(LIB, EINGELADEN)).toBe(false)
  })

  it('fremde Person darf nicht, auch bei oeffentlicher Library', async () => {
    expect(await isModeratorOrOwner(LIB, FREMD)).toBe(false)
    await service.updateUserLibraries(BESITZER, [oeffentlich(LIB, { isPublic: true })], 'Owner')
    expect(await isModeratorOrOwner(LIB, FREMD)).toBe(false)
  })
})
