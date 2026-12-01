/**
 * GET /api/chat/[libraryId]/queries/[queryId]/prompt — Prompt-Einsicht.
 * Zugriff wie das Fragen-Log: nur das eigene Log (Anmeldung oder
 * Sitzungskennung); private Library nur angemeldet. Clerk, Loader und
 * Fragen-Repo sind gemockt.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

const h = vi.hoisted(() => ({ auth: vi.fn(), currentUser: vi.fn(), ctx: vi.fn(), getQueryLogById: vi.fn(), findOne: vi.fn() }))
vi.mock('@clerk/nextjs/server', () => ({ auth: h.auth, currentUser: h.currentUser }))
vi.mock('@ks/module-explorer', () => ({ explorerGate: () => null }))
vi.mock('@/lib/chat/loader', () => ({ loadLibraryChatContext: h.ctx }))
vi.mock('@/lib/db/queries-repo', () => ({ getQueryLogById: h.getQueryLogById, getQueriesCollection: async () => ({ findOne: h.findOne }) }))

import { GET } from '@/app/api/chat/[libraryId]/queries/[queryId]/prompt/route'

const params = Promise.resolve({ libraryId: 'lib-1', queryId: 'q-2' })
const anfrage = (sitzung?: string) => new NextRequest('http://localhost/api/chat/lib-1/queries/q-2/prompt', { headers: sitzung ? { 'X-Session-ID': sitzung } : {} })
const TEILE = [{ art: 'text', rolle: 'system', text: 'Regeln' }, { art: 'quellen', textstellen: 3, dokumente: 2 }]
const PROMPT = { provider: 'secretary', model: 'm-1', prompt: 'system: Regeln', teile: TEILE }

beforeEach(() => {
  vi.clearAllMocks()
  h.auth.mockResolvedValue({ userId: null })
  h.currentUser.mockResolvedValue(null)
  h.ctx.mockResolvedValue({ library: { config: { publicPublishing: { isPublic: true } } } })
})

describe('GET queries/[queryId]/prompt', () => {
  it('anonym mit Sitzungskennung: die Teile des eigenen Logs', async () => {
    h.getQueryLogById.mockResolvedValue({ queryId: 'q-2', sessionId: 's-1', prompt: PROMPT })
    const res = await GET(anfrage('s-1'), { params })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ status: 'ok', ausCache: false, teile: TEILE, model: 'm-1', provider: 'secretary' })
    expect(h.getQueryLogById).toHaveBeenCalledWith({ libraryId: 'lib-1', queryId: 'q-2', userEmail: undefined, sessionId: 's-1' })
  })

  it('Antwort aus dem Cache: holt den Vorgaenger in DERSELBEN Library', async () => {
    h.getQueryLogById.mockResolvedValue({ queryId: 'q-2', sessionId: 's-1', retrieval: [{ stage: 'cache_check', cacheFound: true, cachedQueryId: 'q-1' }] })
    h.findOne.mockResolvedValue({ queryId: 'q-1', sessionId: 'andere', prompt: PROMPT })
    const res = await GET(anfrage('s-1'), { params })
    expect(await res.json()).toMatchObject({ status: 'ok', ausCache: true })
    expect(h.findOne.mock.calls[0][0]).toEqual({ queryId: 'q-1', libraryId: 'lib-1' })
  })

  it('fremdes oder unbekanntes Log: 404; ohne Sitzung und Anmeldung: 404 ohne Abruf', async () => {
    h.getQueryLogById.mockResolvedValue(null)
    expect((await GET(anfrage('s-1'), { params })).status).toBe(404)
    h.getQueryLogById.mockClear()
    expect((await GET(anfrage(), { params })).status).toBe(404)
    expect(h.getQueryLogById).not.toHaveBeenCalled()
  })

  it('private Library ohne Anmeldung: 401; unbekannte Library: 404', async () => {
    h.ctx.mockResolvedValue({ library: { config: { publicPublishing: { isPublic: false } } } })
    expect((await GET(anfrage('s-1'), { params })).status).toBe(401)
    h.ctx.mockResolvedValue(null)
    expect((await GET(anfrage('s-1'), { params })).status).toBe(404)
  })
})
