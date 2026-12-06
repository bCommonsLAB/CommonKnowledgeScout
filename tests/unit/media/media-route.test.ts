/**
 * Welle O2: GET /api/media/... liefert die lokale Ablage aus — mit
 * Rechtepruefung, Range-Unterstuetzung und 404 im Modus azure.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as fs from 'fs'
import * as os from 'os'
import * as path from 'path'
import { NextRequest } from 'next/server'

const h = vi.hoisted(() => ({
  access: vi.fn(async () => ({ allowed: true }) as { allowed: boolean; status?: 401 | 404 }),
}))

vi.mock('@/lib/auth/server', () => ({
  auth: async () => ({ userId: null }),
  currentUser: async () => null,
}))
vi.mock('@/lib/media/media-access', () => ({ checkMediaAccess: h.access }))

import { GET } from '@/app/api/media/[...path]/route'

let dir: string

function call(segments: string[], headers: Record<string, string> = {}) {
  const req = new NextRequest(`http://localhost:3000/api/media/${segments.join('/')}`, { headers })
  return GET(req, { params: Promise.resolve({ path: segments }) })
}

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ks-medien-route-'))
  fs.mkdirSync(path.join(dir, 'lib1', 'books', 'f1'), { recursive: true })
  fs.writeFileSync(path.join(dir, 'lib1', 'books', 'f1', 'a.png'), '0123456789')
  vi.stubEnv('KS_MEDIA_MODE', 'lokal')
  vi.stubEnv('KS_MEDIA_DIR', dir)
  h.access.mockReset().mockResolvedValue({ allowed: true })
})

afterEach(() => {
  vi.unstubAllEnvs()
  fs.rmSync(dir, { recursive: true, force: true })
})

describe('GET /api/media/[...path]', () => {
  it('liefert die Datei mit Content-Type und Laenge', async () => {
    const res = await call(['lib1', 'books', 'f1', 'a.png'])
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe('image/png')
    expect(res.headers.get('content-length')).toBe('10')
    expect(await res.text()).toBe('0123456789')
    expect(h.access).toHaveBeenCalledWith(['lib1', 'books', 'f1', 'a.png'], '')
  })

  it('beantwortet einen Range-Bereich mit 206', async () => {
    const res = await call(['lib1', 'books', 'f1', 'a.png'], { range: 'bytes=2-4' })
    expect(res.status).toBe(206)
    expect(res.headers.get('content-range')).toBe('bytes 2-4/10')
    expect(await res.text()).toBe('234')
    expect((await call(['lib1', 'books', 'f1', 'a.png'], { range: 'bytes=20-' })).status).toBe(416)
  })

  it('ohne Recht: Status aus der Pruefung, keine Datei', async () => {
    h.access.mockResolvedValue({ allowed: false, status: 401 })
    expect((await call(['lib1', 'books', 'f1', 'a.png'])).status).toBe(401)
  })

  it('fehlende Datei 404, ungueltiger Pfad 400', async () => {
    expect((await call(['lib1', 'books', 'f1', 'fehlt.png'])).status).toBe(404)
    expect((await call(['lib1', '..', 'geheim.txt'])).status).toBe(400)
  })

  it('im Modus azure gibt es hier nichts (404)', async () => {
    vi.stubEnv('KS_MEDIA_MODE', 'azure')
    expect((await call(['lib1', 'books', 'f1', 'a.png'])).status).toBe(404)
    expect(h.access).not.toHaveBeenCalled()
  })

  it('ohne Modus: Fehler, kein stiller Rueckfall', async () => {
    vi.stubEnv('KS_MEDIA_MODE', undefined)
    const res = await call(['lib1', 'books', 'f1', 'a.png'])
    expect(res.status).toBe(500)
    expect((await res.json()).error).toMatch(/KS_MEDIA_MODE/)
  })
})
