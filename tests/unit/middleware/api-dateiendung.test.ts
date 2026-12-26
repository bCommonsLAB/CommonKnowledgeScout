// @vitest-environment node
/**
 * Dateiendungen unter `/api`: Eine Endung im letzten Pfadteil ersetzt keine
 * Anmeldung. Oeffentliche API-Pfade bleiben ueber ihre benannten Ausnahmen
 * ohne Konto erreichbar, statische Dateien ausserhalb von `/api` wie bisher.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest, type NextFetchEvent } from 'next/server'

const h = vi.hoisted(() => ({ userId: null as string | null, protect: vi.fn() }))

vi.mock('@clerk/nextjs/server', () => ({
  clerkMiddleware: (handler: (auth: unknown, req: unknown) => unknown) => (req: unknown) =>
    handler(Object.assign(async () => ({ userId: h.userId }), { protect: h.protect }), req),
}))

import middleware from '@/middleware'

const ruf = (method: string, path: string) =>
  middleware(new NextRequest(`http://localhost${path}`, { method }), {} as NextFetchEvent)

beforeEach(() => {
  vi.stubEnv('KS_AUTH_MODE', 'clerk')
  h.userId = null
  h.protect.mockReset().mockImplementation(async () => {
    if (!h.userId) throw new Error('NEXT_HTTP_ERROR_FALLBACK;404')
  })
})

const LIB = '67774136-d829-412b-8c78-7d0f2d3f4bcd'

const GESCHUETZT = [
  ['GET', '/api/sessions/x.png'],
  ['PUT', '/api/sessions/x.txt'],
  ['DELETE', '/api/event-job/jobs/x.js'],
  ['GET', '/api/event-job/batches/x.SVG'],
  ['GET', `/api/library/${LIB}/web/bilder/logo.png`],
  ['POST', `/api/media/${LIB}/books/a.png`],
  ['GET', '/api/x.css'],
] as const

describe('Middleware: Dateiendung unter /api', () => {
  it.each(GESCHUETZT)('%s %s verlangt eine Anmeldung', async (method, path) => {
    await Promise.resolve(ruf(method, path)).catch(() => undefined)
    expect(h.protect).toHaveBeenCalledTimes(1)
  })

  it.each(GESCHUETZT)('%s %s geht angemeldet durch', async (method, path) => {
    h.userId = 'user-1'
    const res = await ruf(method, path)
    expect(res?.headers.get('x-middleware-next')).toBe('1')
  })

  it.each([
    ['GET', `/api/media/${LIB}/books/a/bild.png`],
    ['HEAD', `/api/media/${LIB}/books/a/bild.jpg`],
    ['GET', `/api/media/${LIB}/website/images/logo.svg`],
    ['GET', `/api/media/${LIB}/audio/ton.mp3`],
    ['GET', '/api/markdown/footer/text.txt'],
    ['GET', '/api/public/libraries/name.js'],
    ['GET', '/api/llm-models/modell.map'],
    ['GET', `/api/chat/${LIB}/queries/x.txt`],
    ['GET', `/api/chat/${LIB}/docs`],
  ])('%s %s bleibt ohne Konto erreichbar', async (method, path) => {
    const res = await ruf(method, path)
    expect(res?.headers.get('x-middleware-next')).toBe('1')
    expect(h.protect).not.toHaveBeenCalled()
  })

  it.each(['/logo.png', '/docs-bild/x.svg', '/images/a.png', '/media/a.png', '/favicon.ico', '/_next/static/x.js', '/apiary.css'])(
    'statische Datei %s wie bisher ohne Pruefung', async (path) => {
      expect(await ruf('GET', path)).toBeUndefined()
      expect(h.protect).not.toHaveBeenCalled()
    })
})
