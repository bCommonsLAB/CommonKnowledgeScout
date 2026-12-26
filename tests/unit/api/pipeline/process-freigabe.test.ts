import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * E16/F1: Die Start-Route prueft die Freigabe je Datei auf dem Server —
 * Mindest-Freigabe der Library, bestehender Twin, „intern" seit F3 — und
 * legt den entschiedenen Wert als `parameters.freigabe` am Auftrag ab.
 * Clerk, Repositories, Library-Service, Event-Bus und Worker sind gemockt.
 */

const created: Array<Record<string, unknown>> = []
let libraryConfig: Record<string, unknown> = {}
let twins = new Map<string, Record<string, unknown>>()

// Das Recht prueft gaeste-rechte-schreib-routen.test.ts.
vi.mock('@/lib/library-access/mitgestalten-recht', () => ({ mitgestaltenRechtAntwort: async () => null }))
vi.mock('@/lib/auth/server', () => ({
  getAuth: () => ({ userId: 'user-1' }),
  currentUser: async () => ({ emailAddresses: [{ emailAddress: 'user@example.com' }] }),
}))
vi.mock('@/lib/events/job-event-bus', () => ({ getJobEventBus: () => ({ emitUpdate: vi.fn() }) }))
vi.mock('@/lib/services/library-service', () => ({
  LibraryService: { getInstance: () => ({ getLibrary: async () => ({ id: 'lib-1', config: libraryConfig }) }) },
}))
vi.mock('@/lib/external-jobs-repository', () => {
  class ExternalJobsRepository {
    hashSecret() {
      return 'hash'
    }
    async create(job: Record<string, unknown>) {
      created.push(job)
    }
  }
  return { ExternalJobsRepository }
})
vi.mock('@/lib/repositories/shadow-twin-repo', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/lib/repositories/shadow-twin-repo')>()
  return { ...original, getShadowTwinsBySourceIds: async () => twins }
})
vi.mock('@/lib/debug/logger', () => ({ FileLogger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }))
vi.mock('@/lib/external-jobs-worker', () => ({ ExternalJobsWorker: { tickNow: async () => undefined } }))

const config = {
  phases: { extract: true, template: false, ingest: false },
  policies: { extract: 'do', metadata: 'ignore', ingest: 'ignore' },
  targetLanguage: 'de',
}
const item = { fileId: 'pdf-1', parentId: 'root', name: 'bericht.pdf', mimeType: 'application/pdf' }

async function post(extra: Record<string, unknown>) {
  const { POST } = await import('@/app/api/pipeline/process/route')
  const req = new Request('http://localhost/api/pipeline/process', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ libraryId: 'lib-1', item, config: { ...config, ...extra } }),
  })
  const res = await POST(req as unknown as Parameters<typeof POST>[0])
  return { status: res.status, body: (await res.json()) as { failures?: Array<{ error: string }>; error?: string } }
}

function freigabeDesAuftrags(): unknown {
  expect(created).toHaveLength(1)
  return (created[0].parameters as Record<string, unknown>).freigabe
}

describe('POST /api/pipeline/process — Freigabe je Datei (F1)', () => {
  beforeEach(() => {
    created.length = 0
    libraryConfig = {}
    twins = new Map()
  })

  it('legt die gewaehlte Freigabe am Auftrag ab', async () => {
    const { status } = await post({ freigabe: 'oeffentlich' })
    expect(status).toBe(200)
    expect(freigabeDesAuftrags()).toBe('oeffentlich')
  })

  it('ohne Angabe gilt die Mindest-Freigabe der Library (ohne Einschraenkung: oeffentlich)', async () => {
    await post({})
    expect(freigabeDesAuftrags()).toBe('oeffentlich')
  })

  it('nimmt intern an (seit F3)', async () => {
    const { status } = await post({ freigabe: 'intern' })
    expect(status).toBe(200)
    expect(freigabeDesAuftrags()).toBe('intern')
  })

  it('weist einen unbekannten Wert ab', async () => {
    const { body } = await post({ freigabe: 'geheim' })
    expect(created).toHaveLength(0)
    expect(body.failures?.[0].error).toMatch(/Unbekannte Freigabe/)
  })

  it('weist lockerer als die Mindest-Freigabe ab', async () => {
    libraryConfig = { mindestFreigabe: 'intern' }
    const { body } = await post({ freigabe: 'oeffentlich' })
    expect(created).toHaveLength(0)
    expect(body.failures?.[0].error).toMatch(/lockerer/)
  })

  it('unlesbare Mindest-Freigabe der Library: 400', async () => {
    libraryConfig = { mindestFreigabe: 'alle' }
    const { status, body } = await post({})
    expect(status).toBe(400)
    expect(body.error).toMatch(/mindestFreigabe/)
  })

  it('bestehender Twin: dessen Wert bleibt; ein anderer Wunsch wird abgewiesen (Wechsel nur ueber freigabe_wechseln, F4)', async () => {
    twins = new Map([
      ['pdf-1', { libraryId: 'lib-1', sourceId: 'pdf-1', sourceName: 'bericht.pdf', parentId: 'root', userEmail: 'u',
        artifacts: { transcript: { markdown: 'x', frontmatter: { freigabe: 'oeffentlich' }, createdAt: 'a', updatedAt: 'a' } } }],
    ])
    await post({})
    expect(freigabeDesAuftrags()).toBe('oeffentlich')
    created.length = 0
    const { body } = await post({ freigabe: 'intern' })
    expect(created).toHaveLength(0)
    expect(body.failures?.[0].error).toMatch(/freigabe_wechseln/)
  })
})
