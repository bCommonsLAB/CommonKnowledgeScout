/**
 * Welle O1: Die Server-Seite der Anmelde-Schicht.
 * - Modus clerk: reicht an Clerk durch, ohne etwas zu veraendern.
 * - Modus lokal: fester lokaler Besitzer, Clerk wird nie gefragt.
 * - ohne Modus: jeder Aufruf scheitert laut.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { getPreferredUserEmail } from '@/lib/auth/user-email'
import { getPreferredUserDisplayName } from '@/lib/auth/user-display-name'

const clerk = vi.hoisted(() => ({
  auth: vi.fn(),
  currentUser: vi.fn(),
  getAuth: vi.fn(),
  clerkClient: vi.fn(),
}))

vi.mock('@clerk/nextjs/server', () => ({
  ...clerk,
  clerkMiddleware: vi.fn(),
  createRouteMatcher: vi.fn(),
}))

import { auth, clerkClient, currentUser, getAuth } from '@/lib/auth/server'
import { LOCAL_OWNER_EMAIL, LOCAL_OWNER_ID } from '@/lib/auth/local-owner'

const request = new NextRequest('http://localhost/api/irgendwas')

beforeEach(() => {
  for (const fn of Object.values(clerk)) fn.mockReset()
})

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('Modus clerk: unveraendert durchgereicht', () => {
  beforeEach(() => vi.stubEnv('KS_AUTH_MODE', 'clerk'))

  it('auth() liefert das Objekt von Clerk', async () => {
    const vonClerk = { userId: 'user_123', sessionId: 'sess_1' }
    clerk.auth.mockResolvedValue(vonClerk)
    await expect(auth()).resolves.toBe(vonClerk)
    expect(clerk.auth).toHaveBeenCalledTimes(1)
  })

  it('currentUser() liefert den Nutzer von Clerk, auch null', async () => {
    const nutzer = { id: 'user_123', emailAddresses: [{ id: 'e1', emailAddress: 'a@b.example' }] }
    clerk.currentUser.mockResolvedValueOnce(nutzer).mockResolvedValueOnce(null)
    await expect(currentUser()).resolves.toBe(nutzer)
    await expect(currentUser()).resolves.toBeNull()
  })

  it('getAuth(request) gibt die Anfrage an Clerk weiter', () => {
    clerk.getAuth.mockReturnValue({ userId: null })
    expect(getAuth(request)).toEqual({ userId: null })
    expect(clerk.getAuth).toHaveBeenCalledWith(request)
  })

  it('clerkClient() liefert Clerks Backend-Client', async () => {
    const client = { users: {} }
    clerk.clerkClient.mockResolvedValue(client)
    await expect(clerkClient()).resolves.toBe(client)
  })
})

describe('Modus lokal: fester Besitzer ohne Clerk', () => {
  beforeEach(() => vi.stubEnv('KS_AUTH_MODE', 'lokal'))

  it('auth() und getAuth() melden den lokalen Besitzer als angemeldet', async () => {
    await expect(auth()).resolves.toEqual({ userId: LOCAL_OWNER_ID })
    expect(getAuth(request)).toEqual({ userId: LOCAL_OWNER_ID })
    expect(clerk.auth).not.toHaveBeenCalled()
    expect(clerk.getAuth).not.toHaveBeenCalled()
  })

  it('currentUser() traegt die E-Mail in der Form, die der Code von Clerk liest', async () => {
    const user = await currentUser()
    expect(clerk.currentUser).not.toHaveBeenCalled()
    expect(user?.emailAddresses?.[0]?.emailAddress).toBe('lokal@knowledgescout.invalid')
    expect(user?.primaryEmailAddress?.emailAddress).toBe(LOCAL_OWNER_EMAIL)
    expect(user?.primaryEmailAddressId).toBe(user?.emailAddresses[0]?.id)
    expect(user?.publicMetadata).toEqual({})
    expect(getPreferredUserEmail(user)).toBe(LOCAL_OWNER_EMAIL)
  })

  it('der Anzeigename faellt ohne Namen auf den Teil vor dem @ zurueck', async () => {
    expect(getPreferredUserDisplayName(await currentUser())).toBe('lokal')
  })

  it('der Besitzer ist eingefroren', async () => {
    const user = await currentUser()
    expect(Object.isFrozen(user)).toBe(true)
    expect(Object.isFrozen(user?.emailAddresses)).toBe(true)
  })

  it('clerkClient() scheitert laut, statt still nichts zu tun', async () => {
    await expect(clerkClient()).rejects.toThrow(/Modus "lokal"/)
    expect(clerk.clerkClient).not.toHaveBeenCalled()
  })
})

describe('ohne KS_AUTH_MODE', () => {
  beforeEach(() => vi.stubEnv('KS_AUTH_MODE', undefined))

  it('scheitern alle Aufrufe laut, und Clerk wird nicht gefragt', async () => {
    await expect(auth()).rejects.toThrow(/KS_AUTH_MODE ist nicht gesetzt/)
    await expect(currentUser()).rejects.toThrow(/KS_AUTH_MODE ist nicht gesetzt/)
    await expect(clerkClient()).rejects.toThrow(/KS_AUTH_MODE ist nicht gesetzt/)
    expect(() => getAuth(request)).toThrow(/KS_AUTH_MODE ist nicht gesetzt/)
    for (const fn of Object.values(clerk)) expect(fn).not.toHaveBeenCalled()
  })
})
