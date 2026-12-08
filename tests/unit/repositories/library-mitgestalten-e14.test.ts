/**
 * E14 (07.12.2026): `isCoCreatorOrOwner` prueft MITGESTALTEN, nicht Lesen.
 * Owner und aktive Co-Creators duerfen; Leserinnen (freigegebene
 * Zugriffsanfrage), Mitglieder anderer Rollen, offene Einladungen und fremde
 * Personen (auch bei oeffentlicher Library) nicht. `isLibraryOwner` prueft
 * echte Eigentuemerschaft. Lesen (`getLibrary`) bleibt fuer Leserinnen offen.
 * Dazu eine schreibende Route (Sterne setzen): Leserin 403, Co-Creator 200.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

vi.mock('@/lib/mongodb-service', async () => (await import('../db/mongo-attrappe')).mongoServiceAttrappe())

const h = vi.hoisted(() => ({
  auth: vi.fn(),
  currentUser: vi.fn(),
  getPreferredUserEmail: vi.fn(),
  setState: vi.fn(),
}))
vi.mock('@/lib/auth/server', () => ({ auth: h.auth, currentUser: h.currentUser }))
vi.mock('@/lib/auth/user-email', async (importActual) => ({
  ...(await importActual<typeof import('@/lib/auth/user-email')>()),
  getPreferredUserEmail: h.getPreferredUserEmail,
}))
vi.mock('@/lib/repositories/source-user-states-repo', async (importActual) => ({
  ...(await importActual<object>()),
  setState: h.setState,
}))

import { LibraryService } from '@/lib/services/library-service'
import { isCoCreatorOrOwner, isLibraryOwner } from '@/lib/repositories/library-members-repo'
import { POST as sternSetzen } from '@/app/api/library/[libraryId]/source-user-states/route'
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
  h.setState.mockReset()
  await service.updateUserLibraries(BESITZER, [library(LIB)], 'Owner')
  await mitglied(CO, 'co-creator', 'active')
  await mitglied(MODERATION, 'moderator', 'active')
  await mitglied(ERFASSEN, 'contributor', 'active')
  await mitglied(EINGELADEN, 'co-creator', 'pending')
  await attrappe.sammlung('library_access_requests').insertOne({ libraryId: LIB, userEmail: LESERIN, status: 'approved' })
})

describe('isCoCreatorOrOwner (E14)', () => {
  it('Owner darf', async () => {
    expect(await isCoCreatorOrOwner(LIB, BESITZER)).toBe(true)
  })

  it('aktiver Co-Creator darf, auch als Alt-Eintrag ohne Status und mit anderer Schreibweise', async () => {
    expect(await isCoCreatorOrOwner(LIB, CO)).toBe(true)
    await mitglied('Alt.Co@Example.org', 'co-creator')
    expect(await isCoCreatorOrOwner(LIB, 'alt.co@example.org')).toBe(true)
  })

  it('Leserin mit freigegebener Zugriffsanfrage darf lesen, aber nicht mitgestalten', async () => {
    expect(await service.getLibrary(LESERIN, LIB)).not.toBeNull()
    expect(await isCoCreatorOrOwner(LIB, LESERIN)).toBe(false)
  })

  it('Mitglieder anderer Rollen duerfen lesen, aber nicht mitgestalten', async () => {
    for (const email of [MODERATION, ERFASSEN]) {
      expect(await service.getLibrary(email, LIB)).not.toBeNull()
      expect(await isCoCreatorOrOwner(LIB, email)).toBe(false)
    }
  })

  it('eingeladene, noch nicht aktive Person darf nicht', async () => {
    expect(await isCoCreatorOrOwner(LIB, EINGELADEN)).toBe(false)
  })

  it('fremde Person darf nicht, auch bei oeffentlicher Library', async () => {
    expect(await isCoCreatorOrOwner(LIB, FREMD)).toBe(false)
    await service.updateUserLibraries(BESITZER, [oeffentlich(LIB, { isPublic: true })], 'Owner')
    expect(await isCoCreatorOrOwner(LIB, FREMD)).toBe(false)
  })
})

describe('isLibraryOwner (E14)', () => {
  it('nur die Eigentuemerin, kein Co-Creator, keine Leserin', async () => {
    expect(await isLibraryOwner(LIB, BESITZER)).toBe(true)
    for (const email of [CO, LESERIN, MODERATION, FREMD]) {
      expect(await isLibraryOwner(LIB, email)).toBe(false)
    }
  })
})

describe('POST source-user-states (Sterne setzen)', () => {
  function anmelden(email: string): void {
    h.auth.mockResolvedValue({ userId: 'user-1' })
    h.currentUser.mockResolvedValue({})
    h.getPreferredUserEmail.mockReturnValue(email)
  }
  const anfrage = () =>
    new NextRequest(`http://localhost/api/library/${LIB}/source-user-states`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ fileId: 'datei-1', state: 'favorite' }),
    })
  const params = { params: Promise.resolve({ libraryId: LIB }) }

  it('Leserin bekommt 403 und schreibt nichts', async () => {
    anmelden(LESERIN)
    const antwort = await sternSetzen(anfrage(), params)
    expect(antwort.status).toBe(403)
    expect(h.setState).not.toHaveBeenCalled()
  })

  it('Moderation ohne Co-Creator-Rolle bekommt 403', async () => {
    anmelden(MODERATION)
    expect((await sternSetzen(anfrage(), params)).status).toBe(403)
  })

  it('Co-Creator setzt den Stern', async () => {
    anmelden(CO)
    h.setState.mockResolvedValue({ state: 'favorite' })
    const antwort = await sternSetzen(anfrage(), params)
    expect(antwort.status).toBe(200)
    expect(h.setState).toHaveBeenCalledWith(LIB, 'datei-1', CO, 'favorite', expect.anything())
  })
})
