/**
 * POST /api/chat/[libraryId]/prompt-vorschau — Prompt-Info vor der Frage: baut den Text aus
 * Frage, Regelsatz und Einstellungen der Adresse, speichert nichts und liest kein Fragen-Log.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

const h = vi.hoisted(() => ({ auth: vi.fn(), currentUser: vi.fn(), ctx: vi.fn() }))
vi.mock('@/lib/auth/server', () => ({ auth: h.auth, currentUser: h.currentUser }))
vi.mock('@ks/module-explorer', () => ({ explorerGate: () => null }))
vi.mock('@/lib/chat/loader', () => ({ loadLibraryChatContext: h.ctx }))
vi.mock('@/lib/chat/dynamic-facets', () => ({ parseFacetDefs: () => [] }))

import { POST } from '@/app/api/chat/[libraryId]/prompt-vorschau/route'

const params = Promise.resolve({ libraryId: 'lib-1' })
const anfrage = (query: string, body: unknown) => new NextRequest(`http://localhost/api/chat/lib-1/prompt-vorschau?${query}`, { method: 'POST', body: JSON.stringify(body) })
const FRAGE = { message: 'Was gilt?', answerLength: 'mittel' }
const ctx = (isPublic: boolean) => ({
  library: { id: 'lib-1', config: { publicPublishing: { isPublic } } },
  chat: { antwortregeln: '', antwortregelnVarianten: { einladung: { text: 'Ein Absatz je Dokument.', label: 'Dokumente' } }, targetLanguage: 'de', character: ['undefined'], accessPerspective: ['undefined'], socialContext: 'undefined' },
})

beforeEach(() => {
  vi.clearAllMocks()
  h.auth.mockResolvedValue({ userId: null })
  h.currentUser.mockResolvedValue(null)
  h.ctx.mockResolvedValue(ctx(true))
})

describe('POST prompt-vorschau', () => {
  it('anonym: mit Regelsatz stehen dessen Regeln da, die Laengenvorgabe entfaellt', async () => {
    const res = await POST(anfrage('rules=einladung&targetLanguage=de', FRAGE), { params })
    expect(res.status).toBe(200)
    const { teile } = await res.json()
    expect(teile.map((t: { art: string }) => t.art)).toEqual(['text', 'text', 'quellen', 'technik'])
    expect(teile[0].text).toContain('Ein Absatz je Dokument.')
    expect(teile[1].text).toContain('Was gilt?')
  })

  it('ohne Regelsatz: Zusammenfassung mit Laengenvorgabe, in der Sprache der Adresse', async () => {
    const text = async (sprache: string) => JSON.stringify(await (await POST(anfrage(`targetLanguage=${sprache}`, FRAGE), { params })).json())
    const de = await text('de')
    expect(de).toContain('Requirements:')
    expect(de).not.toContain('Ein Absatz je Dokument.')
    expect(await text('it')).not.toBe(de)
  })

  it('unbekannter Regelsatz oder leere Frage: 400', async () => {
    const res = await POST(anfrage('rules=gibtsnicht', FRAGE), { params })
    expect(res.status).toBe(400)
    expect((await res.json()).error).toContain('gibtsnicht')
    expect((await POST(anfrage('', { ...FRAGE, message: '  ' }), { params })).status).toBe(400)
  })

  it('private Library ohne Anmeldung: 401; unbekannte Library: 404', async () => {
    h.ctx.mockResolvedValue(ctx(false))
    expect((await POST(anfrage('', FRAGE), { params })).status).toBe(401)
    h.ctx.mockResolvedValue(null)
    expect((await POST(anfrage('', FRAGE), { params })).status).toBe(404)
  })
})
