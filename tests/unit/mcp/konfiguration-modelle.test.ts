/**
 * Bereich `modelle` von konfiguration_lesen/konfiguration_setzen (Owner 03.12.2026):
 * Sprachmodell der Library fuer Transformation (secretaryService.llmModel) und
 * Chat (chat.models.chat). Nur aktive Modelle der KS-Liste, "" entfernt, andere
 * Felder (Temperatur, Embeddings, apiKey) bleiben unangetastet.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({
  library: undefined as unknown, gespeichert: [] as unknown[], protokoll: vi.fn(),
  registriert: new Map<string, (args: never) => Promise<unknown>>(),
}))

vi.mock('@/lib/repositories/aktions-protokoll-repo', () => ({ protokolliereAktion: h.protokoll, MAX_BEGRUENDUNG: 500 }))
vi.mock('@/lib/mcp/tools-website-veroeffentlichung', () => ({ veroeffentlichungSicht: () => ({}) }))
vi.mock('@/lib/db/llm-models-admin-repo', () => ({
  listeAlleModelle: async () => [
    { modelId: 'anbieter/neu', isActive: true }, { modelId: 'anbieter/schnell', isActive: true }, { modelId: 'anbieter/alt', isActive: false },
  ],
}))
vi.mock('@/lib/services/library-service', () => ({
  LibraryService: { getInstance: () => ({
    isOwner: async (email: string) => email === 'owner@beispiel.org',
    updateLibrary: async (_email: string, lib: unknown) => { h.gespeichert.push(lib); return true },
  }) },
}))
vi.mock('@/lib/mcp/tool-shared', async () => {
  const { z } = await import('zod')
  return {
    LIBRARY_ID: z.string(),
    mcpUserEmail: () => 'owner@beispiel.org',
    requireLibrary: async () => h.library,
    jsonResult: (wert: unknown) => ({ ok: true, wert }),
    errorResult: (fehler: unknown) => ({ ok: false, fehler: (fehler as Error).message }),
  }
})

import { modelleSicht, wendeModelleAn } from '@/lib/mcp/konfiguration-modelle'
import { registerKonfigurationTools } from '@/lib/mcp/tools-konfiguration'

const LISTE = [{ modelId: 'anbieter/neu', isActive: true }, { modelId: 'anbieter/schnell', isActive: true }, { modelId: 'anbieter/alt', isActive: false }]
const CONFIG = {
  secretaryService: { apiUrl: 'https://secretary.beispiel', apiKey: 'geheim-123', llmModel: 'anbieter/weg', template: 'artikel-de' },
  chat: { placeholder: 'Frage?', models: { chat: 'anbieter/alt', embeddings: 'emb-1', temperature: 0.3 } },
}

interface Antwort { ok: boolean; fehler?: string; wert?: Record<string, unknown> }
function rufe(name: string, args: Record<string, unknown>): Promise<Antwort> {
  const handler = h.registriert.get(name)
  if (!handler) throw new Error(`${name} nicht registriert`)
  return handler(args as never) as Promise<Antwort>
}

registerKonfigurationTools({ registerTool: (name: string, _s: unknown, handler: (args: never) => Promise<unknown>) => { h.registriert.set(name, handler) } } as never)

beforeEach(() => {
  h.library = { id: 'lib-1', label: 'Test', config: structuredClone(CONFIG) }
  h.gespeichert = []
})

describe('modelleSicht', () => {
  it('nennt gespeicherte Werte mit Stand zur Liste, Vorgaben und waehlbare IDs', () => {
    expect(modelleSicht(CONFIG, LISTE)).toEqual({
      transformation: { gespeichert: 'anbieter/weg', status: 'fehlt' },
      chat: { gespeichert: 'anbieter/alt', status: 'abgeschaltet' },
      vorgaben: { transformation: expect.stringMatching(/^Vorgabe des Secretary/), chat: 'anbieter/neu' },
      waehlbar: ['anbieter/neu', 'anbieter/schnell'],
    })
  })

  it('leer bei fehlenden Feldern, ungueltig bei Nicht-Text, Vorgabe null ohne aktive Modelle', () => {
    const sicht = modelleSicht({ secretaryService: { llmModel: 42 } }, [])
    expect(sicht.transformation).toEqual({ gespeichert: '42', status: 'ungueltig' })
    expect(sicht.chat).toEqual({ gespeichert: null, status: 'leer' })
    expect(sicht.vorgaben.chat).toBeNull()
    expect(sicht.waehlbar).toEqual([])
  })
})

describe('wendeModelleAn', () => {
  it('setzt nur genannte Felder und laesst Temperatur, Embeddings und apiKey stehen', () => {
    const r = wendeModelleAn(CONFIG, { chat: 'anbieter/schnell' }, LISTE)
    expect(r.geaendert).toEqual(['modelle.chat'])
    expect(r.chat).toEqual({ placeholder: 'Frage?', models: { chat: 'anbieter/schnell', embeddings: 'emb-1', temperature: 0.3 } })
    expect(r.secretaryService).toEqual(CONFIG.secretaryService)
    expect(r.felder).toEqual({ chat: { vorher: 'anbieter/alt', nachher: 'anbieter/schnell' } })
  })

  it('weist unbekannte und abgeschaltete Modelle mit den waehlbaren IDs ab', () => {
    expect(() => wendeModelleAn(CONFIG, { transformation: 'google/gemini-2.5-flash' }, LISTE))
      .toThrow('modelle.transformation: "google/gemini-2.5-flash" steht nicht in der KS-Liste — waehlbar: anbieter/neu, anbieter/schnell')
    expect(() => wendeModelleAn(CONFIG, { chat: 'anbieter/alt' }, LISTE)).toThrow(/ist in der KS-Liste abgeschaltet — waehlbar: anbieter\/neu/)
  })

  it('"" entfernt das Feld; gleicher Wert ist keine Aenderung', () => {
    const r = wendeModelleAn(CONFIG, { transformation: '', chat: '' }, LISTE)
    expect(r.geaendert).toEqual(['modelle.transformation', 'modelle.chat'])
    expect(r.secretaryService).toEqual({ apiUrl: 'https://secretary.beispiel', apiKey: 'geheim-123', template: 'artikel-de' })
    expect(r.chat?.models).toEqual({ embeddings: 'emb-1', temperature: 0.3 })
    const gleich = wendeModelleAn({ chat: { models: { chat: 'anbieter/neu' } } }, { chat: ' anbieter/neu ' }, LISTE)
    expect(gleich.geaendert).toEqual([])
  })
})

describe('Werkzeuge', () => {
  it('konfiguration_lesen bereich modelle', async () => {
    const a = await rufe('konfiguration_lesen', { libraryId: 'lib-1', bereich: 'modelle' })
    expect(a.wert?.modelle).toMatchObject({ transformation: { status: 'fehlt' }, chat: { status: 'abgeschaltet' } })
    expect(JSON.stringify(a.wert)).not.toContain('geheim-123')
  })

  it('konfiguration_setzen schreibt beide Felder, behaelt apiKey und Embeddings, nennt vorher/nachher', async () => {
    const a = await rufe('konfiguration_setzen', { libraryId: 'lib-1', modelle: { transformation: 'anbieter/neu', chat: 'anbieter/schnell' }, begruendung: 'Veraltete Modelle ersetzen' })
    expect(a.ok).toBe(true)
    expect(a.wert?.geaendert).toEqual(['modelle.transformation', 'modelle.chat'])
    expect(a.wert?.modelle).toEqual({
      transformation: { vorher: 'anbieter/weg', nachher: 'anbieter/neu' }, chat: { vorher: 'anbieter/alt', nachher: 'anbieter/schnell' },
    })
    expect(JSON.stringify(a.wert)).not.toContain('geheim-123')
    const cfg = (h.gespeichert[0] as { config: typeof CONFIG }).config
    expect(cfg.secretaryService).toEqual({ ...CONFIG.secretaryService, llmModel: 'anbieter/neu' })
    expect(cfg.chat.models).toEqual({ chat: 'anbieter/schnell', embeddings: 'emb-1', temperature: 0.3 })
  })

  it('konfiguration_setzen speichert nichts bei abgeschaltetem Modell', async () => {
    const a = await rufe('konfiguration_setzen', { libraryId: 'lib-1', modelle: { chat: 'anbieter/alt' }, begruendung: 'Test' })
    expect(a.ok).toBe(false)
    expect(a.fehler).toMatch(/waehlbar: anbieter\/neu, anbieter\/schnell/)
    expect(h.gespeichert).toEqual([])
  })
})
