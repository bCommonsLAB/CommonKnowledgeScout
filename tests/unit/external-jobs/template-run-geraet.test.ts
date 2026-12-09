/**
 * Welle H4b-3: `runTemplateTransform` fragt den Ausfuehrungsort. Fuer einen
 * Auftrag einer verbundenen Library auf dem Geraet geht die Vorlage ueber
 * `transformerSenderVomGeraet` (Ticket der Web-Instanz), ohne den
 * Schluessel dieser Instanz oder der Library. Auf einer Web-Instanz (eigene
 * Datenbank) bleibt alles wie vorher.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({
  ort: { art: 'diese-instanz' } as { art: 'diese-instanz' } | { art: 'geraet'; ort: { adresse: string; libraryId: string } },
  sender: vi.fn(),
  senderEingaben: [] as unknown[],
  aufrufe: [] as Array<Record<string, unknown>>,
  trace: vi.fn(async () => {}),
}))

vi.mock('@/lib/external-jobs/ausfuehrungs-ort', () => ({ ausfuehrungsOrt: vi.fn(async () => h.ort) }))
vi.mock('@/lib/external-jobs/transformer-vom-geraet', () => ({
  transformerSenderVomGeraet: vi.fn((e: unknown) => { h.senderEingaben.push(e); return h.sender }),
}))
vi.mock('@/lib/external-jobs-repository', () => ({
  ExternalJobsRepository: class { traceAddEvent = h.trace },
}))
vi.mock('@/lib/external-jobs-log-buffer', () => ({ bufferLog: vi.fn() }))
vi.mock('@/lib/secretary/adapter', () => ({
  callTemplateTransform: vi.fn(async (p: Record<string, unknown>) => {
    h.aufrufe.push(p)
    return new Response(JSON.stringify({ status: 'success', data: { structured_data: { title: 'Titel' } } }), { status: 200, headers: { 'Content-Type': 'application/json' } })
  }),
}))

import { runTemplateTransform } from '@/lib/external-jobs/template-run'
import type { RequestContext } from '@/types/external-jobs'
import type { ExternalJob } from '@/types/external-job'

const job = { jobId: 'job-1', libraryId: 'buero', job_type: 'audio', correlation: { jobId: 'job-1', libraryId: 'buero' } } as unknown as ExternalJob
const ctx = { jobId: 'job-1', job } as unknown as RequestContext

function lauf(secretaryUrlConfig?: { overrideBaseUrl?: string; overrideApiKey?: string }) {
  return runTemplateTransform({ ctx, extractedText: 'Ein Text', templateContent: '---\ntitle: x\n---', targetLanguage: 'de', secretaryUrlConfig })
}

beforeEach(() => {
  h.aufrufe.length = 0
  h.senderEingaben.length = 0
  h.trace.mockClear()
  vi.stubEnv('SECRETARY_SERVICE_URL', 'https://secretary.web/api')
  vi.stubEnv('SECRETARY_SERVICE_API_KEY', 'sk-web')
})

describe('runTemplateTransform: Ort der Ausfuehrung', () => {
  it('auf dem Geraet: Sender mit Ticket, kein Schluessel, auch nicht der Library', async () => {
    h.ort = { art: 'geraet', ort: { adresse: 'https://web.example.org', libraryId: 'buero' } }
    const r = await lauf({ overrideBaseUrl: 'https://lib.secretary/api', overrideApiKey: 'sk-lib' })
    expect(r.meta).toMatchObject({ title: 'Titel' })
    expect(h.senderEingaben[0]).toMatchObject({ ort: { adresse: 'https://web.example.org', libraryId: 'buero' }, auftrag: 'job-1', pfad: '/api/transformer/template' })
    const [p] = h.aufrufe
    expect(p.geraetSenden).toBe(h.sender)
    expect(p.apiKey).toBeUndefined()
    expect(p.useCache).toBe(false)
    // Der Trace nennt den Weg, sobald der Sender ihn kennt.
    const { beiWeg } = h.senderEingaben[0] as { beiWeg: (w: { art: string; adresse: string }) => Promise<void> }
    await beiWeg({ art: 'ticket-web-instanz', adresse: 'https://secretary.web/api' })
    expect(h.trace).toHaveBeenCalledWith('job-1', expect.objectContaining({ spanId: 'template', name: 'geraet_secretary_weg' }))
  })

  it('auf einer Web-Instanz: direkter Weg wie vorher, Schluessel der Library vor der Umgebung', async () => {
    h.ort = { art: 'diese-instanz' }
    await lauf({ overrideBaseUrl: 'https://lib.secretary/api', overrideApiKey: 'sk-lib' })
    expect(h.senderEingaben).toHaveLength(0)
    expect(h.aufrufe[0]).toMatchObject({ url: 'https://lib.secretary/api/transformer/template', apiKey: 'sk-lib', geraetSenden: undefined })
    await lauf()
    expect(h.aufrufe[1]).toMatchObject({ url: 'https://secretary.web/api/transformer/template', apiKey: 'sk-web' })
  })
})
