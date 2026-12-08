/**
 * E16, Welle F4: POST /api/library/[libraryId]/freigabe/wechsel.
 * Clerk, Rechte, Library, Provider und der Ablauf sind gemockt; geprueft
 * werden Pflichtfelder (400), Recht Mitgestalten (403), Rueckfrage (409),
 * Regelverstoss (422) und dass der Ablauf die Bestaetigung nur bei `true` sieht.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { NextRequest } from 'next/server'

const h = vi.hoisted(() => ({ darf: vi.fn(), wechsle: vi.fn() }))
vi.mock('@/lib/auth/server', () => ({
  auth: async () => ({ userId: 'user-1' }),
  currentUser: async () => ({ emailAddresses: [{ emailAddress: 'co@example.com' }] }),
}))
vi.mock('@/lib/repositories/library-members-repo', () => ({ isCoCreatorOrOwner: h.darf }))
vi.mock('@/lib/services/library-service', () => ({
  LibraryService: { getInstance: () => ({ getLibrary: async () => ({ id: 'lib-1', config: {} }) }) },
}))
vi.mock('@/lib/storage/server-provider', () => ({ getServerProvider: async () => ({}) }))
vi.mock('@/lib/freigabe/freigabe-wechsel-ablauf', () => ({ wechsleFreigabe: h.wechsle }))
vi.mock('@/lib/debug/logger', () => ({ FileLogger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }))

import { FreigabeFehler } from '@/lib/freigabe/freigabe'

async function post(body: Record<string, unknown>) {
  const { POST } = await import('@/app/api/library/[libraryId]/freigabe/wechsel/route')
  const req = new Request('http://localhost/api/library/lib-1/freigabe/wechsel', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  })
  const res = await POST(req as unknown as NextRequest, { params: Promise.resolve({ libraryId: 'lib-1' }) })
  return { status: res.status, json: (await res.json()) as Record<string, unknown> }
}

beforeEach(() => {
  h.darf.mockReset().mockResolvedValue(true)
  h.wechsle.mockReset()
})

describe('POST freigabe/wechsel', () => {
  it('ohne sourceId oder freigabe: 400, Ablauf nicht gerufen', async () => {
    expect((await post({ freigabe: 'intern' })).status).toBe(400)
    expect((await post({ sourceId: 'q1' })).status).toBe(400)
    expect((await post({ sourceId: 'q1', freigabe: 'intern', bestaetigt: 'ja' })).status).toBe(400)
    expect(h.wechsle).not.toHaveBeenCalled()
  })

  it('ohne Recht Mitgestalten: 403, Ablauf nicht gerufen', async () => {
    h.darf.mockResolvedValue(false)
    expect((await post({ sourceId: 'q1', freigabe: 'intern', bestaetigt: true })).status).toBe(403)
    expect(h.wechsle).not.toHaveBeenCalled()
  })

  it('ohne Bestaetigung: 409 mit Rueckfrage; bestaetigt geht als false durch', async () => {
    h.wechsle.mockResolvedValue({ ergebnis: 'rueckfrage', art: 'zu-intern', alt: 'oeffentlich', neu: 'intern', text: 'Fortfahren?' })
    const r = await post({ sourceId: 'q1', freigabe: 'intern' })
    expect(r.status).toBe(409)
    expect(r.json.text).toBe('Fortfahren?')
    expect(h.wechsle.mock.calls[0][0]).toMatchObject({ sourceId: 'q1', freigabe: 'intern', bestaetigt: false })
  })

  it('Regelverstoss: 422 mit Klartext', async () => {
    h.wechsle.mockRejectedValue(new FreigabeFehler('lockerer als die Mindest-Freigabe'))
    const r = await post({ sourceId: 'q1', freigabe: 'oeffentlich' })
    expect(r).toEqual({ status: 422, json: { error: 'lockerer als die Mindest-Freigabe' } })
  })

  it('gewechselt: 200 mit Ergebnis', async () => {
    h.wechsle.mockResolvedValue({
      ergebnis: 'gewechselt', art: 'zu-intern', alt: 'oeffentlich', neu: 'intern',
      twins: { twins: [], fragmente: 0 }, lesersicht: { stand: 'keine', hinweis: 'x' }, hinweise: [],
    })
    const r = await post({ sourceId: 'q1', freigabe: 'intern', bestaetigt: true })
    expect(r.status).toBe(200)
    expect(h.wechsle.mock.calls[0][0].bestaetigt).toBe(true)
  })
})
