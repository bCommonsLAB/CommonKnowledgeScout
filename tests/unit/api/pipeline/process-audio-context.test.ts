import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * P3a: Der Unified-Pipeline-Endpunkt reicht die Audio-Kontext-Felder
 * (audioPrompt, audioKeywords) als correlation.options an den
 * Job durch — nur fuer Audio-Quellen, nur was der Client explizit gesetzt hat.
 * Clerk, Repository, Library-Service, Event-Bus und Worker-Trigger sind gemockt.
 */

const created: Array<Record<string, unknown>> = []

// Das Recht prueft gaeste-rechte-schreib-routen.test.ts.
vi.mock('@/lib/library-access/mitgestalten-recht', () => ({ mitgestaltenRechtAntwort: async () => null }))
vi.mock('@/lib/auth/server', () => ({
  getAuth: () => ({ userId: 'user-1' }),
  currentUser: async () => ({ emailAddresses: [{ emailAddress: 'user@example.com' }] }),
}))

vi.mock('@/lib/events/job-event-bus', () => ({
  getJobEventBus: () => ({ emitUpdate: vi.fn() }),
}))

vi.mock('@/lib/services/library-service', () => ({
  LibraryService: {
    getInstance: () => ({ getLibrary: async () => ({ id: 'lib-1', config: {} }) }),
  },
}))

vi.mock('@/lib/external-jobs-repository', () => {
  class ExternalJobsRepository {
    hashSecret() {
      return 'hash'
    }
    async create(job: Record<string, unknown>) {
      created.push(job)
      return undefined
    }
  }
  return { ExternalJobsRepository }
})

vi.mock('@/lib/debug/logger', () => ({
  FileLogger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}))

// E16/F1: Die Freigabe-Pruefung liest Twins aus der Datenbank; hier nicht Thema.
vi.mock('@/lib/freigabe/freigabe-start', () => ({
  freigabenFuerStart: async (args: { sourceIds: string[] }) =>
    new Map(args.sourceIds.map((id) => [id, { ok: true, freigabe: 'oeffentlich' }])),
}))

// Worker-Trigger laeuft im Prozess (tickNow), nicht mehr per HTTP-Self-POST.
const tickNow = vi.fn(async () => undefined)
vi.mock('@/lib/external-jobs-worker', () => ({
  ExternalJobsWorker: { tickNow: () => tickNow() },
}))

interface JobShape {
  correlation: { options: Record<string, unknown> }
}

function buildRequest(body: Record<string, unknown>): Request {
  return new Request('http://localhost/api/pipeline/process', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

function audioItem() {
  return { fileId: 'item-1', parentId: 'parent-1', name: 'diskussion.m4a', mimeType: 'audio/mp4' }
}

const baseConfig = {
  phases: { extract: true, template: false, ingest: false },
  policies: { extract: 'force', metadata: 'ignore', ingest: 'ignore' },
  targetLanguage: 'de',
}

async function post(body: Record<string, unknown>) {
  const { POST } = await import('@/app/api/pipeline/process/route')
  // Der Handler erwartet NextRequest; fuer Body und Header reicht ein Request.
  return POST(buildRequest(body) as unknown as Parameters<typeof POST>[0])
}

function optionsOfFirstJob(): Record<string, unknown> {
  expect(created).toHaveLength(1)
  return (created[0] as unknown as JobShape).correlation.options
}

describe('POST /api/pipeline/process — Audio-Kontext (P3a)', () => {
  beforeEach(() => {
    created.length = 0
    tickNow.mockClear()
    // Kein HTTP mehr: ein Self-POST auf /api/external/jobs/worker faellt hier auf.
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('unerwarteter fetch-Aufruf') }))
  })

  it('legt audioPrompt und audioKeywords als Job-Optionen ab; speakerMode eines alten Clients nicht', async () => {
    const res = await post({
      libraryId: 'lib-1',
      item: audioItem(),
      config: {
        ...baseConfig,
        speakerMode: true,
        audioPrompt: '  Journalistenschulung Armut, Diskussion  ',
        audioKeywords: ['Caritas', ' Pastoralzentrum ', ''],
      },
    })
    expect(res.status).toBe(200)
    const options = optionsOfFirstJob()
    expect(options).not.toHaveProperty('speakerMode')
    expect(options.audioPrompt).toBe('Journalistenschulung Armut, Diskussion')
    expect(options.audioKeywords).toEqual(['Caritas', 'Pastoralzentrum'])
    expect(options.targetLanguage).toBe('de')
  })

  it('stoesst den Worker im Prozess an, ohne HTTP-Self-POST (Befund 18.11.2026)', async () => {
    const res = await post({ libraryId: 'lib-1', item: audioItem(), config: baseConfig })
    expect(res.status).toBe(200)
    expect(tickNow).toHaveBeenCalledTimes(1)
    expect(fetch).not.toHaveBeenCalled()
  })

  it('ohne Felder im Request bleiben die Optionen weg (Server entscheidet ueber Library-Feld)', async () => {
    const res = await post({ libraryId: 'lib-1', item: audioItem(), config: baseConfig })
    expect(res.status).toBe(200)
    const options = optionsOfFirstJob()
    expect(options).not.toHaveProperty('speakerMode')
    expect(options).not.toHaveProperty('audioPrompt')
    expect(options).not.toHaveProperty('audioKeywords')
  })

  it('haengt die Audio-Optionen NICHT an Nicht-Audio-Jobs (PDF)', async () => {
    await post({
      libraryId: 'lib-1',
      item: { fileId: 'item-2', parentId: 'parent-1', name: 'folien.pdf', mimeType: 'application/pdf' },
      config: { ...baseConfig, audioPrompt: 'x', audioKeywords: ['y'] },
    })
    const options = optionsOfFirstJob()
    expect(options).not.toHaveProperty('audioKeywords')
    expect(options).not.toHaveProperty('audioPrompt')
  })

  it('falscher Typ ist ein Client-Fehler (400), kein stilles Weglassen', async () => {
    const res = await post({
      libraryId: 'lib-1',
      item: audioItem(),
      config: { ...baseConfig, audioPrompt: 7 },
    })
    expect(res.status).toBe(400)
    const json = (await res.json()) as { error?: string }
    expect(json.error).toContain('audioPrompt')
    expect(created).toHaveLength(0)
  })
})
