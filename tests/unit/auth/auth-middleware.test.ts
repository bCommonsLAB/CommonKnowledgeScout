// @vitest-environment node
/**
 * Welle O1: Middleware-Helfer der Anmelde-Schicht.
 * - Modus clerk: Clerks Middleware laeuft wie bisher (einmal angelegt).
 * - Modus lokal: OHNE Clerk-Middleware; der Handler bekommt den lokalen
 *   Besitzer, `auth.protect()` laesst durch.
 * - ohne Modus: jede Anfrage scheitert laut.
 * Dazu einmal die echte `src/middleware.ts` im Modus lokal.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest, NextResponse, type NextFetchEvent } from 'next/server'

const clerk = vi.hoisted(() => {
  const clerkAuth = Object.assign(vi.fn(async () => ({ userId: 'user_clerk' })), {
    protect: vi.fn(async () => ({ userId: 'user_clerk' })),
  })
  type Handler = (auth: unknown, req: unknown, evt: unknown) => unknown
  return {
    clerkAuth,
    clerkMiddleware: vi.fn((handler: Handler) => (req: unknown, evt: unknown) => handler(clerkAuth, req, evt)),
  }
})

vi.mock('@clerk/nextjs/server', () => ({
  clerkMiddleware: clerk.clerkMiddleware,
  // Clerk-Muster wie '/docs(.*)' sind gueltige regulaere Ausdruecke.
  createRouteMatcher: (patterns: string[]) => (req: NextRequest) =>
    patterns.some((p) => new RegExp(`^${p}$`).test(req.nextUrl.pathname)),
  auth: vi.fn(),
  currentUser: vi.fn(),
  getAuth: vi.fn(),
  clerkClient: vi.fn(),
}))

import { clerkMiddleware, type MiddlewareAuth } from '@/lib/auth/middleware'
import { LOCAL_OWNER_ID } from '@/lib/auth/local-owner'

const event = {} as NextFetchEvent
const anfrage = (method: string, path: string) => new NextRequest(`http://localhost${path}`, { method })

beforeEach(() => {
  clerk.clerkMiddleware.mockClear()
  clerk.clerkAuth.mockClear()
  clerk.clerkAuth.protect.mockClear()
})

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('clerkMiddleware der Anmelde-Schicht', () => {
  it('Modus lokal: ohne Clerk, der Handler sieht den lokalen Besitzer', async () => {
    vi.stubEnv('KS_AUTH_MODE', 'lokal')
    let gesehen: MiddlewareAuth | null = null
    const mw = clerkMiddleware(async (auth) => {
      gesehen = auth
      return NextResponse.next()
    })
    await mw(anfrage('GET', '/library'), event)
    expect(clerk.clerkMiddleware).not.toHaveBeenCalled()
    expect(gesehen).not.toBeNull()
    const auth = gesehen as unknown as MiddlewareAuth
    await expect(auth()).resolves.toEqual({ userId: LOCAL_OWNER_ID })
    await expect(auth.protect()).resolves.toBeTruthy()
  })

  it('Modus clerk: Clerks Middleware mit Clerks auth, einmal angelegt', async () => {
    vi.stubEnv('KS_AUTH_MODE', 'clerk')
    const handler = vi.fn(async (auth: MiddlewareAuth) => {
      await auth()
      await auth.protect()
      return NextResponse.next()
    })
    const mw = clerkMiddleware(handler)
    await mw(anfrage('GET', '/library'), event)
    await mw(anfrage('GET', '/settings'), event)
    expect(clerk.clerkMiddleware).toHaveBeenCalledTimes(1)
    expect(handler).toHaveBeenCalledTimes(2)
    expect(handler.mock.calls[0][0]).toBe(clerk.clerkAuth)
    expect(clerk.clerkAuth.protect).toHaveBeenCalledTimes(2)
  })

  it('Welle O3: ohne mehrere Nutzer antworten Mitglieder, MCP und Wartekorb mit 404 und Klartext', async () => {
    vi.stubEnv('KS_AUTH_MODE', 'lokal')
    const handler = vi.fn(async () => NextResponse.next())
    const mw = clerkMiddleware(handler)
    const api = (await mw(anfrage('GET', '/api/libraries/abc/members'), event)) as Response
    expect(api.status).toBe(404)
    expect(await api.json()).toEqual({ error: expect.stringMatching(/nur in der Web-Instanz mit Anmeldung/) })
    const seite = (await mw(anfrage('GET', '/library/inbox'), event)) as Response
    expect(seite.status).toBe(404)
    expect(await seite.text()).toMatch(/Desktop-App arbeitet lokal/)
    expect(handler).not.toHaveBeenCalled()
  })

  it('Welle O3: im Modus clerk bleiben dieselben Pfade unberuehrt', async () => {
    vi.stubEnv('KS_AUTH_MODE', 'clerk')
    const handler = vi.fn(async () => NextResponse.next())
    const mw = clerkMiddleware(handler)
    await mw(anfrage('GET', '/api/libraries/abc/members'), event)
    await mw(anfrage('GET', '/library/inbox'), event)
    expect(handler).toHaveBeenCalledTimes(2)
  })

  it('ohne KS_AUTH_MODE scheitert jede Anfrage laut', () => {
    vi.stubEnv('KS_AUTH_MODE', undefined)
    const handler = vi.fn()
    const mw = clerkMiddleware(handler)
    expect(() => mw(anfrage('GET', '/'), event)).toThrow(/KS_AUTH_MODE ist nicht gesetzt/)
    expect(handler).not.toHaveBeenCalled()
    expect(clerk.clerkMiddleware).not.toHaveBeenCalled()
  })
})

describe('src/middleware.ts im Modus lokal', () => {
  type Middleware = (req: NextRequest, evt: NextFetchEvent) => Promise<Response | undefined>

  it('laesst geschuetzte Routen ohne Clerk durch: der Besitzer ist angemeldet', async () => {
    vi.stubEnv('KS_AUTH_MODE', 'lokal')
    const mod = (await import('@/middleware')) as unknown as { default: Middleware }
    for (const [method, path] of [['POST', '/api/external/jobs/worker'], ['GET', '/library'], ['GET', '/api/libraries'], ['GET', '/api/storage/filesystem']]) {
      const res = await mod.default(anfrage(method, path), event)
      expect(res?.headers.get('x-middleware-next'), `${method} ${path}`).toBe('1')
    }
    expect(clerk.clerkMiddleware).not.toHaveBeenCalled()
  })

  it('setzt die Sprache weiter als Cookie, wie im Modus clerk', async () => {
    vi.stubEnv('KS_AUTH_MODE', 'lokal')
    const mod = (await import('@/middleware')) as unknown as { default: Middleware }
    const res = await mod.default(anfrage('GET', '/explore/irgendwas?lang=it'), event)
    expect(res?.headers.get('set-cookie')).toMatch(/locale=it/)
  })
})
