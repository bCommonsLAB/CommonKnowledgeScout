/**
 * GET /api/chat/[libraryId]/queries/[queryId]/prompt — Prompt-Info als
 * Rekonstruktion aus den Einstellungen der Antwort. Zugriff wie das
 * Fragen-Log: nur das eigene Log (Anmeldung oder Sitzungskennung); private
 * Library nur angemeldet. Der gespeicherte Prompt-Text wird nie gelesen.
 * Clerk, Loader und Fragen-Repo sind gemockt.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

const h = vi.hoisted(() => ({ auth: vi.fn(), currentUser: vi.fn(), ctx: vi.fn(), getQueryLogById: vi.fn() }))
vi.mock('@clerk/nextjs/server', () => ({ auth: h.auth, currentUser: h.currentUser }))
vi.mock('@ks/module-explorer', () => ({ explorerGate: () => null }))
vi.mock('@/lib/chat/loader', () => ({ loadLibraryChatContext: h.ctx }))
vi.mock('@/lib/db/queries-repo', () => ({ getQueryLogById: h.getQueryLogById }))
vi.mock('@/lib/chat/dynamic-facets', () => ({ parseFacetDefs: () => [] }))

import { GET } from '@/app/api/chat/[libraryId]/queries/[queryId]/prompt/route'

const params = Promise.resolve({ libraryId: 'lib-1', queryId: 'q-2' })
const anfrage = (sitzung?: string) => new NextRequest('http://localhost/api/chat/lib-1/queries/q-2/prompt', { headers: sitzung ? { 'X-Session-ID': sitzung } : {} })
const CP = { libraryId: 'lib-1', question: 'Was gilt?', queryType: 'question', answerLength: 'mittel', targetLanguage: 'de', llmModel: 'm-1', antwortregeln: 'Ein Absatz je Dokument.' }

beforeEach(() => {
  vi.clearAllMocks()
  h.auth.mockResolvedValue({ userId: null })
  h.currentUser.mockResolvedValue(null)
  h.ctx.mockResolvedValue({ library: { id: 'lib-1', config: { publicPublishing: { isPublic: true } } } })
})

describe('GET queries/[queryId]/prompt', () => {
  it('anonym mit Sitzungskennung: die Frage aus den Einstellungen des eigenen Logs, ohne Modell und Technik', async () => {
    // Der gespeicherte Text (mit fremdem Gespraech) wird nicht gelesen.
    h.getQueryLogById.mockResolvedValue({ queryId: 'q-2', sessionId: 's-1', cacheParams: CP, prompt: { provider: 'secretary', model: 'x', prompt: 'user: Private fruehere Frage' } })
    const res = await GET(anfrage('s-1'), { params })
    expect(res.status).toBe(200)
    const json = await res.json()
    expect(json.status).toBe('ok')
    expect(json.model).toBeUndefined()
    // Mit Antwortregeln: Anweisung (samt Regeln), Frage, Quellen-Hinweis, Technik-Hinweis.
    expect(json.teile.map((t: { art: string }) => t.art)).toEqual(['text', 'text', 'quellen', 'technik'])
    const text = JSON.stringify(json)
    expect(text).toContain('Was gilt?')
    expect(text).toContain('Ein Absatz je Dokument.')
    expect(text).not.toContain('Private')
    expect(text).not.toContain('Output Format')
    expect(h.getQueryLogById).toHaveBeenCalledWith({ libraryId: 'lib-1', queryId: 'q-2', userEmail: undefined, sessionId: 's-1' })
  })

  it('Antwort aus dem Cache: derselbe Aufbau aus dem eigenen Log, ohne ein anderes Log zu lesen', async () => {
    h.getQueryLogById.mockResolvedValue({ queryId: 'q-2', sessionId: 's-1', cacheParams: CP, retrieval: [{ stage: 'cache_check', cacheFound: true, cachedQueryId: 'q-1' }] })
    expect((await (await GET(anfrage('s-1'), { params })).json()).status).toBe('ok')
    expect(h.getQueryLogById).toHaveBeenCalledTimes(1)
  })

  it('ohne gespeicherte Einstellungen oder bei der Themenuebersicht: Auskunft „fehlt", kein Fehler', async () => {
    h.getQueryLogById.mockResolvedValue({ queryId: 'q-2', sessionId: 's-1' })
    expect(await (await GET(anfrage('s-1'), { params })).json()).toEqual({ status: 'fehlt' })
    h.getQueryLogById.mockResolvedValue({ queryId: 'q-2', sessionId: 's-1', cacheParams: { ...CP, queryType: 'toc' } })
    expect(await (await GET(anfrage('s-1'), { params })).json()).toEqual({ status: 'fehlt' })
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
